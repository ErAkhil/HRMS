// Leave dates are calendar days ("YYYY-MM-DD"), stored as @db.Date (UTC midnight). All arithmetic stays in UTC
// so a server in another time zone can't shift a day; "today" is resolved in the org's own time zone.

export type DayKey = string;

const DAY_MS = 86_400_000;

// Building a formatter costs far more than using one, and nearly every request needs today's date.
const dayFormats = new Map<string, Intl.DateTimeFormat>();

function dayFormat(timeZone: string) {
  let format = dayFormats.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    dayFormats.set(timeZone, format);
  }
  return format;
}

export function todayIn(timeZone: string, now = new Date()): DayKey {
  return dayFormat(timeZone).format(now);
}

export const toDate = (key: DayKey) => new Date(`${key}T00:00:00.000Z`);
export const toKey = (date: Date): DayKey => date.toISOString().slice(0, 10);
export const addDays = (key: DayKey, n: number) => toKey(new Date(toDate(key).getTime() + n * DAY_MS));
export const weekday = (key: DayKey) => toDate(key).getUTCDay();
export const yearOf = (key: DayKey) => Number(key.slice(0, 4));

export function isDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = toDate(value);
  return !Number.isNaN(d.getTime()) && toKey(d) === value;
}

export function* eachDay(start: DayKey, end: DayKey): Generator<DayKey> {
  for (let day = start; day <= end; day = addDays(day, 1)) yield day;
}

/** What a request uses: its working days, or 0.5 for a half day on a working day. */
export function leaveDays(start: DayKey, end: DayKey, halfDay: boolean, workDays: readonly number[], holidays: ReadonlySet<DayKey>) {
  const working = countWorkingDays(start, end, workDays, holidays);
  return halfDay ? Math.min(working, 0.5) : working;
}

/** Working days in [start, end]: on the org's work week and not a (non-optional) holiday. */
export function countWorkingDays(start: DayKey, end: DayKey, workDays: readonly number[], holidays: ReadonlySet<DayKey>) {
  let count = 0;
  for (const day of eachDay(start, end)) {
    if (workDays.includes(weekday(day)) && !holidays.has(day)) count++;
  }
  return count;
}
