import type { DayKey } from '../leave/leave-dates';

export type StatusChange = { day: DayKey; today: DayKey; startDay: DayKey; lastDay: DayKey | null; name: string };

/** Why a manager or HR can't set someone's status on this day, or null. */
export function statusChangeProblem(c: StatusChange): string | null {
  if (c.day > c.today) return "Attendance can't be set for a future day. Approved leave marks future days by itself.";
  if (c.day < c.startDay) return `That day is before ${c.name}'s start date (${c.startDay})`;
  if (c.lastDay && c.day > c.lastDay) return `That day is after ${c.name}'s last working day (${c.lastDay})`;
  return null;
}

type Row = { employeeId: string; lateMinutes: number | null; earlyMinutes: number | null; overBreakMinutes: number | null };

/** Punctuality is shown only to the person and whoever manages them, like clock-in locations. */
export function punctualityFor<T extends Row>(row: T, shown: ReadonlySet<string | null | undefined>) {
  return shown.has(row.employeeId)
    ? { lateMinutes: row.lateMinutes, earlyMinutes: row.earlyMinutes, overBreakMinutes: row.overBreakMinutes }
    : { lateMinutes: null, earlyMinutes: null, overBreakMinutes: null };
}

/**
 * The note a manual status change leaves: "Set manually" added to whatever the day already said (a correction reason,
 * an On Duty reason), never replacing it. The result is never exactly an automatic note, so a holiday keeps the row.
 */
export function manualNote(existing: string | null | undefined, marker: string): string {
  const note = existing?.trim();
  if (!note) return marker;
  return note.endsWith(marker) ? note : `${note} · ${marker}`;
}
