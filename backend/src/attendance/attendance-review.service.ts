import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { addDays, isDayKey, toDate, toKey, todayIn } from '../leave/leave-dates';
import type { JwtPayload } from '../auth/types/jwt-payload.type';
import { AttendanceContextService } from './attendance-context.service';
import { manageableEmployees } from './attendance-scope';
import type { OnDutyDto } from './dto/correction.dto';

const WINDOW_DAYS = 31;

/** Absences recorded by the day-end job, and turning them into On Duty days. */
@Injectable()
export class AttendanceReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly audit: AuditService,
  ) {}

  async absences(user: JwtPayload, mine: boolean) {
    const ctx = await this.context.forOrg(user.orgId);
    const today = todayIn(ctx.timezone);
    const team = mine ? null : manageableEmployees(user);
    if (!team && !user.employeeId) return [];
    const rows = await this.prisma.attendanceRecord.findMany({
      where: {
        status: { in: ['ABSENT', 'ON_DUTY'] },
        date: { gte: toDate(addDays(today, -WINDOW_DAYS)), lte: toDate(today) },
        employee: team ? { ...team, isActive: true } : { id: user.employeeId ?? '', orgId: user.orgId },
      },
      include: { employee: { select: { id: true, firstName: true, lastName: true, avatarUrl: true, title: true } } },
      orderBy: [{ date: 'desc' }],
      take: 500,
    });
    return rows.map((r) => ({ id: r.id, date: toKey(r.date), status: r.status, notes: r.notes, employee: r.employee }));
  }

  async markOnDuty(dto: OnDutyDto, user: JwtPayload, ipAddress: string) {
    const team = manageableEmployees(user);
    if (!team) throw new ForbiddenException('You do not manage attendance');
    if (dto.employeeId === user.employeeId) throw new ForbiddenException("You can't mark your own attendance");
    const employee = await this.prisma.employee.findFirst({ where: { id: dto.employeeId, ...team }, select: { id: true, firstName: true, lastName: true } });
    if (!employee) throw new NotFoundException('Employee not found');

    const ctx = await this.context.forOrg(user.orgId);
    const today = todayIn(ctx.timezone);
    if (!isDayKey(dto.date) || dto.date > today) throw new BadRequestException("On Duty can't be set for a future day");
    if (dto.date < addDays(today, -WINDOW_DAYS)) throw new BadRequestException(`On Duty can be set for the last ${WINDOW_DAYS} days`);

    const date = toDate(dto.date);
    const record = await this.prisma.attendanceRecord.findUnique({ where: { employeeId_date: { employeeId: dto.employeeId, date } } });
    if (record && record.status !== 'ABSENT' && record.status !== 'ON_DUTY') {
      throw new BadRequestException('Only an absent day can be marked On Duty');
    }
    await this.prisma.attendanceRecord.upsert({
      where: { employeeId_date: { employeeId: dto.employeeId, date } },
      create: { employeeId: dto.employeeId, date, status: 'ON_DUTY', notes: dto.note.trim() },
      update: { status: 'ON_DUTY', notes: dto.note.trim() },
    });
    await this.audit.log(user, {
      action: 'attendance.on_duty',
      resource: `Attendance ${employee.firstName} ${employee.lastName} ${dto.date}`,
      details: dto.note.trim(),
      ipAddress,
    });
    return { success: true };
  }
}
