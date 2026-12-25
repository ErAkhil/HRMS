import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { addDays, toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import type { UpsertShiftAssignmentDto } from './dto/upsert-shift-assignment.dto';
import type { ClearShiftAssignmentDto } from './dto/clear-shift-assignment.dto';
import type { BulkAssignShiftsDto } from './dto/bulk-assign-shifts.dto';
import type { CopyPreviousWeekDto } from './dto/copy-previous-week.dto';
import type { ShiftType } from './shift-types';
import { manageableEmployees } from './attendance-scope';
import { dayOf, restConflict, shiftKey, weekOf, withoutConflicts, type PlannedShift } from './shift-week.logic';

const EMPLOYEE_SELECT = {
  id: true, firstName: true, lastName: true, title: true, avatarUrl: true, department: { select: { name: true } },
} as const;

type RosterEmployee = {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  avatarUrl: string | null;
  department: { name: string } | null;
};
type SavedShift = { employeeId: string; date: Date; shiftType: ShiftType };

@Injectable()
export class ShiftSchedulingService {
  constructor(private readonly prisma: PrismaService) {}

  /** Active people this user may roster: HR the whole company, a manager only their direct reports (never themselves). */
  private team(user: JwtPayload): Prisma.EmployeeWhereInput {
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException('You do not manage shifts');
    return { ...scope, isActive: true };
  }

  private day(value: string, message = 'Invalid date'): DayKey {
    const day = dayOf(value);
    if (!day) throw new BadRequestException(message);
    return day;
  }

  private async week(orgId: string, startDate?: string) {
    if (startDate) return weekOf(this.day(startDate, 'Invalid start date'));
    const { timezone } = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true } });
    return weekOf(todayIn(timezone));
  }

  private weekResponse(week: DayKey[], employees: RosterEmployee[], shifts: SavedShift[]) {
    const label = (day: DayKey, options: Intl.DateTimeFormatOptions) => toDate(day).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
    return {
      weekStart: toDate(week[0]).toISOString(),
      weekEnd: toDate(week[6]).toISOString(),
      days: week.map((day) => ({
        date: day,
        dayName: label(day, { weekday: 'short' }),
        label: label(day, { month: 'short', day: 'numeric' }),
      })),
      employees: employees.map((employee) => ({
        ...employee,
        assignments: Object.fromEntries(
          shifts.filter((s) => s.employeeId === employee.id).map((s) => [toKey(s.date), s.shiftType]),
        ),
      })),
    };
  }

  /** Saved shifts by `shiftKey`, with the day before and after so the rest rule sees its neighbours. */
  private async savedShifts(orgId: string, employeeIds: string[], from: DayKey, to: DayKey) {
    const rows: SavedShift[] = await this.prisma.shiftAssignment.findMany({
      where: { orgId, employeeId: { in: employeeIds }, date: { gte: toDate(addDays(from, -1)), lte: toDate(addDays(to, 1)) } },
      select: { employeeId: true, date: true, shiftType: true },
    });
    return new Map(rows.map((row) => [shiftKey(row.employeeId, toKey(row.date)), row.shiftType]));
  }

  private save(user: JwtPayload, { employeeId, day, shiftType, notes }: PlannedShift) {
    const date = toDate(day);
    const values = { shiftType, notes, assignedBy: user.sub };
    return this.prisma.shiftAssignment.upsert({
      where: { employeeId_date: { employeeId, date } },
      update: values,
      create: { orgId: user.orgId, employeeId, date, ...values },
    });
  }

  async getOrgWeekSchedule(user: JwtPayload, startDate?: string) {
    const week = await this.week(user.orgId, startDate);
    const [employees, shifts] = await Promise.all([
      this.prisma.employee.findMany({
        where: this.team(user),
        select: EMPLOYEE_SELECT,
        orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
      }),
      this.prisma.shiftAssignment.findMany({
        where: { orgId: user.orgId, employee: this.team(user), date: { gte: toDate(week[0]), lte: toDate(week[6]) } },
        select: { employeeId: true, date: true, shiftType: true },
      }),
    ]);
    return this.weekResponse(week, employees, shifts);
  }

  async getMyWeekSchedule(user: JwtPayload, startDate?: string) {
    const week = await this.week(user.orgId, startDate);
    if (!user.employeeId) return this.weekResponse(week, [], []);

    const employee = await this.prisma.employee.findFirst({
      where: { id: user.employeeId, orgId: user.orgId, isActive: true },
      select: EMPLOYEE_SELECT,
    });
    if (!employee) throw new NotFoundException('Employee not found');

    const shifts = await this.prisma.shiftAssignment.findMany({
      where: { orgId: user.orgId, employeeId: user.employeeId, date: { gte: toDate(week[0]), lte: toDate(week[6]) } },
      select: { employeeId: true, date: true, shiftType: true },
    });
    return this.weekResponse(week, [employee], shifts);
  }

  async upsertShiftAssignment(user: JwtPayload, dto: UpsertShiftAssignmentDto) {
    const day = this.day(dto.date);
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [this.team(user), { id: dto.employeeId }] },
      select: { id: true },
    });
    if (!employee) throw new NotFoundException('Employee not found, or not in your team');

    const conflict = restConflict(dto.employeeId, day, dto.shiftType, await this.savedShifts(user.orgId, [dto.employeeId], day, day));
    if (conflict) throw new BadRequestException(conflict);

    const saved = await this.save(user, { employeeId: dto.employeeId, day, shiftType: dto.shiftType, notes: dto.notes ?? null });
    return {
      success: true,
      assignment: {
        id: saved.id,
        employeeId: saved.employeeId,
        date: saved.date.toISOString(),
        shiftType: saved.shiftType,
        notes: saved.notes,
      },
    };
  }

  async clearShiftAssignment(user: JwtPayload, dto: ClearShiftAssignmentDto) {
    const employee = await this.prisma.employee.findFirst({ where: { AND: [this.team(user), { id: dto.employeeId }] }, select: { id: true } });
    if (!employee) throw new NotFoundException('Employee not found, or not in your team');
    const deleted = await this.prisma.shiftAssignment.deleteMany({
      where: { orgId: user.orgId, employeeId: dto.employeeId, date: toDate(this.day(dto.date)) },
    });
    return { success: true, deleted: deleted.count > 0 };
  }

  async bulkAssignShifts(user: JwtPayload, dto: BulkAssignShiftsDto) {
    const employeeIds = [...new Set(dto.employeeIds)];
    if (employeeIds.length === 0) throw new BadRequestException('No employees provided');
    const days = [...new Set(dto.dates.map((date) => this.day(date)))].sort();
    if (days.length === 0) throw new BadRequestException('No dates provided');

    const found = await this.prisma.employee.count({ where: { AND: [this.team(user), { id: { in: employeeIds } }] } });
    if (found !== employeeIds.length) throw new BadRequestException('One or more employees are not in your team');

    const planned = employeeIds.flatMap((employeeId) =>
      days.map((day) => ({ employeeId, day, shiftType: dto.shiftType, notes: dto.notes ?? null })));
    const { saved, skippedConflicts } = await this.saveAll(user, planned, days[0], days[days.length - 1]);
    return { success: true, updated: saved, skippedConflicts };
  }

  async copyPreviousWeekSchedule(user: JwtPayload, dto: CopyPreviousWeekDto) {
    const week = await this.week(user.orgId, dto.startDate);
    const source = await this.prisma.shiftAssignment.findMany({
      // Only people still here and in the caller's reach.
      where: { orgId: user.orgId, employee: this.team(user), date: { gte: toDate(addDays(week[0], -7)), lte: toDate(addDays(week[6], -7)) } },
      select: { employeeId: true, date: true, shiftType: true, notes: true },
      orderBy: [{ employeeId: 'asc' }, { date: 'asc' }],
    });
    const planned = source.map((s) => ({ employeeId: s.employeeId, day: addDays(toKey(s.date), 7), shiftType: s.shiftType, notes: s.notes }));
    const { saved, skippedConflicts } = await this.saveAll(user, planned, week[0], week[6]);
    return { success: true, copied: saved, skippedConflicts };
  }

  private async saveAll(user: JwtPayload, planned: PlannedShift[], from: DayKey, to: DayKey) {
    if (planned.length === 0) return { saved: 0, skippedConflicts: 0 };
    const employeeIds = [...new Set(planned.map((p) => p.employeeId))];
    const allowed = withoutConflicts(planned, await this.savedShifts(user.orgId, employeeIds, from, to));
    if (allowed.length > 0) await this.prisma.$transaction(allowed.map((p) => this.save(user, p)));
    return { saved: allowed.length, skippedConflicts: planned.length - allowed.length };
  }
}
