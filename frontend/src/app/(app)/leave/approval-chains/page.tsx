import { requirePlan, requireRole } from "@/lib/session";
import { getApprovalChains } from "@/lib/actions/approval-routing";
import { ChainsClient } from "./_components/chains-client";

export const metadata = { title: "Approval Chains | Monja HRMS" };

export default async function ApprovalChainsPage() {
  await requirePlan("PRO");
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const { chains, approvers, employees } = await getApprovalChains();
  return <ChainsClient chains={chains} approvers={approvers} employees={employees} />;
}
