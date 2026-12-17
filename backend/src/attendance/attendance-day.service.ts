import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { addDays, eachDay, toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import { TIME_OFF } from '../leave/leave-scope';
import { AttendanceContextService, type AttendanceOrgContext } from './attendance-context.service';
import { CompOffService } from './comp-off.service';
import { AttendanceNotifier } from './attendance-notifier.service';
import { checkOutStatus, noShowOutcome, type DayLeave } from './attendance-status.logic';
import { DAY_END_MINUTES, zonedInstant } from './attendance-time';

const MAX_CATCH_UP_DAYS = 31;
/** Older forgotten sessions are still closed, but nobody is emailed about something that stale. */
const NOTIFY_WITHIN_DAYS = 7;

export type DayEndResult = { autoClosed: number; days: number; absent: number; onLeave: number };

/** End-of-day work, run per org once its local day is over: close forgotten sessions, then settle past days. */
@Injectable()
export class AttendanceDayService {
  private readonly logger = new Logger(AttendanceDayService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AttendanceContextService,
    private readonly compOffs: CompOffService,
    private readonly notifier: AttendanceNotifier,
  ) {}

  async runAll(now = new Date()) {
    const orgs = await this.prisma.organization.findMany({ select: { id: true } });
    const total: DayEndResult = { autoClosed: 0, days: 0, absent: 0, onLeave: 0 };
    for (const org of orgs) {
      try {
        const r = await this.runOrg(org.id, now);
        total.autoClosed += r.autoClosed;
        total.days += r.days;
        total.absent += r.absent;
        total.onLeave += r.onLeave;
      } catch (err) {
        // One org's bad data must not stop the others.
        this.logger.error(`Day-end failed for org ${org.id}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    return { orgCount: orgs.length, ...total };
  }

  async runOrg(orgId: string, now = new Date()): Promise<DayEndResult> {
    const ctx = await this.context.forOrg(orgId);
    const today = todayIn(ctx.timezone, now);
    const yesterday = addDays(today, -1);
    const autoClosed = await this.autoClockOut(ctx, today);

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { attendanceLastRun: true } });
    const last = org.attendanceLastRun ? toKey(org.attendanceLastRun) : addDays(yesterday, -1);
    const oldest = addDays(yesterday, -(MAX_CATCH_UP_DAYS - 1));
    const from = addDays(last, 1) < oldest ? oldest : addDays(last, 1);

    const result: DayEndResult = { autoClosed, days: 0, absent: 0, onLeave: 0 };
    if (from > yesterday) return result;
    for (const day of eachDay(from, yesterday)) {
      const r = await this.settleDay(ctx, day);
      result.days++;
      result.absent += r.absent;
      result.onLeave += r.onLeave;
      await this.prisma.organization.update({ where: { id: orgId }, data: { attendanceLastRun: toDate(day) } });
    }
    return result;
  }

  /** Sessions still open from an earlier day are closed at 11:59 PM of that day (org time). */
  private async autoClockOut(ctx: AttendanceOrgContext, today: DayKey) {
    const stale = await this.prisma.attendanceRecord.findMany({
      where: { employee: { orgId: ctx.orgId }, date: { lt: toDate(today) }, checkIn: { not: null }, checkOut: null },
    });
    let closed = 0;
    for (const r of stale) {
      if (!r.checkIn) continue;
      const day = toKey(r.date);
      const dayEnd = zonedInstant(day, DAY_END_MINUTES, ctx.timezone);
      const end = dayEnd < r.checkIn ? r.checkIn : dayEnd;
      const openBreak = r.breakStartedAt ? Math.max(0, Math.round((end.getTime() - r.breakStartedAt.getTime()) / 60_000)) : 0;
      const breakMinutes = r.breakMinutes + openBreak;
      const worked = Math.max(0, Math.round((end.getTime() - r.checkIn.getTime()) / 60_000) - breakMinutes - r.idleMinutes);
      const { count } = await this.prisma.attendanceRecord.updateMany({
        where: { id: r.id, checkOut: null },
        data: {
          checkOut: end,
          breakMinutes,
          breakStartedAt: null,
          hoursWorked: Math.round((worked / 60) * 100) / 100,
          autoClockedOut: true,
          status: checkOutStatus({ current: r.status, worked, minHours: ctx.minHours, halfDayLeave: false }),
        },
      });
      if (!count) continue;
      closed++;
      await this.compOffs.syncDay(ctx, r.employeeId, day);
      if (day >= addDays(today, -NOTIFY_WITHIN_DAYS)) void this.notifier.autoClockedOut(r.employeeId, day);
    }
    return closed;
  }

  /** Records ABSENT or ON_LEAVE for active staff with no attendance on a past working day. */
  async settleDay(ctx: AttendanceOrgContext, day: DayKey) {
    if (!(await this.context.isWorkingDay(ctx, day))) return { absent: 0, onLeave: 0 };
    const date = toDate(day);
    const [employees, records, leaves] = await Promise.all([
      this.prisma.employee.findMany({
        where: { orgId: ctx.orgId, isActive: true, startDate: { lt: toDate(addDays(day, 1)) } },
        select: { id: true },
      }),
      this.prisma.attendanceRecord.findMany({ where: { date, employee: { orgId: ctx.orgId } }, select: { employeeId: true } }),
      this.prisma.leaveRequest.findMany({
        where: { ...TIME_OFF, employee: { orgId: ctx.orgId }, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: date }, endDate: { gte: date } },
        select: { employeeId: true, status: true, halfDay: true },
      }),
    ]);

    const seen = new Set(records.map((r) => r.employeeId));
    const leaveBy = new Map<string, DayLeave>();
    for (const l of leaves) {
      const e = leaveBy.get(l.employeeId) ?? { approvedFull: false, pendingFull: false, half: false };
      if (l.halfDay) e.half = true;
      else if (l.status === 'APPROVED') e.approvedFull = true;
      else e.pendingFull = true;
      leaveBy.set(l.employeeId, e);
    }

    const rows = employees
      .filter((e) => !seen.has(e.id))
      .map((e) => ({ employeeId: e.id, leave: leaveBy.get(e.id), status: noShowOutcome(leaveBy.get(e.id)) }))
      .filter((r): r is typeof r & { status: 'ON_LEAVE' | 'ABSENT' } => r.status !== null)
      .map((r) => ({
        employeeId: r.employeeId,
        date,
        status: r.status,
        notes: r.status === 'ABSENT' && r.leave?.half ? 'Half day on leave; no attendance for the other half' : null,
      }));
    if (rows.length) await this.prisma.attendanceRecord.createMany({ data: rows, skipDuplicates: true });
    return { absent: rows.filter((r) => r.status === 'ABSENT').length, onLeave: rows.filter((r) => r.status === 'ON_LEAVE').length };
  }
}
