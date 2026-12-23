import { getMyPayslips } from "@/lib/actions/payroll";
import { requireAuth } from "@/lib/session";
import { PayslipsClient, type PayslipData } from "./_components/payslips-client";
import { unstable_rethrow } from "next/navigation";

export const metadata = { title: "Payslips" };

export default async function PayslipsPage() {
  const user = await requireAuth();
  let rawPayslips: Awaited<ReturnType<typeof getMyPayslips>> = [];

  try {
    rawPayslips = await getMyPayslips();
  } catch (err) {
    unstable_rethrow(err);
    // Return empty state on error
  }

  const payslips: PayslipData[] = rawPayslips.map((p) => ({
    id: p.id,
    basicSalary: p.basicSalary,
    hra: p.hra,
    allowances: p.allowances,
    grossPay: p.grossPay,
    taxDeduction: p.taxDeduction,
    pfDeduction: p.pfDeduction,
    otherDeductions: p.otherDeductions,
    netPay: p.netPay,
    payrollRun: {
      month: p.payrollRun.month,
      year: p.payrollRun.year,
      status: p.payrollRun.status,
    },
    createdAt: p.createdAt,
  }));

  return <PayslipsClient payslips={payslips} orgName={user.orgName} employeeName={user.name ?? ""} />;
}
