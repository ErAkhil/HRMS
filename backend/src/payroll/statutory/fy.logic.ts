import type { DayKey } from '../../leave/leave-dates';

/** The financial year (its starting calendar year) a day falls in: April to March. */
export function fyOf(dayKey: DayKey): number {
  const year = Number(dayKey.slice(0, 4));
  const month = Number(dayKey.slice(5, 7));
  return month >= 4 ? year : year - 1;
}

export function fyRange(fy: number): { first: DayKey; last: DayKey } {
  return { first: `${fy}-04-01`, last: `${fy + 1}-03-31` };
}

/** April = 0 … March = 11. */
export const fyMonthIndex = (month: number) => (month + 8) % 12;

export const fyOfMonth = (year: number, month: number) => (month >= 4 ? year : year - 1);

/**
 * Months still to pay in the financial year, counting this one. A leaver with a known end date in this year is paid
 * only up to that month; an end date before this month still counts this month, which is being paid now.
 */
export function monthsLeftInFy(year: number, month: number, endDate?: DayKey | null): number {
  const index = fyMonthIndex(month);
  let left = 12 - index;
  if (endDate && fyOf(endDate) === fyOfMonth(year, month)) {
    left = Math.min(left, fyMonthIndex(Number(endDate.slice(5, 7))) - index + 1);
  }
  return Math.max(1, left);
}

/** The calendar months after this one up to the end of the financial year, or the end date. */
export function remainingMonths(year: number, month: number, endDate?: DayKey | null): { year: number; month: number }[] {
  const months: { year: number; month: number }[] = [];
  let y = year;
  let m = month;
  for (let i = 1; i < monthsLeftInFy(year, month, endDate); i++) {
    m = m === 12 ? 1 : m + 1;
    if (m === 1) y++;
    months.push({ year: y, month: m });
  }
  return months;
}
