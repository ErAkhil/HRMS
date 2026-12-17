import { requirePlan, requireRole } from "@/lib/session";
import { getDelegations } from "@/lib/actions/approval-routing";
import { DelegationsClient } from "./_components/delegations-client";

export const metadata = { title: "Approval Handover | Monja HRMS" };

export default async function DelegationsPage() {
  await requirePlan("PRO");
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const { delegations, people } = await getDelegations();
  const isAdmin = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  return <DelegationsClient delegations={delegations} people={people} me={user.id} isAdmin={isAdmin} />;
}
