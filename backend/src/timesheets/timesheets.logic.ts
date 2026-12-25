import type { ProjectStatus, TimesheetStatus } from '@prisma/client';
import { addDays, isDayKey, toDate, weekday, type DayKey } from '../leave/leave-dates';

export const MAX_DAY_MINUTES = 1440;
export const REPORT_MAX_DAYS = 93;
export const EDITABLE: readonly TimesheetStatus[] = ['DRAFT', 'REJECTED'];

/** The Monday of the week that holds `day` (weeks run Monday to Sunday). */
export function mondayOf(day: DayKey): DayKey {
  const wd = weekday(day);
  return addDays(day, wd === 0 ? -6 : 1 - wd);
}

export function weekDays(monday: DayKey): DayKey[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export const inWeek = (day: DayKey, monday: DayKey) => day >= monday && day <= addDays(monday, 6);

export const isEditable = (status: TimesheetStatus) => EDITABLE.includes(status);

/** Days in [from, to], both included. */
export const spanDays = (from: DayKey, to: DayKey) => Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000) + 1;

/**
 * Minutes from what a person types into a cell: "1.5" and "1:30" are both 90, "" is 0.
 * Null when it can't be read; the caller checks the range.
 */
export function parseHours(text: string): number | null {
  const value = text.trim();
  if (value === '') return 0;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (!/^\d{0,2}(\.\d{1,2})?$/.test(value) || value === '.') return null;
  return Math.round(Number(value) * 60);
}

/** 90 → "1:30". */
export function formatMinutes(minutes: number): string {
  const sign = minutes < 0 ? '-' : '';
  const abs = Math.abs(Math.round(minutes));
  return `${sign}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
}

export type EntryShape = { date: DayKey; minutes: number };

export function dayTotals(entries: readonly EntryShape[], days: readonly DayKey[]): number[] {
  return days.map((day) => entries.filter((e) => e.date === day).reduce((sum, e) => sum + e.minutes, 0));
}

export type WeekRow = { projectId?: string | null; taskId?: string | null; billable: boolean; note?: string | null; minutes: number[] };
export type NewEntry = { date: DayKey; projectId: string | null; taskId: string | null; billable: boolean; note: string | null; minutes: number };

/** One entry per non-empty cell of the grid. */
export function rowsToEntries(rows: readonly WeekRow[], days: readonly DayKey[]): NewEntry[] {
  return rows.flatMap((row) =>
    days.flatMap((date, i) => {
      const minutes = row.minutes[i] ?? 0;
      if (minutes <= 0) return [];
      return [{ date, projectId: row.projectId || null, taskId: row.taskId || null, billable: row.billable, note: row.note?.trim() || null, minutes }];
    }),
  );
}

/** The days someone worked here: from their start date to their last day, when one is set. */
export type Employment = { start: DayKey; end: DayKey | null };

/** Why a set of entries can't be saved for this week, or null when it can. */
export function weekEntriesProblem(entries: readonly EntryShape[], monday: DayKey, today: DayKey, employment?: Employment): string | null {
  for (const e of entries) {
    if (!isDayKey(e.date) || !inWeek(e.date, monday)) return `${e.date} is not in the week of ${monday}`;
    if (e.date > today) return `You can't log hours for ${e.date} yet`;
    if (employment && e.date < employment.start) return `You started on ${employment.start}, so you can't log hours for ${e.date}`;
    if (employment?.end && e.date > employment.end) return `Your last day was ${employment.end}, so you can't log hours for ${e.date}`;
    if (!Number.isInteger(e.minutes) || e.minutes < 1 || e.minutes > MAX_DAY_MINUTES) return 'Each entry must be between 1 minute and 24 hours';
  }
  const days = weekDays(monday);
  const over = dayTotals(entries, days).findIndex((total) => total > MAX_DAY_MINUTES);
  return over === -1 ? null : `${days[over]} adds up to more than 24 hours`;
}

export type MinuteSum = { billable: boolean; _sum: { minutes: number | null } };

/** Total and billable minutes from rows grouped by billable. */
export function splitBillable(groups: readonly MinuteSum[]) {
  let minutes = 0;
  let billableMinutes = 0;
  for (const g of groups) {
    const sum = g._sum.minutes ?? 0;
    minutes += sum;
    if (g.billable) billableMinutes += sum;
  }
  return { minutes, billableMinutes };
}

/** Projects that still take hours; a completed or cancelled one keeps only the hours already in a week. */
export const OPEN_PROJECTS: readonly ProjectStatus[] = ['ACTIVE', 'ON_HOLD'];
