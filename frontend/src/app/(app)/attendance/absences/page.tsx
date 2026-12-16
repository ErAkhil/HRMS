import { requireAuth, hasPlanAccess } from "@/lib/session";
import { getAbsences } from "@/lib/actions/attendance-corrections";
import { getScheduleEmployees } from "@/lib/actions/attendance-setup";
import { AbsencesClient } from "./_components/absences-client";

export const metadata = { title: "Absences | Monja HRMS" };

export default async function AbsencesPage() {
  const user = await requireAuth();
  const manager = user.role === "MANAGER" || user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  const hr = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  const advanced = hasPlanAccess(user.plan, "PRO");
  const [rows, employees] = await Promise.all([
    getAbsences(!manager),
    hr && advanced ? getScheduleEmployees() : Promise.resolve([]),
  ]);
  return <AbsencesClient rows={rows} manager={manager} advanced={advanced} employees={employees} selfId={user.employeeId ?? null} />;
}
