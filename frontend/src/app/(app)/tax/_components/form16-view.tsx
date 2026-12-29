"use client";

import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { fyLabel, rupees, type Form16 } from "@/lib/actions/tax-types";
import { BreakdownTable } from "./breakdown-table";
import { regimeLabel } from "./tax-breakdown";
import { buildForm16Html, day, monthLabel } from "./form16-print";

export function Form16View({ form }: Readonly<{ form: Form16 }>) {
  const { toast, setToast } = useToast();

  function print() {
    const w = window.open("", "_blank");
    if (!w) {
      setToast("Allow pop-ups for this site to print the statement");
      return;
    }
    w.document.write(buildForm16Html(form));
    w.document.close();
  }

  return (
    <div className="space-y-5">
      <div className="card card-p">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="section-title">Form 16 Part B · {fyLabel(form.fy)}</h2>
            <p className="text-muted">{day(form.period.from)} to {day(form.period.to)} · {regimeLabel(form.breakdown.regime)}</p>
          </div>
          <button onClick={print} className="btn-primary">Print / save as PDF</button>
        </div>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase text-dark-5 dark:text-dark-6">Employer</p>
            <p className="text-dark dark:text-white">{form.employer.name}</p>
            {form.employer.address && <p className="text-dark-5 dark:text-dark-6">{form.employer.address}</p>}
            <p className="text-dark-5 dark:text-dark-6">TAN: {form.employer.tan ?? "Not set"}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase text-dark-5 dark:text-dark-6">Employee</p>
            <p className="text-dark dark:text-white">{form.employee.name} ({form.employee.employeeCode})</p>
            {form.employee.title && <p className="text-dark-5 dark:text-dark-6">{form.employee.title}</p>}
            <p className="text-dark-5 dark:text-dark-6">PAN: {form.employee.pan ?? "Not given"}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div className="card card-p">
          <h3 className="section-title mb-3">Tax worked out</h3>
          <BreakdownTable breakdown={form.breakdown} />
          {form.priorIncome && (
            <p className="mt-3 text-xs text-dark-5 dark:text-dark-6">
              Includes {rupees(form.priorIncome.gross)} paid elsewhere earlier in the year, with {rupees(form.priorIncome.tds)} tax deducted.
            </p>
          )}
        </div>
        <div className="card card-p">
          <h3 className="section-title mb-3">Tax deducted</h3>
          <table className="w-full text-sm">
            <tbody>
              {form.quarters.map((q) => (
                <tr key={q.q} className="tr-body"><td className="px-3 py-1.5">Quarter {q.q}</td><td className="px-3 py-1.5 text-right">{rupees(q.tds)}</td></tr>
              ))}
              <tr className="thead-row"><td className="px-3 py-1.5 font-semibold">Total</td><td className="px-3 py-1.5 text-right font-semibold">{rupees(form.totalTdsDeducted)}</td></tr>
            </tbody>
          </table>
        </div>
      </div>

      <div className="card overflow-hidden">
        <div className="divider p-5"><h3 className="section-title">Month by month</h3></div>
        {form.months.length === 0 ? (
          <p className="px-5 py-6 text-sm text-dark-5 dark:text-dark-6">No payslips in this financial year yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="thead-row">
                  {["Month", "Gross", "PF", "ESI", "Prof. tax", "TDS"].map((h, i) => <th key={h} className={`th ${i ? "text-right" : ""}`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {form.months.map((m) => (
                  <tr key={`${m.year}-${m.month}`} className="tr-body">
                    <td className="td">{monthLabel(m.year, m.month)}</td>
                    {[m.gross, m.pf, m.esi, m.professionalTax, m.tds].map((v, i) => <td key={i} className="td text-right">{rupees(v)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <p className="text-xs text-dark-5 dark:text-dark-6">
        Part A, the TDS certificate from TRACES, is issued separately by the employer. Figures follow the rules set in payroll; a chartered
        accountant should confirm them.
      </p>
      <Toast message={toast} />
    </div>
  );
}
