import type { PrismaService } from '../prisma/prisma.service';
import { addDays, todayIn, type DayKey } from '../leave/leave-dates';

export type CompanyToday = { today: DayKey; timezone: string };

/** "Today" for a company's dashboards: its own calendar day, not the server's. */
export async function companyToday(prisma: PrismaService, orgId: string, now = new Date()): Promise<CompanyToday> {
  const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { timezone: true } });
  const timezone = org?.timezone ?? 'Asia/Kolkata';
  return { today: todayIn(timezone, now), timezone };
}

export const monthStartOf = (day: DayKey): DayKey => `${day.slice(0, 7)}-01`;

export function nextMonthStartOf(day: DayKey): DayKey {
  return monthStartOf(addDays(monthStartOf(day), 32));
}
