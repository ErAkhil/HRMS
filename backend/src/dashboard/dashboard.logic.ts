import type { Prisma } from '@prisma/client';
import { minutesOfDay, formatHHMM } from '../attendance/attendance-time';
import { addDays, countWorkingDays, toDate, toKey, type DayKey } from '../leave/leave-dates';

/** The company month that holds `today`: its label, first day and the first day of the next month. */
export function monthOf(today: DayKey) {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  const next = month === 12 ? `${year + 1}-01-01` : `${year}-${String(month + 1).padStart(2, '0')}-01`;
  return { label: today.slice(0, 7), year, month, first: `${today.slice(0, 7)}-01`, next };
}

/** Checked in today in any way that counts as at work: on time, late, half day, remote or on duty. */
export const AT_WORK_TODAY = {
  OR: [{ checkIn: { not: null } }, { status: { in: ['PRESENT', 'LATE', 'HALF_DAY', 'REMOTE', 'ON_DUTY'] } }],
} satisfies Prisma.AttendanceRecordWhereInput;

/** Requests and claims from people who have left can't be acted on, so they stay out of pending counts. */
export const FROM_ACTIVE = { employee: { isActive: true } } as const;

export const round1 = (n: number) => Math.round(n * 10) / 10;

/** Whole months from the start day to today; never negative for someone who starts later. */
export function tenureMonths(start: DayKey, today: DayKey) {
  const months = (Number(today.slice(0, 4)) - Number(start.slice(0, 4))) * 12 + Number(today.slice(5, 7)) - Number(start.slice(5, 7));
  return Math.max(0, today.slice(8) < start.slice(8) ? months - 1 : months);
}

/** Leavers as a share of everyone employed during the month. */
export function attritionPct(left: number, active: number): number | null {
  const base = active + left;
  return base === 0 ? null : round1((left / base) * 100);
}

/** Working days from the 1st of the month through today. */
export function workingDaysSoFar(today: DayKey, workDays: readonly number[], holidays: readonly Date[]) {
  return countWorkingDays(monthOf(today).first, today, workDays, new Set(holidays.map(toKey)));
}

export function isWorkingDay(day: DayKey, workDays: readonly number[], holidays: readonly Date[]) {
  return countWorkingDays(day, day, workDays, new Set(holidays.map(toKey))) === 1;
}

/** Average wall-clock check-in in the company's time zone, or null with no check-ins. */
export function averageClock(checkIns: readonly Date[], timeZone: string): string | null {
  if (checkIns.length === 0) return null;
  const total = checkIns.reduce((sum, at) => sum + minutesOfDay(at, timeZone), 0);
  return formatHHMM(Math.round(total / checkIns.length));
}

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** "MM-DD" of every day in [today, today + days], so the database can match start dates by month and day. */
export function anniversaryKeys(today: DayKey, days: number): string[] {
  const keys: string[] = [];
  for (let i = 0; i <= days; i++) {
    const day = addDays(today, i);
    keys.push(day.slice(5));
    // Someone who started on 29 February celebrates on the 28th in other years.
    if (day.slice(5) === '02-28' && !isLeapYear(Number(day.slice(0, 4)))) keys.push('02-29');
  }
  return keys;
}

/** The next anniversary on or after today and the years it marks. */
export function nextAnniversary(start: DayKey, today: DayKey): { date: DayKey; years: number } {
  const on = (year: number) => {
    const md = start.slice(5) === '02-29' && !isLeapYear(year) ? '02-28' : start.slice(5);
    return `${year}-${md}`;
  };
  const thisYear = Number(today.slice(0, 4));
  const date = on(thisYear) >= today ? on(thisYear) : on(thisYear + 1);
  return { date, years: Number(date.slice(0, 4)) - Number(start.slice(0, 4)) };
}

/** Average whole days from application to hire, one decimal; null with no hires. */
export function averageDaysToHire(hires: readonly { appliedAt: Date; hiredAt: Date }[]): number | null {
  if (hires.length === 0) return null;
  const days = hires.reduce((sum, h) => sum + Math.max(0, h.hiredAt.getTime() - h.appliedAt.getTime()) / 86_400_000, 0);
  return round1(days / hires.length);
}

/** Counts per status, with every asked-for status present. */
export function countByStatus<S extends string>(rows: readonly { status: string; _count: number }[], statuses: readonly S[]) {
  const counts = Object.fromEntries(statuses.map((s) => [s, 0])) as Record<S, number>;
  const wanted = new Set<string>(statuses);
  for (const row of rows) if (wanted.has(row.status)) counts[row.status as S] = row._count;
  return counts;
}

export const dayRange = (from: DayKey, to: DayKey) => ({ gte: toDate(from), lte: toDate(to) });
