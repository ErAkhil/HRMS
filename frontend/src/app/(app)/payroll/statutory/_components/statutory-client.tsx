"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { StatCard } from "@/components/ui/stat-card";
import type { RunStatutory } from "@/lib/actions/payroll-statutory";
import { rupees } from "@/lib/actions/tax-types";
import { downloadCsv } from "@/lib/download";
import { statutoryCsv } from "./statutory-csv";

interface Props {
  runs: { id: string; label: string }[];
  runId: string;
  figures: RunStatutory | null;
  /** Filing files and the TDS challan, shown under the totals. */
  filings: React.ReactNode;
}

const COLS = ["Employee", "UAN / ESI no.", "Gross", "PF wage", "PF emp.", "EPF empr.", "EPS", "ESI emp.", "ESI empr.", "PT", "TDS"];

function PeopleTable({ rows }: Readonly<{ rows: RunStatutory["rows"] }>) {
  if (rows.length === 0) return <p className="px-5 py-8 text-center text-sm text-dark-5 dark:text-dark-6">Nobody was paid in this run.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="thead-row">
            {COLS.map((c, i) => <th key={c} className={`th whitespace-nowrap ${i > 1 ? "text-right" : ""}`}>{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.employeeId} className="tr-body">
              <td className="td">
                <p className="font-medium text-dark dark:text-white">{r.name}</p>
                <p className="text-xs text-dark-5 dark:text-dark-6">{r.employeeCode}{r.pan ? ` · ${r.pan}` : " · no PAN"}</p>
              </td>
              <td className="td text-xs text-dark-5 dark:text-dark-6">
                <p>{r.uan ?? "No UAN"}</p>
                <p>{r.esiNumber ?? "—"}</p>
              </td>
              {[r.gross, r.pfWage, r.pfEmployee, r.pfEmployer, r.eps, r.esiEmployee, r.esiEmployer, r.professionalTax, r.tds].map((v, i) => (
                <td key={i} className="td whitespace-nowrap text-right">{rupees(v)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StatutoryClient({ runs, runId, figures, filings }: Readonly<Props>) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const label = runs.find((r) => r.id === runId)?.label ?? "";

  function pick(id: string) {
    startTransition(() => router.push(`/payroll/statutory?run=${encodeURIComponent(id)}`, { scroll: false }));
  }

  return (
    <div className="space-y-5" aria-busy={isPending}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
          Payroll run
          <select value={runId} onChange={(e) => pick(e.target.value)} className="input-field h-9">
            {runs.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
          </select>
        </label>
        {figures && (
          <button
            onClick={() => downloadCsv(`statutory-${label.replace(/\s+/g, "-").toLowerCase()}.csv`, statutoryCsv(figures))}
            disabled={figures.rows.length === 0}
            className="btn-secondary disabled:opacity-50"
          >
            Download CSV
          </button>
        )}
      </div>

      {figures === null ? (
        <div className="card card-p text-sm text-dark-5 dark:text-dark-6">Couldn&apos;t load the figures for {label}. Please try again.</div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Provident Fund" value={rupees(figures.pf.total)}
              sub={`${figures.pf.members} members · employee ${rupees(figures.pf.employee)} · EPF ${rupees(figures.pf.employerEpf)} · EPS ${rupees(figures.pf.employerEps)}`} />
            <StatCard label="ESI" value={rupees(figures.esi.total)}
              sub={`${figures.esi.members} covered · employee ${rupees(figures.esi.employee)} · employer ${rupees(figures.esi.employer)}`} />
            <StatCard label="Professional tax" value={rupees(figures.professionalTax.reduce((s, p) => s + p.amount, 0))}
              sub={`${figures.professionalTax.reduce((s, p) => s + p.people, 0)} people`} />
            <StatCard label="TDS" value={rupees(figures.tds.total)} sub={`${figures.tds.people} people with tax deducted`} />
          </div>

          {filings}

          <div className="card overflow-hidden">
            <div className="divider p-5"><h2 className="section-title">Professional tax by office</h2></div>
            {figures.professionalTax.length === 0 ? (
              <p className="px-5 py-6 text-sm text-dark-5 dark:text-dark-6">No professional tax was deducted in this run.</p>
            ) : (
              <table className="w-full text-sm">
                <thead><tr className="thead-row"><th className="th">Office</th><th className="th">State</th><th className="th text-right">People</th><th className="th text-right">Amount</th></tr></thead>
                <tbody>
                  {figures.professionalTax.map((p) => (
                    <tr key={p.location} className="tr-body">
                      <td className="td">{p.location}</td>
                      <td className="td">{p.state ?? "—"}</td>
                      <td className="td text-right">{p.people}</td>
                      <td className="td text-right">{rupees(p.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="divider p-5">
              <h2 className="section-title">Per person · {label}</h2>
              <p className="text-muted">{figures.rows.length} people. Missing PAN, UAN or ESI numbers are added on each person&apos;s profile.</p>
            </div>
            <PeopleTable rows={figures.rows} />
          </div>
        </>
      )}
    </div>
  );
}
