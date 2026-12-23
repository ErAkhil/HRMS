"use client";

import { useState, useTransition } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import type { SerializedAuditLog } from "@/lib/actions/audit";
import type { EventType } from "./event-types";

const severityColors: Record<string, string> = {
  Info: "badge-ai",
  Warning: "badge-warning",
  Error: "badge-error",
  Critical: "badge-error bg-rose-600 text-white dark:bg-rose-600 dark:text-white",
};

interface Props {
  /** The newest events; the API returns at most 500. */
  logs: SerializedAuditLog[];
  /** Every event matching the filters. */
  total: number;
  types: EventType[];
  from: string;
  to: string;
  type: string;
}

function AuditHeader({ shown, total, fromDate, toDate, onDateChange, onExport }: Readonly<{ shown: number; total: number; fromDate: string; toDate: string; onDateChange: (field: "from" | "to", value: string) => void; onExport: () => void }>) {
  const eventSuffix = total === 1 ? "" : "s";

  return (
    <div className="page-header">
      <div>
        <h1 className="page-title">Audit Logs</h1>
        <p className="mt-0.5 text-muted">Activity in your company — {total} event{eventSuffix} found</p>
        {shown < total && (
          <p className="mt-0.5 text-sm text-amber-700 dark:text-amber-300">
            Showing and exporting only the newest {shown}. Choose shorter dates or one type to get the rest.
          </p>
        )}
      </div>
      <div className="flex items-center gap-2">
        <input type="date" value={fromDate} onChange={(e) => onDateChange("from", e.target.value)} className="input-field h-9" />
        <span className="text-muted">to</span>
        <input type="date" value={toDate} onChange={(e) => onDateChange("to", e.target.value)} className="input-field h-9" />
        <button onClick={onExport} className="btn-primary flex items-center gap-1.5">
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
          Export
        </button>
      </div>
    </div>
  );
}

function EventTypeFilter({ types, activeFilter, onFilter }: Readonly<{ types: EventType[]; activeFilter: string; onFilter: (t: string) => void }>) {
  return (
    <div className="flex flex-wrap gap-2">
      {types.map((t) => (
        <button key={t.value} onClick={() => onFilter(t.value)} className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors ${activeFilter === t.value ? "bg-primary-600 text-white" : "btn-secondary"}`}>
          {t.label}
        </button>
      ))}
    </div>
  );
}

function AuditRow({ log }: Readonly<{ log: SerializedAuditLog }>) {
  return (
    <tr className="tr-body">
      <td className="td font-mono text-xs whitespace-nowrap">{new Date(log.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
      <td className="td font-medium whitespace-nowrap">{log.userEmail}</td>
      <td className="td"><span className="text-body">{log.action}</span></td>
      <td className="td text-muted">{log.resource}</td>
      <td className="td font-mono text-xs text-muted">{log.ipAddress ?? "—"}</td>
      <td className="td"><span className={severityColors[log.severity] ?? severityColors.Info}>{log.severity}</span></td>
    </tr>
  );
}

function AuditTable({ logs }: Readonly<{ logs: SerializedAuditLog[] }>) {
  return (
    <div className="card overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="thead-row">
              <th className="th">Timestamp</th>
              <th className="th">User</th>
              <th className="th">Action</th>
              <th className="th">Resource</th>
              <th className="th">IP Address</th>
              <th className="th">Severity</th>
            </tr>
          </thead>
          <tbody>
            {logs.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-8 text-center text-muted">
                  No audit events found for the selected period
                </td>
              </tr>
            )}
            {logs.map((log) => (
              <AuditRow key={log.id} log={log} />
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** Quoted, and with a leading ' where a spreadsheet would otherwise run the text as a formula. */
function csvCell(value: string) {
  return `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
}

function buildCsvExport(logs: SerializedAuditLog[]) {
  const header = "Date,User,Action,Resource,Details,IP,Severity";
  const rows = logs.map((l) => [new Date(l.createdAt).toISOString(), l.userEmail, l.action, l.resource, l.details ?? "", l.ipAddress ?? "", l.severity].map(csvCell).join(","));
  return [header, ...rows].join("\n");
}

export function AuditClient({ logs, total, types, from, to, type }: Readonly<Props>) {
  const router = useRouter();
  const pathname = usePathname();
  const [, startTransition] = useTransition();
  const [fromDate, setFromDate] = useState(from);
  const [toDate, setToDate] = useState(to);
  const [activeFilter, setActiveFilter] = useState(type);
  const { toast, setToast } = useToast();

  function applyFilters(newFrom: string, newTo: string, newType: string) {
    const params = new URLSearchParams({ from: newFrom, to: newTo, type: newType });
    startTransition(() => {
      router.push(`${pathname}?${params.toString()}`);
    });
  }

  function handleDateChange(field: "from" | "to", value: string) {
    if (field === "from") {
      setFromDate(value);
      applyFilters(value, toDate, activeFilter);
    } else {
      setToDate(value);
      applyFilters(fromDate, value, activeFilter);
    }
  }

  function handleExport() {
    const csv = buildCsvExport(logs);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `audit-log-${fromDate}-to-${toDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setToast(logs.length < total ? `Exported the newest ${logs.length} of ${total} events` : `Exported ${logs.length} ${logs.length === 1 ? "event" : "events"}`);
  }

  return (
    <div className="page-container">
      <AuditHeader shown={logs.length} total={total} fromDate={fromDate} toDate={toDate} onDateChange={handleDateChange} onExport={handleExport} />
      <EventTypeFilter types={types} activeFilter={activeFilter} onFilter={(t) => {
        setActiveFilter(t);
        applyFilters(fromDate, toDate, t);
      }} />
      <AuditTable logs={logs} />
      <Toast message={toast} />
    </div>
  );
}
