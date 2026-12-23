import { hasPlanAccess, requireRole } from "@/lib/session";
import { getIdleConfig, getIdleEmployees } from "@/lib/actions/idle";
import { getAttendanceSettings, getScheduleEmployees, getWorkSchedules } from "@/lib/actions/attendance-setup";
import { SchedulesClient } from "./_components/schedules-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Work Schedules | Monja HRMS" };

export default async function SchedulesPage() {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const maxPlan = hasPlanAccess(user.plan, "PRO_MAX");
  const [settings, { fallback, schedules }, employees] = await Promise.all([
    getAttendanceSettings(),
    getWorkSchedules(),
    getScheduleEmployees(),
  ]);
  const [idleConfig, idleEmployees] = maxPlan ? await Promise.all([getIdleConfig(), getIdleEmployees().catch(orElse([]))]) : [null, []];
  const idle = idleConfig ? { config: idleConfig, employees: idleEmployees } : null;
  return <SchedulesClient settings={settings} fallback={fallback} schedules={schedules} employees={employees} idle={idle} />;
}
