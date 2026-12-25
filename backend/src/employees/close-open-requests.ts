import type { Prisma } from '@prisma/client';
import { LeaveAttendanceService, lockLeaveOf } from '../leave/leave-attendance.service';
import { addDays, todayIn, toDate, type DayKey } from '../leave/leave-dates';
import { recountLeave } from '../leave/leave-recount';

const attendance = new LeaveAttendanceService();

export const LEFT_NOTE = 'Cancelled automatically because the employee left';

/**
 * Closes what people who leave were still waiting on, so no approval queue or count shows it: pending leave is
 * cancelled (held days released as on a withdrawal) and pending claims are rejected, the claim statuses having no
 * "cancelled". Call it first in the transaction that switches them off: it takes each person's leave lock, which the
 * leave service takes before anything else. Approved leave that starts after `lastDay` (default: the company's today)
 * is withdrawn, and approved leave running past it is cut to end on it, its days counted again; the days after come
 * off the attendance sheet. Balances are counted from requests, so they follow by themselves.
 */
export async function closeOpenRequests(tx: Prisma.TransactionClient, orgId: string, employeeIds: string[], actorId: string, lastDay?: DayKey) {
  if (!employeeIds.length) return { leave: 0, upcoming: 0, shortened: 0, claims: 0 };
  for (const id of [...new Set(employeeIds)].sort()) await lockLeaveOf(tx, id);
  const pending = await tx.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds }, status: 'PENDING', employee: { orgId } },
    select: { id: true, employeeId: true, leaveType: true, startDate: true, endDate: true, halfDay: true, halfDayPeriod: true },
  });
  const now = new Date();
  let leave = 0;
  const org = await tx.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
  const last = lastDay ?? todayIn(org?.timezone ?? 'Asia/Kolkata', now);
  const lastDate = toDate(last);
  const upcomingLeave = await tx.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds }, status: 'APPROVED', startDate: { gt: lastDate }, employee: { orgId } },
    select: { id: true, employeeId: true, leaveType: true, startDate: true, endDate: true, halfDay: true, halfDayPeriod: true },
  });
  let upcoming = 0;
  for (const request of upcomingLeave) {
    const { count } = await tx.leaveRequest.updateMany({
      where: { id: request.id, status: 'APPROVED' },
      data: { status: 'CANCELLED', cancelledBy: actorId, cancelledAt: now, decisionNote: LEFT_NOTE },
    });
    if (!count) continue;
    upcoming++;
    await attendance.clearOnLeave(tx, { ...request, orgId });
  }
  const runningLeave = await tx.leaveRequest.findMany({
    where: { employeeId: { in: employeeIds }, status: 'APPROVED', startDate: { lte: lastDate }, endDate: { gt: lastDate }, employee: { orgId } },
    select: { id: true, employeeId: true, leaveType: true, startDate: true, endDate: true, halfDay: true, halfDayPeriod: true },
  });
  let shortened = 0;
  for (const request of runningLeave) {
    const { count } = await tx.leaveRequest.updateMany({
      where: { id: request.id, status: 'APPROVED', endDate: request.endDate },
      data: { endDate: lastDate },
    });
    if (!count) continue;
    shortened++;
    await recountLeave(tx, orgId, { id: request.id });
    await attendance.clearOnLeave(tx, { ...request, orgId, startDate: toDate(addDays(last, 1)) });
  }
  for (const request of pending) {
    const { count } = await tx.leaveRequest.updateMany({
      where: { id: request.id, status: 'PENDING' },
      data: { status: 'CANCELLED', cancelledBy: actorId, cancelledAt: now, decisionNote: LEFT_NOTE },
    });
    if (!count) continue;
    leave++;
    await attendance.releaseHeldDays(tx, { ...request, orgId });
  }
  const claims = await tx.claim.updateMany({
    where: { employeeId: { in: employeeIds }, status: 'PENDING', employee: { orgId } },
    data: { status: 'REJECTED', reviewedBy: actorId, reviewedAt: now },
  });
  return { leave, upcoming, shortened, claims: claims.count };
}

/** The audit text for what closeOpenRequests() closed, or null when there was nothing. */
export function closedRequestsDetails(closed: { leave: number; upcoming?: number; shortened?: number; claims: number }): string | null {
  const upcoming = closed.upcoming ?? 0;
  const shortened = closed.shortened ?? 0;
  const parts = [
    closed.leave && `${closed.leave} pending leave request${closed.leave === 1 ? '' : 's'} cancelled`,
    upcoming && `${upcoming} approved upcoming leave${upcoming === 1 ? '' : 's'} withdrawn`,
    shortened && `${shortened} approved leave${shortened === 1 ? '' : 's'} shortened to the last day`,
    closed.claims && `${closed.claims} pending claim${closed.claims === 1 ? '' : 's'} rejected`,
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : null;
}
