import { toDate, type DayKey } from '../leave/leave-dates';

/** The last day to save when someone is switched off by hand; a day that is already set, such as a scheduled exit, stands. */
export function lastDayOnDeactivation(endDate: Date | null, today: DayKey): { endDate?: Date } {
  return endDate ? {} : { endDate: toDate(today) };
}

/**
 * Whether switching someone back on also clears their exit. Without a reason nobody scheduled it: the day was only
 * recorded when they were switched off, and can be "tomorrow" on this server when the company's time zone is ahead.
 */
export function reactivationClearsExit(exit: { endDate: Date | null; exitReason: string | null }, startOfTomorrow: Date): boolean {
  return !!exit.endDate && (!exit.exitReason || exit.endDate < startOfTomorrow);
}
