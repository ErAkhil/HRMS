import Link from "next/link";
import type { TdsReturn } from "@/lib/actions/payroll-filings";
import { fyLabel, rupees } from "@/lib/actions/tax-types";
import { FilingWarnings } from "../../_components/filing-download";
import { ReturnDownloads } from "./return-downloads";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const ddmmyyyy = (iso: string) => iso.split("-").reverse().join("/");

function ChallanStatus({ m }: Readonly<{ m: TdsReturn["months"][number] }>) {
  if (m.tds === 0 && !m.challan) return <span className="text-dark-5 dark:text-dark-6">No TDS</span>;
  if (!m.challan) return <span className="badge badge-error">No challan</span>;
  if (m.challan.tax < m.tds) return <span className="badge badge-warning">Short by {rupees(m.tds - m.challan.tax)}</span>;
  return <span className="badge badge-success">Paid</span>;
}

function MonthsTable({ months }: Readonly<{ months: TdsReturn["months"] }>) {
  return (
    <div className="card overflow-hidden">
      <div className="divider p-5"><h2 className="section-title">Months in the quarter</h2></div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="thead-row">
              <th className="th">Month</th>
              <th className="th text-right">People</th>
              <th className="th text-right">TDS</th>
              <th className="th">Challan</th>
              <th className="th text-right">Deposited</th>
              <th className="th">Status</th>
            </tr>
          </thead>
          <tbody>
            {months.map((m) => (
              <tr key={`${m.year}-${m.month}`} className="tr-body">
                <td className="td whitespace-nowrap">
                  {m.runId ? (
                    <Link href={`/payroll/statutory?run=${encodeURIComponent(m.runId)}`} className="font-medium text-primary-600 hover:underline">
                      {MONTHS[m.month - 1]} {m.year}
                    </Link>
                  ) : (
                    <span>{MONTHS[m.month - 1]} {m.year} <span className="text-xs text-dark-5 dark:text-dark-6">· no payroll run</span></span>
                  )}
                </td>
                <td className="td text-right">{m.people}</td>
                <td className="td whitespace-nowrap text-right">{rupees(m.tds)}</td>
                <td className="td text-xs text-dark-5 dark:text-dark-6">
                  {m.challan ? `BSR ${m.challan.bsrCode} · ${ddmmyyyy(m.challan.depositDate)} · no. ${m.challan.challanSerial}` : "—"}
                </td>
                <td className="td whitespace-nowrap text-right">{m.challan ? rupees(m.challan.tax + m.challan.interest + m.challan.fee) : "—"}</td>
                <td className="td"><ChallanStatus m={m} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="px-5 py-3 text-xs text-dark-5 dark:text-dark-6">Enter each month&apos;s challan on the PF, ESI &amp; TDS page for that payroll run.</p>
    </div>
  );
}

function Deductor({ deductor }: Readonly<{ deductor: TdsReturn["deductor"] }>) {
  const missing = !deductor.tan || !deductor.pan;
  return (
    <div className="card card-p space-y-2">
      <h2 className="section-title">Deductor</h2>
      <p className="font-medium text-dark dark:text-white">{deductor.name}</p>
      {deductor.address && <p className="whitespace-pre-line text-sm text-dark-5 dark:text-dark-6">{deductor.address}</p>}
      <p className="text-sm text-dark dark:text-white">TAN: {deductor.tan ?? <span className="text-rose-600 dark:text-rose-400">not set</span>}</p>
      <p className="text-sm text-dark dark:text-white">PAN: {deductor.pan ?? <span className="text-rose-600 dark:text-rose-400">not set</span>}</p>
      {missing && (
        <p className="text-sm">
          <Link href="/payroll/settings" className="font-medium text-primary-600 hover:underline">Add the TAN and PAN in Payroll settings</Link>
        </p>
      )}
    </div>
  );
}

export function TdsReturnView({ data }: Readonly<{ data: TdsReturn }>) {
  return (
    <div className="space-y-5">
      <div className="card card-p flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-dark-5 dark:text-dark-6">{fyLabel(data.fy)} · Q{data.quarter}</p>
          <p className="text-lg font-semibold text-dark dark:text-white">
            TDS {rupees(data.totals.tds)} · deposited {rupees(data.totals.deposited)}
          </p>
        </div>
        <span className={`badge ${data.ready ? "badge-success" : "badge-warning"}`}>{data.ready ? "Ready to file" : "Not ready yet"}</span>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2"><MonthsTable months={data.months} /></div>
        <Deductor deductor={data.deductor} />
      </div>
      <FilingWarnings warnings={data.warnings} title={`To fix before filing (${data.warnings.length})`} />
      <ReturnDownloads key={`${data.fy}-${data.quarter}`} fy={data.fy} quarter={data.quarter} />
    </div>
  );
}
