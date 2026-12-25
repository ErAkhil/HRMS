import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { AttendanceStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { EventsGateway } from '../events/events.gateway';
import { TIME_OFF } from '../leave/leave-scope';
import { addDays, isDayKey, toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService } from './attendance-context.service';
import { manageableEmployees } from './attendance-scope';
import { AuditService } from '../audit/audit.service';
import { emitToWatchers } from './attendance-audience';
import { storedDay } from './settle-window.logic';
import { manualNote, punctualityFor, statusChangeProblem } from './status-change.logic';
import { SET_MANUALLY } from './absence-notes';
import { heatmapDays } from './heatmap.logic';

// On Duty is work done away from the desk, so it counts as present.
const WORKED: AttendanceStatus[] = ['PRESENT', 'LATE', 'REMOTE', 'HALF_DAY', 'ON_DUTY'];

/** Month boundaries as calendar days, so the server's own time zone can't shift them. */
function monthRange(month: number, year: number) {
  return { start: new Date(Date.UTC(year, month - 1, 1)), end: new Date(Date.UTC(year, month, 0)) };
}

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EventsGateway,
    private readonly context: AttendanceContextService,
    private readonly audit: AuditService,
  ) {}

  private async today(orgId: string) {
    const ctx = await this.context.forOrg(orgId);
    const day = todayIn(ctx.timezone);
    return { ctx, day, date: toDate(day), current: this.currentRecords(orgId, day) };
  }

  /** Today's records, plus sessions still open from yesterday: an overnight shift is filed under the day it began. */
  private currentRecords(orgId: string, day: DayKey, activeOnly = false): Prisma.AttendanceRecordWhereInput {
    return {
      employee: { orgId, ...(activeOnly && { isActive: true }) },
      OR: [{ date: toDate(day) }, { date: toDate(addDays(day, -1)), checkIn: { not: null }, checkOut: null }],
    };
  }

  async getTodayAttendance(user: JwtPayload) {
    const { current } = await this.today(user.orgId);
    const rows = await this.prisma.attendanceRecord.findMany({
      where: current,
      include: {
        employee: {
          select: { id: true, firstName: true, lastName: true, avatarUrl: true, title: true, department: { select: { name: true } } },
        },
      },
      orderBy: { checkIn: 'asc' },
    });
    const located = await this.locationsShownTo(user, rows.map((r) => r.employeeId));

    return rows.map((r) => ({
      id: r.id,
      employeeId: r.employeeId,
      date: r.date.toISOString(),
      checkIn: r.checkIn?.toISOString() ?? null,
      checkOut: r.checkOut?.toISOString() ?? null,
      checkInLatitude: located.has(r.employeeId) ? r.checkInLatitude : null,
      checkInLongitude: located.has(r.employeeId) ? r.checkInLongitude : null,
      checkOutLatitude: located.has(r.employeeId) ? r.checkOutLatitude : null,
      checkOutLongitude: located.has(r.employeeId) ? r.checkOutLongitude : null,
      status: r.status,
      hoursWorked: r.hoursWorked ? Number(r.hoursWorked) : null,
      breakMinutes: r.breakMinutes,
      onBreak: r.breakStartedAt !== null,
      ...punctualityFor(r, located),
      employee: r.employee,
    }));
  }

  /** Clock-in coordinates (and punctuality) can be someone's home, so only they and whoever manages them see these. */
  private async locationsShownTo(user: JwtPayload, employeeIds: string[]) {
    const scope = manageableEmployees(user);
    const managed = scope
      ? await this.prisma.employee.findMany({ where: { AND: [scope, { id: { in: employeeIds } }] }, select: { id: true } })
      : [];
    return new Set([user.employeeId, ...managed.map((e) => e.id)]);
  }

  /** Absences are only recorded once the day is over, so today counts who hasn't clocked in yet instead. */
  async getStats(user: JwtPayload) {
    const { ctx, day, date } = await this.today(user.orgId);
    // A headcount: people who have left don't count, even if they clocked in this morning.
    const current = this.currentRecords(user.orgId, day, true);
    const [total, groups, onLeaveToday, working] = await Promise.all([
      this.prisma.employee.count({ where: { orgId: user.orgId, isActive: true } }),
      this.prisma.attendanceRecord.groupBy({
        by: ['status'],
        where: current,
        _count: true,
      }),
      this.prisma.leaveRequest.findMany({
        where: { ...TIME_OFF, employee: { orgId: user.orgId, isActive: true }, status: 'APPROVED', halfDay: false, startDate: { lte: date }, endDate: { gte: date } },
        select: { employeeId: true },
        distinct: ['employeeId'],
      }),
      this.context.isWorkingDay(ctx, day),
    ]);

    const c = Object.fromEntries(groups.map((g) => [g.status, g._count])) as Partial<Record<AttendanceStatus, number>>;
    const recorded = groups.reduce((s, g) => s + g._count, 0);
    const onLeave = Math.max(c.ON_LEAVE ?? 0, onLeaveToday.length);
    return {
      total,
      present: c.PRESENT ?? 0,
      late: c.LATE ?? 0,
      onLeave,
      remote: c.REMOTE ?? 0,
      absent: c.ABSENT ?? 0,
      halfDay: c.HALF_DAY ?? 0,
      onDuty: c.ON_DUTY ?? 0,
      notCheckedIn: working ? Math.max(0, total - recorded - (onLeave - (c.ON_LEAVE ?? 0))) : 0,
      workingDay: working,
    };
  }

  async getMonthlyHeatmap(month: number, year: number, user: JwtPayload) {
    const { start, end } = monthRange(month, year);
    const [staff, records] = await Promise.all([
      // Everyone employed at some point in the month, leavers included for the days before they left.
      this.prisma.employee.findMany({
        where: { orgId: user.orgId, startDate: { lte: end }, OR: [{ isActive: true }, { endDate: { gte: start } }] },
        select: { id: true, startDate: true, endDate: true },
      }),
      this.prisma.attendanceRecord.findMany({
        where: { employee: { orgId: user.orgId }, date: { gte: start, lte: end }, status: { in: WORKED } },
        select: { employeeId: true, date: true },
      }),
    ]);
    if (staff.length === 0) return [];
    return heatmapDays(
      toKey(start), toKey(end),
      staff.map((e) => ({ id: e.id, from: toKey(e.startDate), to: e.endDate ? toKey(e.endDate) : null })),
      records.map((r) => ({ employeeId: r.employeeId, day: toKey(r.date) })),
    );
  }

  /** Late and present rates by department: HR for the company, a manager for their own people, employees nothing. */
  async getDeptReport(month: number, year: number, user: JwtPayload) {
    const scope = manageableEmployees(user);
    if (!scope) return [];
    const { start, end } = monthRange(month, year);
    const people: Prisma.EmployeeWhereInput = { AND: [scope, { isActive: true }] };
    const departments = await this.prisma.department.findMany({
      where: { orgId: user.orgId, employees: { some: people } },
      include: {
        employees: {
          where: people,
          select: { id: true, attendance: { where: { date: { gte: start, lte: end } }, select: { status: true, hoursWorked: true } } },
        },
      },
    });

    const pct = (n: number, total: number) => (total > 0 ? Math.round((n / total) * 1000) / 10 : 0);
    return departments.map((dept) => {
      const records = dept.employees.flatMap((e) => e.attendance);
      const total = records.length;
      const hours = records.filter((r) => r.hoursWorked).map((r) => Number(r.hoursWorked));
      return {
        dept: dept.name,
        employeeCount: dept.employees.length,
        presentPct: pct(records.filter((r) => WORKED.includes(r.status)).length, total),
        latePct: pct(records.filter((r) => r.status === 'LATE').length, total),
        remotePct: pct(records.filter((r) => r.status === 'REMOTE').length, total),
        avgHours: hours.length ? Math.round((hours.reduce((a, b) => a + b, 0) / hours.length) * 10) / 10 : 0,
      };
    });
  }

  async getMyTodayStatus(user: JwtPayload) {
    if (!user.employeeId) return null;
    const { record } = await this.context.currentDay(user.employeeId, await this.context.forOrg(user.orgId));
    return record;
  }

  /** Status counts for a month over whose attendance the caller may see: HR the company, a manager their team, anyone else their own. */
  async getSummary(month: number, year: number, user: JwtPayload) {
    const { start, end } = monthRange(month, year);
    const employee = manageableEmployees(user) ?? { orgId: user.orgId, id: user.employeeId ?? '__none__' };
    return this.prisma.attendanceRecord.groupBy({
      by: ['status'],
      where: { employee, date: { gte: start, lte: end } },
      _count: true,
    });
  }

  async updateStatus(employeeId: string, date: string, status: AttendanceStatus, user: JwtPayload, ipAddress: string) {
    const scope = manageableEmployees(user);
    if (!scope) throw new ForbiddenException();
    // Nobody, HR included, edits their own attendance outside the correction workflow.
    if (employeeId === user.employeeId) throw new ForbiddenException('You cannot change your own attendance; request a correction instead');
    const employee = await this.prisma.employee.findFirst({
      where: { AND: [scope, { id: employeeId }] },
      select: { orgId: true, firstName: true, lastName: true, startDate: true, endDate: true },
    });
    if (!employee) throw new NotFoundException('Employee not found, or not in your team');
    if (status === 'ON_DUTY') throw new BadRequestException('Use Mark On Duty, which records the reason');
    // Accept a bare day or an ISO timestamp; either way only the calendar day matters.
    const day = isDayKey(date) ? date : date.slice(0, 10);
    if (!isDayKey(day)) throw new BadRequestException('Choose a valid date');
    const ctx = await this.context.forOrg(user.orgId);
    const name = `${employee.firstName} ${employee.lastName}`;
    const problem = statusChangeProblem({
      day, today: todayIn(ctx.timezone), startDay: storedDay(employee.startDate, ctx.timezone), lastDay: employee.endDate ? storedDay(employee.endDate, ctx.timezone) : null, name,
    });
    if (problem) throw new BadRequestException(problem);

    const d = toDate(day);
    const existing = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId, date: d } } });
    await this.prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId, date: d } },
      update: { status, notes: manualNote(existing?.notes, SET_MANUALLY) },
      create: { employeeId, date: d, status, notes: SET_MANUALLY },
    });
    await this.audit.log(user, {
      action: 'attendance.status_changed',
      resource: `Attendance ${name} ${day}`,
      details: `${existing?.status ?? 'no record'} → ${status}`,
      ipAddress,
    });
    emitToWatchers(this.prisma, this.events, employee.orgId, employeeId, [
      ['attendance:status-changed', { employeeId, previousStatus: existing?.status ?? null, status }],
    ]);
    return { success: true };
  }
}
