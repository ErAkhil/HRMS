import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { companyToday } from "@/lib/company-today";
import { getTdsReturn } from "@/lib/actions/payroll-filings";
import { fyLabel, fyOfDay, fyParam } from "@/lib/actions/tax-types";
import { PayrollHrNav } from "../_components/payroll-hr-nav";
import { PeriodPicker } from "./_components/period-picker";
import { TdsReturnView } from "./_components/tds-return-view";

export const metadata = { title: "TDS returns" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/** Q1 is Apr-Jun. */
const quarterOf = (month: number) => (month >= 4 ? Math.floor((month - 4) / 3) + 1 : 4);

export default async function TdsReturnsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const [sp, today] = await Promise.all([searchParams, companyToday()]);
  const currentFy = fyOfDay(today.year, today.month);
  // Returns are filed after a quarter ends, so open on the last finished one.
  const current = quarterOf(today.month);
  const lastFy = current === 1 ? currentFy - 1 : currentFy;
  const lastQuarter = current === 1 ? 4 : current - 1;

  const fy = fyParam(sp.fy, lastFy);
  const q = Number(sp.quarter);
  const quarter = typeof sp.fy === "string" || typeof sp.quarter === "string" ? (Number.isInteger(q) && q >= 1 && q <= 4 ? q : 1) : lastQuarter;
  const data = await getTdsReturn(fy, quarter).catch(orElse(null));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">TDS returns (Form 24Q)</h1>
          <p className="text-muted">Salary TDS for each quarter: what was deducted, the challans that paid it, and the files for the return</p>
        </div>
      </div>
      <PayrollHrNav current="/payroll/tds-returns" />
      <PeriodPicker fy={fy} quarter={quarter} currentFy={currentFy} />
      {data ? (
        <TdsReturnView data={data} />
      ) : (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">
          Couldn&apos;t load the TDS return for {fyLabel(fy)} Q{quarter}. Please try again.
        </div>
      )}
    </div>
  );
}
