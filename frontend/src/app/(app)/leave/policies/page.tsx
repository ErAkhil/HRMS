import { requireRole } from "@/lib/session";
import { getLeaveSettings } from "@/lib/actions/leave-settings";
import { PoliciesClient } from "./_components/policies-client";

export const metadata = { title: "Leave Policies | Monja HRMS" };

export default async function LeavePoliciesPage() {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const settings = await getLeaveSettings();
  return <PoliciesClient settings={settings} />;
}
