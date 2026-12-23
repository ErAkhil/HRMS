import type { TimesheetEntry, TimesheetStatus } from "@/lib/actions/timesheets";

// Same rules as parseHours/formatMinutes in backend/src/timesheets/timesheets.logic.ts, which holds the tests.
/** Minutes from what a person types: "1.5" and "1:30" are both 90, "" is 0; null when unreadable. */
export function parseHours(text: string): number | null {
  const value = text.trim();
  if (value === "") return 0;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  if (!/^\d{0,2}(\.\d{1,2})?$/.test(value) || value === ".") return null;
  return Math.round(Number(value) * 60);
}

/** 90 → "1:30". */
export function formatMinutes(minutes: number): string {
  const abs = Math.abs(Math.round(minutes));
  return `${minutes < 0 ? "-" : ""}${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, "0")}`;
}

/** Day keys are UTC midnight dates, so adding days never meets a clock change. */
export function addDays(key: string, n: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

export function dayLabel(key: string) {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
}

export function weekLabel(monday: string) {
  const fmt = (key: string) => new Date(`${key}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  return `${fmt(monday)} – ${fmt(addDays(monday, 6))}`;
}

export const STATUS_BADGE: Record<TimesheetStatus, string> = {
  DRAFT: "badge-gray",
  SUBMITTED: "badge-warning",
  APPROVED: "badge-success",
  REJECTED: "badge-error",
};

export const STATUS_LABEL: Record<TimesheetStatus, string> = {
  DRAFT: "Draft",
  SUBMITTED: "Waiting for approval",
  APPROVED: "Approved",
  REJECTED: "Sent back",
};

export type GridRow = {
  key: string;
  projectId: string | null;
  projectName: string | null;
  taskId: string | null;
  taskTitle: string | null;
  billable: boolean;
  note: string;
  minutes: number[];
};

/** Entries with the same project, task, billable flag and note share a grid row; same-day entries add up. */
export function groupEntries(entries: TimesheetEntry[], days: string[]): GridRow[] {
  const rows = new Map<string, GridRow>();
  for (const e of entries) {
    const key = [e.projectId ?? "", e.taskId ?? "", e.billable ? "1" : "0", e.note ?? ""].join("|");
    let row = rows.get(key);
    if (!row) {
      row = {
        key, projectId: e.projectId, projectName: e.project?.name ?? null, taskId: e.taskId, taskTitle: e.task?.title ?? null,
        billable: e.billable, note: e.note ?? "", minutes: days.map(() => 0),
      };
      rows.set(key, row);
    }
    const i = days.indexOf(e.date);
    if (i >= 0) row.minutes[i] += e.minutes;
  }
  return [...rows.values()];
}
