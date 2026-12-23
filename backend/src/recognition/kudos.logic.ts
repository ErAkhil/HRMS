import { addDays, todayIn, type DayKey } from '../leave/leave-dates';
import { zonedInstant } from '../attendance/attendance-time';

export const DAILY_KUDOS_LIMIT = 10;
export const LEADERBOARD_SIZE = 8;

export const MESSAGE_MIN = 5;
export const MESSAGE_MAX = 280;

export const hasKudosLeft = (givenToday: number, limit = DAILY_KUDOS_LIMIT) => givenToday < limit;

/** The UTC instants that bound today in the company's time zone. */
export function companyDay(timeZone: string, now = new Date()) {
  const today: DayKey = todayIn(timeZone, now);
  return { start: zonedInstant(today, 0, timeZone), end: zonedInstant(addDays(today, 1), 0, timeZone) };
}

export const isMonthKey = (value: string) => /^\d{4}-(0[1-9]|1[0-2])$/.test(value);

export const monthOf = (timeZone: string, now = new Date()) => todayIn(timeZone, now).slice(0, 7);

function nextMonth(month: string) {
  const [y, m] = month.split('-').map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
}

/** The UTC instants that bound a calendar month (YYYY-MM) in the company's time zone. */
export function companyMonth(month: string, timeZone: string) {
  return { start: zonedInstant(`${month}-01`, 0, timeZone), end: zonedInstant(`${nextMonth(month)}-01`, 0, timeZone) };
}
