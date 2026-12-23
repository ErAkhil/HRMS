import { addDays, todayIn, type DayKey } from '../leave/leave-dates';
import type { ScheduleRule } from './attendance-status.logic';
import { MINUTES_IN_DAY, minutesFrom, parseHHMM, shiftBounds, zonedInstant } from './attendance-time';

// An overnight shift belongs to the calendar day it starts on; its later times run past 24:00 of that day.

type ShiftTimes = Pick<ScheduleRule, 'startTime' | 'endTime'>;
export type ClockedSession = { checkIn: Date | null; checkOut: Date | null };

/** How long before the start and after the end of an overnight shift a session still counts as that shift. */
export const OVERNIGHT_MARGIN_MINUTES = 240;
/** Longer "overnight" shifts are almost always swapped or mistyped times (09:00–06:00 for 09:00–18:00). */
export const MAX_OVERNIGHT_MINUTES = 16 * 60;

export function isOvernight(rule: ShiftTimes) {
  return shiftBounds(rule).end >= MINUTES_IN_DAY;
}

/** Whether a check-in at `minute` (from the shift day's midnight) starts the overnight shift, not separate daytime work. */
function startsOvernight(rule: ShiftTimes, minute: number) {
  const { start, end } = shiftBounds(rule);
  return isOvernight(rule) && minute >= start - OVERNIGHT_MARGIN_MINUTES && minute < end;
}

/**
 * For a session allowed to run past midnight: when it stops accepting a clock-out, and the time recorded if
 * nobody clocked out. Null for every other session, which ends with its calendar day.
 */
export function overnightClose(rule: ShiftTimes, day: DayKey, checkIn: Date, timeZone: string) {
  if (!startsOvernight(rule, minutesFrom(day, checkIn, timeZone))) return null;
  const { end } = shiftBounds(rule);
  return {
    closesAt: zonedInstant(day, end + OVERNIGHT_MARGIN_MINUTES, timeZone),
    recordedEnd: zonedInstant(day, end, timeZone),
  };
}

/**
 * The attendance day that clocking actions at `now` belong to. After midnight that is still yesterday while an
 * overnight shift runs, and until its margin passes for someone who clocked in for it.
 */
export function shiftDay(rule: ShiftTimes, now: Date, timeZone: string, yesterdaySession: ClockedSession | null): DayKey {
  const today = todayIn(timeZone, now);
  if (!isOvernight(rule)) return today;
  const yesterday = addDays(today, -1);
  if (minutesFrom(yesterday, now, timeZone) < shiftBounds(rule).end) return yesterday;
  const close = yesterdaySession?.checkIn ? overnightClose(rule, yesterday, yesterdaySession.checkIn, timeZone) : null;
  return close && now < close.closesAt ? yesterday : today;
}

/** Whether someone with no record for `day` can no longer clock in for it, so the day can be settled. */
export function shiftIsOver(rule: ShiftTimes, day: DayKey, now: Date, timeZone: string) {
  if (!isOvernight(rule)) return day < todayIn(timeZone, now);
  return minutesFrom(day, now, timeZone) >= shiftBounds(rule).end;
}

/** Schedule rules; returns an error message or null. */
export function scheduleProblem(rule: ShiftTimes & Pick<ScheduleRule, 'breakMinutes'>): string | null {
  if (parseHHMM(rule.startTime) === null || parseHHMM(rule.endTime) === null) return 'Times must be HH:MM';
  const { start, end } = shiftBounds(rule);
  if (start === end) return 'The start and end times must be different';
  if (isOvernight(rule) && end - start > MAX_OVERNIGHT_MINUTES) {
    return `This shift would end the next day and last more than ${MAX_OVERNIGHT_MINUTES / 60} hours. Check the start and end times`;
  }
  if (rule.breakMinutes >= end - start) return 'The break must be shorter than the shift';
  return null;
}

/**
 * Places corrected wall-clock times on their shift day, in minutes from that day's midnight. Only an overnight
 * shift may end the next day, within the same limits as clocking live.
 */
export function correctionSpan(rule: ShiftTimes, inMinute: number, outMinute: number): { start: number; end: number } | { problem: string } {
  const shift = shiftBounds(rule);
  const afterMidnight = isOvernight(rule) && inMinute < shift.end - MINUTES_IN_DAY;
  const start = afterMidnight ? inMinute + MINUTES_IN_DAY : inMinute;
  if (!afterMidnight && outMinute > inMinute) return { start, end: outMinute };
  const end = outMinute + MINUTES_IN_DAY;
  if (!startsOvernight(rule, start) || end <= start) return { problem: 'Clock-out must be after clock-in' };
  if (end > shift.end + OVERNIGHT_MARGIN_MINUTES) {
    return { problem: `Clock-out must be within ${OVERNIGHT_MARGIN_MINUTES / 60} hours of the end of the shift` };
  }
  return { start, end };
}
