import { getPayrollInsights } from "@/lib/actions/payroll";
import { PayrollInsightsClient } from "./_components/payroll-insights-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Payroll Insights" };

export default async function PayrollInsightsPage() {
  const data = await getPayrollInsights().catch(orElse(null));
  return <PayrollInsightsClient data={data} />;
}
