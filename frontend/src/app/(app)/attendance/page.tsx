import {
  getTodayAttendance,
  getMyAttendanceDay,
  getAttendanceStats,
  getMonthlyHeatmap,
} from "@/lib/actions/attendance";
import { AttendancePageClient } from "./_components/AttendancePageClient";

export const metadata = { title: "Attendance" };

export default async function AttendancePage() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  const [records, myStatus, stats, heatmap] = await Promise.all([
    getTodayAttendance(),
    getMyAttendanceDay().catch(() => null),
    getAttendanceStats(),
    getMonthlyHeatmap(month, year),
  ]);

  return (
    <AttendancePageClient
      records={records}
      myDay={myStatus}
      stats={stats}
      heatmap={heatmap}
      month={month}
      year={year}
    />
  );
}
