import { todayIn } from '../leave/leave-dates';
import type { PrismaService } from '../prisma/prisma.service';

/** Attendance, leave and due dates are calendar days, so "today" is the company's day, not the server's. */
export async function orgDay(prisma: PrismaService, orgId: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { timezone: true, workDays: true } });
  return { timezone: org.timezone, workDays: org.workDays, todayKey: todayIn(org.timezone) };
}
