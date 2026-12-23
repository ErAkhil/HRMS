/** Minutes counted for a break, rounded the same way the record's breakMinutes total is. */
export function breakMinutesBetween(start: Date, end: Date) {
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
}

/** The row saved when a break closes; null when the end isn't after the start. */
export function closedBreak(recordId: string, start: Date, end: Date) {
  if (end.getTime() <= start.getTime()) return null;
  return { recordId, start, end, minutes: breakMinutesBetween(start, end) };
}
