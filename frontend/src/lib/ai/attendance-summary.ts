export type AttendanceStatusCount = { status: string; _count: number };

const WORKED = new Set(["PRESENT", "LATE", "REMOTE", "HALF_DAY", "ON_DUTY"]);

/** The company's attendance records of one month, as the API counts them: one per person per day. */
export function formatAttendanceData(rows: AttendanceStatusCount[], month: number, year: number): string {
  const label = new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const count = (status: string) => rows.find((r) => r.status === status)?._count ?? 0;
  const total = rows.reduce((sum, r) => sum + r._count, 0);
  const worked = rows.filter((r) => WORKED.has(r.status)).reduce((sum, r) => sum + r._count, 0);
  return `
## Attendance Summary - ${label} (whole company, one record per person per day)
- **Present**: ${count("PRESENT")}
- **Late**: ${count("LATE")}
- **Remote**: ${count("REMOTE")}
- **Half day**: ${count("HALF_DAY")}
- **On duty**: ${count("ON_DUTY")}
- **On leave**: ${count("ON_LEAVE")}
- **Absent**: ${count("ABSENT")}
- **Attendance Rate**: ${total ? `${((worked / total) * 100).toFixed(1)}%` : "N/A"}
[View attendance records](/attendance)`;
}
