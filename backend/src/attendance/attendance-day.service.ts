import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { closedBreak } from './break-periods.logic';
import { addDays, eachDay, toDate, toKey, todayIn, type DayKey } from '../leave/leave-dates';
import { TIME_OFF } from '../leave/leave-scope';
import { AttendanceContextService, SCHEDULE_FIELDS, type AttendanceOrgContext } from './attendance-context.service';
import { CompOffService } from './comp-off.service';
import { AttendanceNotifier } from './attendance-notifier.service';
import { checkOutStatus, dayLeaveOf, noShowOutcome } from './attendance-status.logic';
import { DAY_END_MINUTES, formatHHMM, minutesOfDay, zonedInstant } from './attendance-time';
import { isOvernight, overnightClose, shiftIsOver } from './shift-day.logic';
import { HALF_DAY_NO_SHOW, NO_SHOW } from './absence-notes';
import { employmentWindow, firstSettledDay, settleFrom, withinWindow } from './settle-window.logic';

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
    const autoClosed = await this.autoClockOut(ctx, today, now);

    const org = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { attendanceLastRun: true, createdAt: true } });
    const last = org.attendanceLastRun ? toKey(org.attendanceLastRun) : null;
    const oldest = addDays(yesterday, -(MAX_CATCH_UP_DAYS - 1));
    // A first run (or a company created this week) must not mark days before the company existed.
    const from = settleFrom(last, yesterday, oldest, firstSettledDay(org.createdAt, ctx.timezone));

    const result: DayEndResult = { autoClosed, days: 0, absent: 0, onLeave: 0 };
    // The last settled day left out anyone whose overnight shift was still running; pick them up once it ends.
    if (last && last >= oldest && last <= yesterday && (await this.context.hasOvernightSchedule(orgId))) {
      const r = await this.settleDay(ctx, last, now, true);
      result.absent += r.absent;
      result.onLeave += r.onLeave;
    }
    for (const day of eachDay(from, yesterday)) {
      const r = await this.settleDay(ctx, day, now);
      result.days++;
      result.absent += r.absent;
      result.onLeave += r.onLeave;
      await this.prisma.organization.update({ where: { id: orgId }, data: { attendanceLastRun: toDate(day) } });
    }
    return result;
  }

  /**
   * Sessions still open from an earlier day are closed at 11:59 PM of that day (org time). One on an overnight
   * shift stays open until its margin passes, then closes at the shift's scheduled end.
   */
  private async autoClockOut(ctx: AttendanceOrgContext, today: DayKey, now: Date) {
    const stale = await this.prisma.attendanceRecord.findMany({
      where: { employee: { orgId: ctx.orgId }, date: { lt: toDate(today) }, checkIn: { not: null }, checkOut: null },
      include: { employee: { select: { workSchedule: { select: SCHEDULE_FIELDS } } } },
    });
    if (!stale.length) return 0;
    const fallback = await this.context.defaultSchedule(ctx.orgId);
    let closed = 0;
    for (const r of stale) {
      if (!r.checkIn) continue;
      const day = toKey(r.date);
      const overnight = overnightClose(r.employee.workSchedule ?? fallback, day, r.checkIn, ctx.timezone);
      if (overnight && now < overnight.closesAt) continue;
      const dayEnd = overnight?.recordedEnd ?? zonedInstant(day, DAY_END_MINUTES, ctx.timezone);
      const end = dayEnd < r.checkIn ? r.checkIn : dayEnd;
      const openBreak = r.breakStartedAt ? Math.max(0, Math.round((end.getTime() - r.breakStartedAt.getTime()) / 60_000)) : 0;
      const breakMinutes = r.breakMinutes + openBreak;
      const worked = Math.max(0, Math.round((end.getTime() - r.checkIn.getTime()) / 60_000) - breakMinutes - r.idleMinutes);
      const halfDayLeave = (await this.context.approvedLeaveOn(r.employeeId, day)).halfOff !== null;
      const open = r.breakStartedAt ? closedBreak(r.id, r.breakStartedAt, end) : null;
      const count = await this.prisma.$transaction(async (tx) => {
        const closedRow = await tx.attendanceRecord.updateMany({
          where: { id: r.id, checkOut: null },
          data: {
            checkOut: end,
            breakMinutes,
            breakStartedAt: null,
            hoursWorked: Math.round((worked / 60) * 100) / 100,
            autoClockedOut: true,
            status: checkOutStatus({ current: r.status, worked, minHours: ctx.minHours, halfDayLeave }),
          },
        });
        if (closedRow.count && open) await tx.breakPeriod.create({ data: open });
        return closedRow.count;
      });
      if (!count) continue;
      closed++;
      await this.compOffs.syncDay(ctx, r.employeeId, day);
      if (day >= addDays(today, -NOTIFY_WITHIN_DAYS)) {
        const closedAt = overnight
          ? `${formatHHMM(minutesOfDay(end, ctx.timezone))} on ${todayIn(ctx.timezone, end)} (the end of your shift)`
          : `11:59 PM on ${day}`;
        void this.notifier.autoClockedOut(r.employeeId, day, closedAt);
      }
    }
    return closed;
  }

  /** Records ABSENT or ON_LEAVE for active staff with no attendance on a past working day whose shift is over. */
  private async settleDay(ctx: AttendanceOrgContext, day: DayKey, now: Date, overnightOnly = false) {
    if (!(await this.context.isWorkingDay(ctx, day))) return { absent: 0, onLeave: 0 };
    const date = toDate(day);
    const [employees, records, leaves, fallback] = await Promise.all([
      this.prisma.employee.findMany({
        where: { orgId: ctx.orgId, isActive: true, startDate: { lt: toDate(addDays(day, 2)) } },
        select: { id: true, startDate: true, endDate: true, createdAt: true, workSchedule: { select: SCHEDULE_FIELDS } },
      }),
      this.prisma.attendanceRecord.findMany({ where: { date, employee: { orgId: ctx.orgId } }, select: { employeeId: true } }),
      this.prisma.leaveRequest.findMany({
        where: { ...TIME_OFF, employee: { orgId: ctx.orgId }, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: date }, endDate: { gte: date } },
        select: { employeeId: true, status: true, halfDay: true, halfDayPeriod: true },
      }),
      this.context.defaultSchedule(ctx.orgId),
    ]);

    const seen = new Set(records.map((r) => r.employeeId));
    const leaveOf = (employeeId: string) =>
      dayLeaveOf(leaves.filter((l) => l.employeeId === employeeId).map((l) => ({ ...l, approved: l.status === 'APPROVED' })));

    const rows = employees
      .filter((e) => {
        const rule = e.workSchedule ?? fallback;
        if (!withinWindow(day, employmentWindow(e, ctx.timezone))) return false;
        return !seen.has(e.id) && shiftIsOver(rule, day, now, ctx.timezone) && (!overnightOnly || isOvernight(rule));
      })
      .map((e) => {
        const leave = leaveOf(e.id);
        return { employeeId: e.id, leave, status: noShowOutcome(leave) };
      })
      .filter((r): r is typeof r & { status: 'ON_LEAVE' | 'ABSENT' } => r.status !== null)
      .map((r) => ({
        employeeId: r.employeeId,
        date,
        status: r.status,
        notes: r.status === 'ABSENT' ? (r.leave.half ? HALF_DAY_NO_SHOW : NO_SHOW) : null,
      }));
    if (rows.length) await this.prisma.attendanceRecord.createMany({ data: rows, skipDuplicates: true });
    return { absent: rows.filter((r) => r.status === 'ABSENT').length, onLeave: rows.filter((r) => r.status === 'ON_LEAVE').length };
  }
}
