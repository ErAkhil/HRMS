export type AttendanceBucket = "present" | "late" | "remote" | "onLeave" | "absent" | "halfDay" | "onDuty";

export type AttendanceStatusChangePayload = {
  employeeId?: string;
  previousStatus?: string | null;
  status?: string | null;
};

export const attendanceStatusToBucket: Record<string, AttendanceBucket> = {
  PRESENT: "present",
  LATE: "late",
  REMOTE: "remote",
  ON_LEAVE: "onLeave",
  ABSENT: "absent",
  HALF_DAY: "halfDay",
  ON_DUTY: "onDuty",
};

/** Moves one person between status buckets; buckets the caller doesn't track are ignored. */
export function applyAttendanceStatusChange<T extends Partial<Record<AttendanceBucket, number>>>(
  prev: T,
  previousStatus?: string | null,
  nextStatus?: string | null,
): T {
  const next = { ...prev };
  const previousKey = previousStatus ? attendanceStatusToBucket[previousStatus] : undefined;
  const nextKey = nextStatus ? attendanceStatusToBucket[nextStatus] : undefined;
  const bump = (key: AttendanceBucket, by: number) => {
    const current = next[key];
    if (typeof current === "number") (next as Partial<Record<AttendanceBucket, number>>)[key] = Math.max(0, current + by);
  };
  if (previousKey) bump(previousKey, -1);
  if (nextKey) bump(nextKey, 1);
  return next;
}
