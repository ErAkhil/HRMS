import {
  getTodayAttendance,
  getMyAttendanceDay,
  getAttendanceStats,
  getMonthlyHeatmap,
} from "@/lib/actions/attendance";
import { requireAuth, hasPlanAccess } from "@/lib/session";
import { getIdleConfig, getMyIdleDay } from "@/lib/actions/idle";
import { AttendancePageClient } from "./_components/AttendancePageClient";
import { orElse } from "@/lib/or-else";

async function myIdleToday() {
  const user = await requireAuth();
  if (!hasPlanAccess(user.plan, "PRO_MAX")) return null;
  const config = await getIdleConfig();
  return config?.enabled && !config.exempt ? getMyIdleDay() : null;
}

export const metadata = { title: "Attendance" };

export default async function AttendancePage() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const year = now.getFullYear();

  const [records, myStatus, stats, heatmap, idle] = await Promise.all([
    getTodayAttendance(),
    getMyAttendanceDay().catch(orElse(null)),
    getAttendanceStats(),
    getMonthlyHeatmap(month, year),
    myIdleToday(),
  ]);

  return (
    <AttendancePageClient
      records={records}
      myDay={myStatus}
      stats={stats}
      heatmap={heatmap}
      month={month}
      year={year}
      idle={idle}
    />
  );
}
