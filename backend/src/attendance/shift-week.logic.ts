import { addDays, isDayKey, weekday, type DayKey } from '../leave/leave-dates';
import type { ShiftType } from './shift-types';

export type PlannedShift = { employeeId: string; day: DayKey; shiftType: ShiftType; notes: string | null };

export const shiftKey = (employeeId: string, day: DayKey) => `${employeeId}_${day}`;

/** The calendar day of a date string, or null. The time part is ignored: a roster day is the same day everywhere. */
export function dayOf(value: string): DayKey | null {
  const day = value.slice(0, 10);
  return isDayKey(day) ? day : null;
}

/** Monday to Sunday of the week that holds this day. */
export function weekOf(day: DayKey): DayKey[] {
  const monday = addDays(day, -((weekday(day) + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** Why this shift breaks the rest rule, given the other shifts by `shiftKey`, or null. */
export function restConflict(employeeId: string, day: DayKey, shiftType: ShiftType, shifts: ReadonlyMap<string, ShiftType>) {
  if (shiftType === 'MORNING' && shifts.get(shiftKey(employeeId, addDays(day, -1))) === 'NIGHT') {
    return 'Cannot assign MORNING immediately after a NIGHT shift';
  }
  if (shiftType === 'NIGHT' && shifts.get(shiftKey(employeeId, addDays(day, 1))) === 'MORNING') {
    return 'Cannot assign NIGHT immediately before a MORNING shift';
  }
  return null;
}

/** The planned shifts that keep the rest rule once all of them are in place. */
export function withoutConflicts(planned: PlannedShift[], saved: ReadonlyMap<string, ShiftType>) {
  const shifts = new Map(saved);
  for (const p of planned) shifts.set(shiftKey(p.employeeId, p.day), p.shiftType);
  return planned.filter((p) => !restConflict(p.employeeId, p.day, p.shiftType, shifts));
}
