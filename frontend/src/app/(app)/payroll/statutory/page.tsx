import { redirect } from "next/navigation";
import { requireRole } from "@/lib/session";
import { orElse } from "@/lib/or-else";
import { getPayrollRuns } from "@/lib/actions/payroll";
import { getRunStatutory } from "@/lib/actions/payroll-statutory";
import { getTdsChallan } from "@/lib/actions/payroll-filings";
import { companyToday } from "@/lib/company-today";
import { PayrollHrNav } from "../_components/payroll-hr-nav";
import { StatutoryClient } from "./_components/statutory-client";
import { FilingFilesCard } from "./_components/filing-files-card";
import { TdsChallanCard } from "./_components/tds-challan-card";

export const metadata = { title: "PF, ESI and TDS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default async function StatutoryPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const sp = await searchParams;
  const runs = await getPayrollRuns().catch(orElse(null));
  const wanted = typeof sp.run === "string" ? sp.run : "";
  const run = runs?.find((r) => r.id === wanted) ?? runs?.[0];
  if (wanted && runs && run && run.id !== wanted) redirect(`/payroll/statutory?run=${encodeURIComponent(run.id)}`);

  const [figures, challan, today] = run
    ? await Promise.all([getRunStatutory(run.id).catch(orElse(null)), getTdsChallan(run.id).catch(orElse(undefined)), companyToday()])
    : [null, undefined, null];
  const label = run ? `${MONTHS[run.month - 1]} ${run.year}` : "";

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">PF, ESI, professional tax and TDS</h1>
          <p className="text-muted">What each payroll run owes to the PF and ESI offices, the state and the income tax department</p>
        </div>
      </div>
      <PayrollHrNav current="/payroll/statutory" />
      {runs === null && <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load the payroll runs. Please try again.</div>}
      {runs?.length === 0 && (
        <div className="card empty-state"><p className="empty-state-text">No payroll runs yet. Run payroll from the Overview page and its figures appear here.</p></div>
      )}
      {runs && run && (
        <StatutoryClient
          runs={runs.map((r) => ({ id: r.id, label: `${MONTHS[r.month - 1]} ${r.year}` }))}
          runId={run.id}
          figures={figures}
          filings={
            <>
              <FilingFilesCard key={`files-${run.id}`} runId={run.id} label={label} />
              {figures && challan !== undefined && today ? (
                <TdsChallanCard
                  key={`challan-${run.id}`}
                  runId={run.id}
                  label={label}
                  minDate={`${run.year}-${String(run.month).padStart(2, "0")}-01`}
                  maxDate={today.iso}
                  tds={figures.tds.total}
                  challan={challan}
                />
              ) : (
                <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load the TDS challan for {label}. Please try again.</div>
              )}
            </>
          }
        />
      )}
    </div>
  );
}
