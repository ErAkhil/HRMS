import { toKey, type DayKey } from '../leave/leave-dates';

/** Whether a last working day has passed on the company's `today`: people keep access through their last day. */
export function exitIsDue(lastDay: Date, today: DayKey): boolean {
  return toKey(lastDay) < today;
}
