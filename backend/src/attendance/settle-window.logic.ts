import { addDays, todayIn, toKey, type DayKey } from '../leave/leave-dates';

/** The company-local day an instant (a creation time, a clock-in) falls on. */
export function localDayOf(instant: Date, timeZone: string): DayKey {
  return todayIn(timeZone, instant);
}

/**
 * The day a stored date field means. A day saved as UTC midnight ("2025-01-01" from a form or an import) is that day
 * in every zone; anything else is a moment, read on the company clock.
 */
export function storedDay(value: Date, timeZone: string): DayKey {
  const midnight = value.getUTCHours() === 0 && value.getUTCMinutes() === 0 && value.getUTCSeconds() === 0 && value.getUTCMilliseconds() === 0;
  return midnight ? toKey(value) : localDayOf(value, timeZone);
}

/** Nobody can clock in on the day the company was created before it existed, so the first day settled is the next one. */
export function firstSettledDay(orgCreatedAt: Date, timeZone: string): DayKey {
  return addDays(localDayOf(orgCreatedAt, timeZone), 1);
}

export type Employment = { startDate: Date; endDate: Date | null; createdAt: Date };

/**
 * The days attendance may be recorded automatically for someone: from their start date (and never before their
 * account existed, since nobody could clock in then) to their last working day.
 */
export function employmentWindow(e: Employment, timeZone: string): { from: DayKey; to: DayKey | null } {
  const start = storedDay(e.startDate, timeZone);
  const added = localDayOf(e.createdAt, timeZone);
  return { from: start > added ? start : added, to: e.endDate ? storedDay(e.endDate, timeZone) : null };
}

export const withinWindow = (day: DayKey, w: { from: DayKey; to: DayKey | null }) => day >= w.from && (w.to === null || day <= w.to);

/** The first day the day-end job should settle: the day after the last run, never older than `oldest` or the company. */
export function settleFrom(last: DayKey | null, yesterday: DayKey, oldest: DayKey, companyFirst: DayKey): DayKey {
  const next = last ? addDays(last, 1) : yesterday;
  const floor = oldest > companyFirst ? oldest : companyFirst;
  return next < floor ? floor : next;
}
