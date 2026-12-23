import { Injectable } from '@nestjs/common';
import type { HalfDayPeriod, LeaveType, Prisma } from '@prisma/client';
import { eachDay, todayIn, toDate, toKey, weekday } from './leave-dates';
import { isRemote } from './leave-policy.defaults';
import { TIME_OFF } from './leave-scope';

type Leave = {
  orgId: string; employeeId: string; leaveType: LeaveType; startDate: Date; endDate: Date; halfDay: boolean; halfDayPeriod: HalfDayPeriod | null;
};

/**
 * One person's leave changes one at a time until the transaction ends. Taken before any request row is locked: otherwise
 * approving and cancelling at once could leave a day marked for cancelled leave, and two halves could each miss the other.
 */
export async function lockLeaveOf(tx: Prisma.TransactionClient, employeeId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${employeeId}))`;
}

/**
 * Keeps attendance in step with approved time off. Remote work and a single half day still need a clock-in.
 * Every method runs in the transaction that changes the request, after lockLeaveOf().
 */
@Injectable()
export class LeaveAttendanceService {
  private async workingDates(db: Prisma.TransactionClient, leave: Leave) {
    const [org, holidays] = await Promise.all([
      db.organization.findUnique({ where: { id: leave.orgId }, select: { workDays: true } }),
      db.holiday.findMany({
        where: { orgId: leave.orgId, optional: false, date: { gte: leave.startDate, lte: leave.endDate } },
        select: { date: true },
      }),
    ]);
    const workDays = org?.workDays ?? [1, 2, 3, 4, 5];
    const off = new Set(holidays.map((h) => toKey(h.date)));
    return [...eachDay(toKey(leave.startDate), toKey(leave.endDate))]
      .filter((d) => workDays.includes(weekday(d)) && !off.has(d))
      .map(toDate);
  }

  /** Whether the other half of this half-day leave is approved leave too, so together they cover the day. */
  private async otherHalfApproved(db: Prisma.TransactionClient, leave: Leave) {
    const others = await db.leaveRequest.findMany({
      where: { ...TIME_OFF, employeeId: leave.employeeId, status: 'APPROVED', halfDay: true, startDate: leave.startDate },
      select: { halfDayPeriod: true },
    });
    return others.some((o) => o.halfDayPeriod !== leave.halfDayPeriod);
  }

  async markOnLeave(db: Prisma.TransactionClient, leave: Leave) {
    if (isRemote(leave.leaveType) || (leave.halfDay && !(await this.otherHalfApproved(db, leave)))) return;
    const dates = await this.workingDates(db, leave);
    if (!dates.length) return;

    await db.attendanceRecord.createMany({
      data: dates.map((date) => ({ employeeId: leave.employeeId, date, status: 'ON_LEAVE' as const })),
      skipDuplicates: true,
    });
    // Days the person actually clocked in keep their real attendance.
    await db.attendanceRecord.updateMany({
      where: { employeeId: leave.employeeId, date: { in: dates }, status: { not: 'ON_LEAVE' }, checkIn: null, checkOut: null },
      data: { status: 'ON_LEAVE' },
    });
  }

  /**
   * Undo markOnLeave after an approved leave is cancelled; days with real clock-ins are left alone.
   * Days already over were not worked, so they become absences rather than blanks.
   */
  async clearOnLeave(db: Prisma.TransactionClient, leave: Leave) {
    if (isRemote(leave.leaveType)) return;
    // With the other half still pending, the day may have been held blank for the pair.
    if (leave.halfDay && !(await this.otherHalfApproved(db, leave))) return this.releaseHeldDays(db, leave);
    const org = await db.organization.findUnique({ where: { id: leave.orgId }, select: { timezone: true } });
    const today = toDate(todayIn(org?.timezone ?? 'Asia/Kolkata'));
    const unworked = { employeeId: leave.employeeId, status: 'ON_LEAVE' as const, checkIn: null, checkOut: null };
    await db.attendanceRecord.deleteMany({
      where: { ...unworked, date: { gte: today > leave.startDate ? today : leave.startDate, lte: leave.endDate } },
    });
    await db.attendanceRecord.updateMany({
      where: { ...unworked, date: { gte: leave.startDate, lte: leave.endDate, lt: today } },
      data: { status: 'ABSENT', notes: 'Leave cancelled' },
    });
  }

  /**
   * The day-end job leaves days covered by a pending request blank until it is decided.
   * Once rejected or withdrawn, settled days with no attendance become absences.
   */
  async releaseHeldDays(db: Prisma.TransactionClient, leave: Leave) {
    if (isRemote(leave.leaveType)) return;
    const org = await db.organization.findUnique({ where: { id: leave.orgId }, select: { attendanceLastRun: true } });
    if (!org?.attendanceLastRun) return;
    const settled = org.attendanceLastRun;
    const dates = (await this.workingDates(db, leave)).filter((d) => d <= settled);
    if (!dates.length) return;
    await db.attendanceRecord.createMany({
      data: dates.map((date) => ({ employeeId: leave.employeeId, date, status: 'ABSENT' as const })),
      skipDuplicates: true,
    });
  }
}
