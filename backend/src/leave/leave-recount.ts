import type { Prisma } from '@prisma/client';
import { leaveDays, toKey } from './leave-dates';

/** Counts the days of open and approved leave again, after the holidays or the work week changed. */
export async function recountLeave(db: Prisma.TransactionClient, orgId: string, which: Prisma.LeaveRequestWhereInput) {
  const affected = await db.leaveRequest.findMany({
    where: { ...which, employee: { orgId }, status: { in: ['PENDING', 'APPROVED'] }, leaveType: { not: 'RESTRICTED_HOLIDAY' } },
    select: { id: true, startDate: true, endDate: true, halfDay: true, days: true },
  });
  if (!affected.length) return;
  const { workDays } = await db.organization.findUniqueOrThrow({ where: { id: orgId }, select: { workDays: true } });
  const times = affected.flatMap((r) => [r.startDate.getTime(), r.endDate.getTime()]);
  const holidays = await db.holiday.findMany({
    where: { orgId, optional: false, date: { gte: new Date(Math.min(...times)), lte: new Date(Math.max(...times)) } },
    select: { date: true },
  });
  const off = new Set(holidays.map((h) => toKey(h.date)));
  for (const r of affected) {
    const days = leaveDays(toKey(r.startDate), toKey(r.endDate), r.halfDay, workDays, off);
    if (days !== Number(r.days)) await db.leaveRequest.update({ where: { id: r.id }, data: { days } });
  }
}
