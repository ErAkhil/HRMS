import { getMyPayslips } from "@/lib/actions/payroll";
import { requireAuth } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { PayslipsClient } from "./_components/payslips-client";

export const metadata = { title: "Payslips" };

export default async function PayslipsPage() {
  const user = await requireAuth();
  const payslips = await getMyPayslips().catch(orElse([]));

  return <PayslipsClient payslips={payslips} orgName={user.orgName} employeeName={user.name ?? ""} />;
}
