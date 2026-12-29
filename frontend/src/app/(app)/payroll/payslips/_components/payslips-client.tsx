"use client";

import { useState } from "react";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import Link from "next/link";
import { buildPayslipHtml, fmt } from "./payslip-print";
import { deductions, earnings, isStatutory, totalDeductions, type PayslipData } from "./payslip-lines";
import { LinesTable, StatutorySection } from "./payslip-tables";
import { regimeLabel } from "@/app/(app)/tax/_components/tax-breakdown";

const MONTH_NAMES = [
  "", "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

interface PayslipsClientProps {
  payslips: PayslipData[];
  orgName: string;
  employeeName: string;
}

export function PayslipsClient({ payslips, orgName, employeeName }: Readonly<PayslipsClientProps>) {
  const { toast, setToast } = useToast();

  const monthLabels = payslips.map(
    (p) => `${MONTH_NAMES[p.payrollRun.month]} ${p.payrollRun.year}`
  );

  const [activeIdx, setActiveIdx] = useState(0);

  const active = payslips[activeIdx];

  const ytd = active
    ? payslips.filter((p) => p.payrollRun.year === active.payrollRun.year && p.payrollRun.month <= active.payrollRun.month)
    : [];
  const ytdGross = ytd.reduce((sum, p) => sum + p.grossPay, 0);
  const ytdNet = ytd.reduce((sum, p) => sum + p.netPay, 0);
  const ytdTax = ytd.reduce((sum, p) => sum + p.taxDeduction, 0);
  const ytdLabel = active ? `YTD ${active.payrollRun.year}` : "YTD";

  if (payslips.length === 0) {
    return (
      <div className="page-container">
        <div className="page-header">
          <div>
            <div className="flex items-center gap-2 text-muted mb-1">
              <Link href="/payroll" className="hover:text-primary-600">Payroll</Link>
              <span>/</span>
              <span>Payslips</span>
            </div>
            <h1 className="page-title">Payslips</h1>
          </div>
        </div>
        <div className="card empty-state">
          <p className="empty-state-text">No payslips found. Payslips will appear here once payroll is processed.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header">
        <div>
          <div className="flex items-center gap-2 text-muted mb-1">
            <Link href="/payroll" className="hover:text-primary-600">Payroll</Link>
            <span>/</span>
            <span>Payslips</span>
          </div>
          <h1 className="page-title">Payslips</h1>
        </div>
        {/* YTD summary */}
        <div className="flex items-center gap-6 text-right">
          <div>
            <p className="text-muted">{ytdLabel} Gross</p>
            <p className="text-sm font-bold text-dark dark:text-white">{fmt(ytdGross)}</p>
          </div>
          <div>
            <p className="text-muted">{ytdLabel} Net</p>
            <p className="text-sm font-bold text-emerald-600 dark:text-emerald">{fmt(ytdNet)}</p>
          </div>
          <div>
            <p className="text-muted">{ytdLabel} Tax</p>
            <p className="text-sm font-bold text-rose-600 dark:text-rose">{fmt(ytdTax)}</p>
          </div>
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Month List */}
        <div className="lg:col-span-3">
          <div className="card overflow-hidden">
            <div className="p-4 divider">
              <p className="section-title">Select Period</p>
            </div>
            <div className="p-2">
              {monthLabels.map((label, idx) => (
                <button
                  key={payslips[idx].id}
                  onClick={() => setActiveIdx(idx)}
                  className={`w-full rounded-lg px-4 py-2.5 text-left text-sm transition-colors ${
                    activeIdx === idx
                      ? "bg-primary-600 font-semibold text-white"
                      : "border border-gray-3 text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Payslip Document */}
        <div className="lg:col-span-9">
          <div className="card overflow-hidden">
            {/* Payslip Header */}
            <div className="divider bg-gray-1 p-6 dark:bg-dark-3">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-lg font-bold text-dark dark:text-white">{orgName}</h2>
                  <p className="text-muted">{employeeName}</p>
                </div>
                <div className="text-right">
                  <p className="text-body-medium">PAYSLIP</p>
                  <p className="text-muted">
                    {MONTH_NAMES[active.payrollRun.month]} {active.payrollRun.year}
                  </p>
                  <p className="text-muted">
                    Status:{" "}
                    <span className="font-semibold capitalize">{active.payrollRun.status.toLowerCase()}</span>
                  </p>
                  {active.taxRegime && <p className="text-muted">Tax: {regimeLabel(active.taxRegime)}</p>}
                </div>
              </div>
            </div>

            <div className="p-6 space-y-5">
              {/* Period label */}
              <div>
                <p className="text-muted">
                  Pay Period:{" "}
                  <span className="font-semibold text-dark dark:text-white">
                    {MONTH_NAMES[active.payrollRun.month]} {active.payrollRun.year}
                  </span>
                </p>
              </div>

              <div className="grid gap-5 md:grid-cols-2">
                <LinesTable title="Earnings" lines={earnings(active)} totalLabel="Gross Earnings" total={active.grossPay} tone="earn" />
                <LinesTable title="Deductions" lines={deductions(active)} totalLabel="Total Deductions" total={totalDeductions(active)} tone="deduct" />
              </div>

              {/* Net Pay */}
              <div className="rounded-xl border-2 border-primary-600 bg-primary-50 p-5 dark:bg-primary-900/10">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-muted">Net Pay (Take Home)</p>
                    <p className="text-3xl font-bold text-dark dark:text-white mt-1">{fmt(active.netPay)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-muted">Pay Period</p>
                    <p className="text-body-medium">
                      {MONTH_NAMES[active.payrollRun.month]} {active.payrollRun.year}
                    </p>
                  </div>
                </div>
              </div>

              {isStatutory(active) && <StatutorySection payslip={active} />}

              {/* Actions */}
              <div className="flex flex-wrap gap-3 divider pt-4">
                <button
                  onClick={() => {
                    const period = `${MONTH_NAMES[active.payrollRun.month]} ${active.payrollRun.year}`;
                    const html = buildPayslipHtml(active, period, orgName, employeeName);
                    const w = window.open("", "_blank");
                    if (!w) {
                      setToast("Allow pop-ups for this site to download the payslip");
                      return;
                    }
                    w.document.write(html);
                    w.document.close();
                  }}
                  className="btn-primary flex items-center gap-2"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Download PDF
                </button>
                <button
                  onClick={() => typeof window !== "undefined" && window.print()}
                  className="btn-secondary flex items-center gap-2"
                >
                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                  </svg>
                  Print
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Toast message={toast} />
    </div>
  );
}
