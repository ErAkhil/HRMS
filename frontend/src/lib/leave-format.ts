export const LEAVE_TYPES = [
  "ANNUAL", "SICK", "CASUAL", "MATERNITY", "PATERNITY", "UNPAID", "OTHER", "WORK_FROM_HOME", "RESTRICTED_HOLIDAY", "COMP_OFF",
] as const;

export type LeaveTypeKey = (typeof LEAVE_TYPES)[number];

const LABELS: Record<LeaveTypeKey, string> = {
  ANNUAL: "Annual Leave",
  SICK: "Sick Leave",
  CASUAL: "Casual Leave",
  MATERNITY: "Maternity Leave",
  PATERNITY: "Paternity Leave",
  UNPAID: "Leave Without Pay",
  OTHER: "Other Leave",
  WORK_FROM_HOME: "Work From Home",
  RESTRICTED_HOLIDAY: "Restricted Holiday",
  COMP_OFF: "Comp Off",
};

export const LEAVE_TYPE_BADGE: Record<LeaveTypeKey, string> = {
  ANNUAL: "bg-primary-50 text-primary-600 dark:bg-primary-900/20",
  SICK: "bg-rose-light text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
  CASUAL: "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  MATERNITY: "bg-pink-50 text-pink-600 dark:bg-pink-900/20",
  PATERNITY: "bg-sky-50 text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  UNPAID: "bg-gray-100 text-dark-5 dark:bg-dark-3",
  OTHER: "bg-violet-100 text-violet-dark dark:bg-violet-dark/20 dark:text-violet-400",
  WORK_FROM_HOME: "bg-emerald-light text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  RESTRICTED_HOLIDAY: "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  COMP_OFF: "bg-sky-50 text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
};

export const LEAVE_TYPE_BAR: Record<LeaveTypeKey, string> = {
  ANNUAL: "bg-primary-600",
  SICK: "bg-rose-500",
  CASUAL: "bg-amber-400",
  MATERNITY: "bg-pink-500",
  PATERNITY: "bg-sky-500",
  UNPAID: "bg-gray-400",
  OTHER: "bg-violet-500",
  WORK_FROM_HOME: "bg-emerald-500",
  RESTRICTED_HOLIDAY: "bg-amber-500",
  COMP_OFF: "bg-sky-400",
};

const isKey = (type: string): type is LeaveTypeKey => (LEAVE_TYPES as readonly string[]).includes(type);

export function leaveTypeLabel(type: string) {
  return isKey(type) ? LABELS[type] : type;
}

export function leaveTypeBadge(type: string) {
  return isKey(type) ? LEAVE_TYPE_BADGE[type] : "bg-gray-2 text-dark-5";
}

export function leaveTypeBar(type: string) {
  return isKey(type) ? LEAVE_TYPE_BAR[type] : "bg-gray-400";
}

/** Leave dates are calendar days; formatting in UTC keeps "2026-12-14" from showing as the 13th west of UTC. */
export function formatLeaveDate(day: string, style: "short" | "long" = "short") {
  const date = new Date(day.length === 10 ? `${day}T00:00:00Z` : day);
  return date.toLocaleDateString("en-US", style === "short"
    ? { month: "short", day: "numeric", timeZone: "UTC" }
    : { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function formatDays(days: number) {
  const n = Number.isInteger(days) ? String(days) : days.toFixed(1);
  return `${n} day${days === 1 || days === 0.5 ? "" : "s"}`;
}

export function halfDayText(r: { halfDay?: boolean; halfDayPeriod?: string | null }) {
  if (!r.halfDay) return null;
  return r.halfDayPeriod === "SECOND" ? "Second half" : "First half";
}
