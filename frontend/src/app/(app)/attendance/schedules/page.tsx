import { requireRole } from "@/lib/session";
import { getAttendanceSettings, getScheduleEmployees, getWorkSchedules } from "@/lib/actions/attendance-setup";
import { SchedulesClient } from "./_components/schedules-client";

export const metadata = { title: "Work Schedules | Monja HRMS" };

export default async function SchedulesPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [settings, { fallback, schedules }, employees] = await Promise.all([
    getAttendanceSettings(),
    getWorkSchedules(),
    getScheduleEmployees(),
  ]);
  return <SchedulesClient settings={settings} fallback={fallback} schedules={schedules} employees={employees} />;
}
