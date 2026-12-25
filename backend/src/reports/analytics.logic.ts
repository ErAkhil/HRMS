import type { Prisma } from '@prisma/client';
import { zonedInstant } from '../attendance/attendance-time';
import { addDays, toDate, type DayKey } from '../leave/leave-dates';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export type MonthWindow = { label: string; start: DayKey; end: DayKey };

/** The last `count` calendar months up to the company's today, oldest first; `end` is the first day of the next month. */
export function analyticsMonths(today: DayKey, count = 6): MonthWindow[] {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7)) - 1;
  const first = (y: number, m: number) => {
    const d = new Date(Date.UTC(y, m, 1));
    return d.toISOString().slice(0, 10);
  };
  return Array.from({ length: count }, (_, i) => {
    const offset = month - (count - 1 - i);
    return { label: MONTHS[((offset % 12) + 12) % 12], start: first(year, offset), end: first(year, offset + 1) };
  });
}

/** Start and end dates are stored as the UTC midnight of the chosen day. */
export const hiresIn = (orgId: string, m: MonthWindow): Prisma.EmployeeWhereInput => ({
  orgId, startDate: { gte: toDate(m.start), lt: toDate(m.end) },
});

/**
 * People who left in the month: their last day fell in it and has passed (whether or not the account was switched
 * off yet), or, for accounts deactivated before end dates were recorded, the account was switched off in it.
 */
export function leaversIn(orgId: string, m: MonthWindow, today: DayKey, timeZone: string): Prisma.EmployeeWhereInput {
  const tomorrow = addDays(today, 1);
  const until = m.end < tomorrow ? m.end : tomorrow;
  return {
    orgId,
    OR: [
      { endDate: { gte: toDate(m.start), lt: toDate(until) } },
      { isActive: false, endDate: null, updatedAt: { gte: zonedInstant(m.start, 0, timeZone), lt: zonedInstant(m.end, 0, timeZone) } },
    ],
  };
}
