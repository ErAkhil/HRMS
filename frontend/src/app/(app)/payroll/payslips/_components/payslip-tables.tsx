import { BreakdownTable } from "@/app/(app)/tax/_components/breakdown-table";
import { regimeLabel } from "@/app/(app)/tax/_components/tax-breakdown";
import { fmt } from "./payslip-print";
import { employerLines, taxBreakdownOf, tdsSpreadLines, type Line, type PayslipData } from "./payslip-lines";

const TH = "px-3 py-2 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6";

export function LinesTable({ title, lines, totalLabel, total, tone }: Readonly<{
  title: string;
  lines: Line[];
  totalLabel: string;
  total: number;
  tone: "earn" | "deduct" | "plain";
}>) {
  const amountCls = {
    earn: "text-emerald-dark dark:text-emerald",
    deduct: "text-rose-dark dark:text-rose",
    plain: "text-dark dark:text-white",
  }[tone];
  return (
    <div>
      <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">{title}</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="thead-row">
              <th className={`${TH} text-left`}>Component</th>
              <th className={`${TH} text-right`}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.label} className="tr-body">
                <td className="px-3 py-2 text-dark dark:text-white">{l.label}</td>
                <td className={`px-3 py-2 text-right font-medium ${amountCls}`}>{fmt(l.amount)}</td>
              </tr>
            ))}
            <tr className="thead-row">
              <td className="px-3 py-2 text-sm font-bold text-dark dark:text-white">{totalLabel}</td>
              <td className={`px-3 py-2 text-right text-sm font-bold ${tone === "deduct" ? amountCls : "text-dark dark:text-white"}`}>{fmt(total)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Employer contributions and the tax working; only on payslips run with statutory payroll. */
export function StatutorySection({ payslip }: Readonly<{ payslip: PayslipData }>) {
  const breakdown = taxBreakdownOf(payslip.taxDetail);
  return (
    <div className="grid gap-5 md:grid-cols-2">
      <div>
        <LinesTable
          title="Paid by the employer (not deducted)"
          lines={employerLines(payslip)}
          totalLabel="Total cost to company"
          total={payslip.employerCost}
          tone="plain"
        />
        <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">Cost to company is gross pay plus the employer&apos;s PF, pension and ESI.</p>
      </div>
      <div>
        <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">
          How tax was worked out{payslip.taxRegime ? ` · ${regimeLabel(payslip.taxRegime)}` : ""}
        </p>
        {breakdown ? (
          <>
            <BreakdownTable breakdown={breakdown} />
            <table className="mt-2 w-full text-sm">
              <tbody>
                {tdsSpreadLines(payslip.taxDetail, payslip.taxDeduction).map((l) => (
                  <tr key={l.label} className="tr-body">
                    <td className="px-3 py-1.5 text-dark-5 dark:text-dark-6">{l.label}</td>
                    <td className="px-3 py-1.5 text-right text-dark dark:text-white">{fmt(l.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">
              Projected for the whole financial year. The month&apos;s TDS is the year&apos;s tax less tax already deducted,
              spread over the months left.
            </p>
          </>
        ) : (
          <p className="text-sm text-dark-5 dark:text-dark-6">No tax working was saved with this payslip.</p>
        )}
      </div>
    </div>
  );
}
