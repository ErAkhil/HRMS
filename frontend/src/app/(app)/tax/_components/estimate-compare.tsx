import { rupees, type MyTax, type TaxBreakdown } from "@/lib/actions/tax-types";
import { BreakdownTable } from "./breakdown-table";

function recommendation(tax: MyTax): string {
  const { new: n, old: o } = tax.estimate;
  const diff = Math.abs(n.totalTax - o.totalTax);
  if (diff < 1) return "Both regimes come to the same tax on what is approved so far.";
  const cheaper = n.totalTax < o.totalTax ? "new" : "old";
  const base = `The ${cheaper} regime is about ${rupees(diff)} a year lower on what is approved so far.`;
  if (cheaper === "new" && tax.regime === "OLD") return `${base} Unless more savings are approved, the new regime looks better for you.`;
  if (cheaper === "old" && tax.regime === "NEW") return `${base} Switching to the old regime could save you that, if the declarations stay approved.`;
  return `${base} You are already on it.`;
}

function Column({ title, breakdown, active }: Readonly<{ title: string; breakdown: TaxBreakdown; active: boolean }>) {
  return (
    <div className={`rounded-xl border p-3 ${active ? "border-primary-600" : "border-gray-3 dark:border-dark-3"}`}>
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold text-dark dark:text-white">{title}</p>
        {active && <span className="badge-info">Yours</span>}
      </div>
      <BreakdownTable breakdown={breakdown} />
    </div>
  );
}

/** Both regimes on the same projected pay, so the employee can see which one costs less. */
export function EstimateCompare({ tax }: Readonly<{ tax: MyTax }>) {
  const { estimate } = tax;
  return (
    <div className="card card-p space-y-4">
      <div>
        <h2 className="section-title">Estimated tax for the year</h2>
        <p className="text-muted">
          Projected from pay so far and your current salary for the rest of the year. Tax deducted so far:{" "}
          <span className="font-semibold text-dark dark:text-white">{rupees(estimate.deductedSoFar)}</span> · monthly TDS from now:{" "}
          <span className="font-semibold text-dark dark:text-white">{rupees(estimate.monthlyTds)}</span>
        </p>
      </div>
      <p className="rounded-lg bg-sky-50 px-3 py-2 text-sm text-sky-dark dark:bg-sky-dark/10 dark:text-sky">{recommendation(tax)}</p>
      <div className="grid gap-4 md:grid-cols-2">
        <Column title="New regime" breakdown={estimate.new} active={tax.regime === "NEW"} />
        <Column title="Old regime" breakdown={estimate.old} active={tax.regime === "OLD"} />
      </div>
    </div>
  );
}
