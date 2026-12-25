import { toDate, toKey, type DayKey } from '../leave/leave-dates';

/**
 * The last day to save when someone is switched off by hand. Switching off ends their work today, so a scheduled
 * exit further ahead is brought forward (payroll pays up to this day); an earlier day already recorded stands.
 */
export function lastDayOnDeactivation(endDate: Date | null, today: DayKey): { endDate?: Date } {
  return endDate && toKey(endDate) <= today ? {} : { endDate: toDate(today) };
}

/**
 * Whether switching someone back on clears their exit. They are back, so any exit on record, passed or still ahead,
 * no longer applies; otherwise the nightly job could switch them off again. A new exit is started afresh.
 */
export function reactivationClearsExit(exit: { endDate: Date | null; exitReason: string | null }): boolean {
  return !!exit.endDate || !!exit.exitReason;
}
