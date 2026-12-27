import type { Prisma } from '@prisma/client';
import { addDays, toDate, weekday, type DayKey } from '../leave/leave-dates';
import { TIME_OFF } from '../leave/leave-scope';
import { SCHEDULE_FIELDS } from './attendance-context.service';
import { DEFAULT_SCHEDULE, dayLeaveOf, noShowOutcome } from './attendance-status.logic';
import { isOvernight, shiftIsOver } from './shift-day.logic';
import { HALF_DAY_NO_SHOW, NO_SHOW } from './absence-notes';
import { employmentWindow, withinWindow } from './settle-window.logic';

export type SettleOrg = { orgId: string; timezone: string; workDays: number[] };
export type Settled = { absent: number; onLeave: number };

/**
 * Records ABSENT (with the NO_SHOW note) or ON_LEAVE for active staff with no attendance on a past working day whose
 * shift is over. Used by the day-end job and when a holiday is taken off a settled day, so both mark the same people.
 * Rows that exist are never touched, so running it twice changes nothing.
 */
export async function settleDay(db: Prisma.TransactionClient, org: SettleOrg, day: DayKey, now: Date, overnightOnly = false): Promise<Settled> {
  if (!org.workDays.includes(weekday(day))) return { absent: 0, onLeave: 0 };
  const date = toDate(day);
  const holiday = await db.holiday.findUnique({ where: { orgId_date: { orgId: org.orgId, date } }, select: { optional: true } });
  if (holiday && !holiday.optional) return { absent: 0, onLeave: 0 };

  const [employees, records, leaves, fallback] = await Promise.all([
    db.employee.findMany({
      where: { orgId: org.orgId, isActive: true, startDate: { lt: toDate(addDays(day, 2)) } },
      select: { id: true, startDate: true, endDate: true, createdAt: true, workSchedule: { select: SCHEDULE_FIELDS } },
    }),
    db.attendanceRecord.findMany({ where: { date, employee: { orgId: org.orgId } }, select: { employeeId: true } }),
    db.leaveRequest.findMany({
      where: { ...TIME_OFF, employee: { orgId: org.orgId }, status: { in: ['APPROVED', 'PENDING'] }, startDate: { lte: date }, endDate: { gte: date } },
      select: { employeeId: true, status: true, halfDay: true, halfDayPeriod: true },
    }),
    db.workSchedule.findFirst({ where: { orgId: org.orgId, isDefault: true }, select: SCHEDULE_FIELDS }),
  ]);

  const rule = (e: (typeof employees)[number]) => e.workSchedule ?? fallback ?? DEFAULT_SCHEDULE;
  const seen = new Set(records.map((r) => r.employeeId));
  const leaveOf = (employeeId: string) =>
    dayLeaveOf(leaves.filter((l) => l.employeeId === employeeId).map((l) => ({ ...l, approved: l.status === 'APPROVED' })));

  const rows = employees
    .filter((e) => withinWindow(day, employmentWindow(e, org.timezone)))
    .filter((e) => !seen.has(e.id) && shiftIsOver(rule(e), day, now, org.timezone) && (!overnightOnly || isOvernight(rule(e))))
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
  if (rows.length) await db.attendanceRecord.createMany({ data: rows, skipDuplicates: true });
  return { absent: rows.filter((r) => r.status === 'ABSENT').length, onLeave: rows.filter((r) => r.status === 'ON_LEAVE').length };
}
