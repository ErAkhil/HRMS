/** The first of this month to today, as the UTC days the audit log is filtered by. */
export function monthToDate(now = new Date()) {
  const day = (d: Date) => d.toISOString().slice(0, 10);
  return { from: day(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))), to: day(now) };
}
