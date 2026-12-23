"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { Pagination } from "@/components/ui/pagination";
import { decideTimesheet, type ApprovalItem, type TimesheetStatus } from "@/lib/actions/timesheets";
import { formatMinutes, STATUS_BADGE, STATUS_LABEL, weekLabel } from "../../_components/hours";
import { approvalsHref, type ApprovalsParams } from "./approvals-href";
import { RejectDialog } from "./reject-dialog";

const STATUSES: (TimesheetStatus | "All")[] = ["SUBMITTED", "APPROVED", "REJECTED", "DRAFT", "All"];

interface Props {
  items: ApprovalItem[];
  paging: { page: number; pageSize: number; total: number };
  params: ApprovalsParams;
  loadFailed: boolean;
}

function emptyText(loadFailed: boolean, status: ApprovalsParams["status"]) {
  if (loadFailed) return "Couldn't load timesheets. Please try again.";
  if (status === "SUBMITTED") return "Nothing is waiting for your approval. Submitted weeks from your team appear here.";
  return "No timesheets with this status from your team.";
}

export function ApprovalsList({ items, paging, params, loadFailed }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ApprovalItem | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);

  async function decide(item: ApprovalItem, decision: "approve" | "reject", note?: string) {
    setBusy(item.id);
    let ok = false;
    try {
      const result = await decideTimesheet(item.id, decision, note);
      ok = result.ok;
      if (result.ok) setToast(decision === "approve" ? "Timesheet approved" : "Timesheet sent back");
      else if (decision === "reject") setRejectError(result.error);
      else setToast(result.error);
    } catch {
      setToast(`Failed to ${decision} the timesheet. Please try again.`);
    } finally {
      setBusy(null);
    }
    if (!ok) return;
    setRejecting(null);
    // A decided week leaves the queue; when it was the last row here, step back a page.
    if (params.status === "SUBMITTED" && items.length === 1 && paging.page > 1) router.push(approvalsHref({ ...params, page: paging.page - 1 }), { scroll: false });
    else router.refresh();
  }

  return (
    <div className="card overflow-hidden">
      <div className="page-header divider p-5">
        <div>
          <h3 className="section-title">Team timesheets</h3>
          <p className="text-muted">{paging.total} week{paging.total === 1 ? "" : "s"}</p>
        </div>
        <nav aria-label="Status" className="flex flex-wrap gap-2">
          {STATUSES.map((s) => (
            <Link key={s} href={approvalsHref({ ...params, status: s, page: 1 })} scroll={false}
              className={s === params.status ? "btn-primary" : "btn-secondary"}>
              {s === "All" ? "All" : STATUS_LABEL[s]}
            </Link>
          ))}
        </nav>
      </div>

      {items.length === 0 ? (
        <p className="px-5 py-10 text-center text-muted">{emptyText(loadFailed, params.status)}</p>
      ) : (
        <div className="w-0 min-w-full overflow-x-auto">
          <table className="w-full text-sm tabular-nums">
            <thead>
              <tr className="thead-row">
                <th className="th">Employee</th>
                <th className="th">Week</th>
                <th className="th !text-right">Hours</th>
                <th className="th !text-right">Billable</th>
                <th className="th">Status</th>
                <th className="th">Action</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} className="tr-body">
                  <td className="td font-medium">{item.employeeName}</td>
                  <td className="td">
                    <Link href={`/timesheets/approvals/${item.id}`} className="text-primary-600 hover:underline">{weekLabel(item.weekStart)}</Link>
                  </td>
                  <td className="td text-right">{formatMinutes(item.minutes)}</td>
                  <td className="td text-right">{formatMinutes(item.billableMinutes)}</td>
                  <td className="td"><span className={STATUS_BADGE[item.status]}>{STATUS_LABEL[item.status]}</span></td>
                  <td className="td">
                    {item.status === "SUBMITTED" ? (
                      <div className="flex gap-2">
                        <button type="button" onClick={() => decide(item, "approve")} disabled={busy === item.id}
                          className="rounded-lg bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100 disabled:opacity-60 dark:bg-emerald-900/20 dark:text-emerald-300">
                          Approve
                        </button>
                        <button type="button" onClick={() => { setRejectError(null); setRejecting(item); }} disabled={busy === item.id}
                          className="rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-60 dark:bg-rose-900/20 dark:text-rose-300">
                          Reject
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted">{item.decisionNote ?? ""}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="px-4"><Pagination {...paging} hrefFor={(page) => approvalsHref({ ...params, page })} /></div>

      {rejecting && (
        <RejectDialog
          employeeName={rejecting.employeeName}
          busy={busy === rejecting.id}
          error={rejectError}
          onCancel={() => setRejecting(null)}
          onReject={(note) => decide(rejecting, "reject", note)}
        />
      )}
      <Toast message={toast} />
    </div>
  );
}
