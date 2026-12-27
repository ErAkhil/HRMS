import { addDays, isDayKey, type DayKey } from '../leave/leave-dates';

/** How far ahead a salary change may be dated. */
export const SALARY_DAYS_AHEAD = 366;

export type Revision = { annualSalary: number; effectiveFrom: DayKey };

/**
 * The day a salary change takes effect when none is given: today, or the start date for someone who hasn't started,
 * since nobody is paid before they join.
 */
export function defaultSalaryDay(today: DayKey, startDate: DayKey): DayKey {
  return startDate > today ? startDate : today;
}

/** Why a salary change can't take effect on `day`, or null. */
export function salaryDayRefusal(day: string, startDate: DayKey, today: DayKey): string | null {
  if (!isDayKey(day)) return 'Effective from must be a real date written YYYY-MM-DD';
  if (day < startDate) return `A salary change cannot take effect before the start date, ${startDate}`;
  const latest = addDays(today, SALARY_DAYS_AHEAD);
  if (day > latest) return `A salary change cannot take effect later than ${latest}`;
  return null;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Why a salary change can't take effect on `day` because payroll has already paid that time, or null. `lastRun` is the
 * company's latest pay month that was run: its payslips can't be redone, so a change must start after it.
 */
export function paidMonthRefusal(day: DayKey, lastRun: { month: number; year: number } | null): string | null {
  if (!lastRun) return null;
  const { month, year } = lastRun;
  const next = month === 12 ? { month: 1, year: year + 1 } : { month: month + 1, year };
  const firstOpen = `${next.year}-${String(next.month).padStart(2, '0')}-01`;
  if (day >= firstOpen) return null;
  return `Payroll for ${MONTHS[month - 1]} ${year} has already been run. Date the change from 1 ${MONTHS[next.month - 1]} ${next.year} or later.`;
}

/**
 * The annual salary in force on `day`: the latest revision from that day or earlier. Before the first revision the
 * first one applies (the pay someone was hired on), and with no revisions at all, `fallback` (data from before history).
 */
export function salaryOn(revisions: readonly Revision[], day: DayKey, fallback: number): number {
  let found: Revision | undefined;
  let first: Revision | undefined;
  for (const r of revisions) {
    if (!first || r.effectiveFrom < first.effectiveFrom) first = r;
    if (r.effectiveFrom <= day && (!found || r.effectiveFrom > found.effectiveFrom)) found = r;
  }
  return (found ?? first)?.annualSalary ?? fallback;
}

/** A person's revisions for the web, newest first, each marked as past, current or upcoming. */
export function historyRows<T extends Revision>(revisions: readonly T[], today: DayKey) {
  const sorted = [...revisions].sort((a, b) => b.effectiveFrom.localeCompare(a.effectiveFrom));
  const current = sorted.find((r) => r.effectiveFrom <= today);
  return sorted.map((r) => ({ ...r, status: r === current ? 'CURRENT' as const : r.effectiveFrom > today ? 'UPCOMING' as const : 'PAST' as const }));
}
