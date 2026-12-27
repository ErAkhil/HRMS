"use client";

import { useState } from "react";
import { exportPayrollCsv } from "@/lib/actions/payroll-export";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "@/app/(app)/attendance/schedules/_components/field";

/** `currentMonth` is YYYY-MM in the company's time zone, worked out on the server. */
export function PayrollExport({ currentMonth }: Readonly<{ currentMonth: string }>) {
  const [month, setMonth] = useState(currentMonth);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleExport() {
    const [year, m] = month.split("-").map(Number);
    setBusy(true);
    setError(null);
    const outcome = await runAction(() => exportPayrollCsv(m, year));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    const url = URL.createObjectURL(new Blob([result.csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = result.filename;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card-p" aria-labelledby="payroll-export-title">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="payroll-export-title" className="section-title">Payroll export</h2>
          <p className="text-muted mt-0.5">One row per employee: days present, leave (paid and unpaid), absences, lateness, worked and overtime hours.</p>
        </div>
        <div className="flex items-end gap-2">
          <label className={LABEL}>
            Month
            <input type="month" value={month} max={currentMonth} onChange={(e) => setMonth(e.target.value)} className={FIELD} />
          </label>
          <button type="button" onClick={handleExport} disabled={busy || !month} className="btn-primary disabled:opacity-50">
            {busy ? "Preparing…" : "Export payroll CSV"}
          </button>
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-rose-600">{error}</p>}
    </section>
  );
}
