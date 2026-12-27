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
import { companyToday } from "@/lib/company-today";

async function myIdleToday() {
  const user = await requireAuth();
  if (!hasPlanAccess(user.plan, "PRO_MAX")) return null;
  const config = await getIdleConfig();
  return config?.enabled && !config.exempt ? getMyIdleDay() : null;
}

export const metadata = { title: "Attendance" };

export default async function AttendancePage() {
  // The month in the company's time zone, not on the web server's clock.
  const { month, year } = await companyToday();

  // Each part loads on its own, so one failed call doesn't take the clock card down with it.
  const [records, myStatus, stats, heatmap, idle] = await Promise.all([
    getTodayAttendance().catch(orElse(null)),
    getMyAttendanceDay().catch(orElse(null)),
    getAttendanceStats().catch(orElse(null)),
    getMonthlyHeatmap(month, year).catch(orElse(null)),
    myIdleToday().catch(orElse(null)),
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
