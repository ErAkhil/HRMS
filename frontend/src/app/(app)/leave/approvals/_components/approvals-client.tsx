"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { approveLeave, rejectLeave } from "@/lib/actions/leave";
import { runAction } from "@/lib/run-action";
import Link from "next/link";
import { leaveTypeLabel } from "@/lib/leave-format";
import { Pagination } from "@/components/ui/pagination";
import { ApprovalCard, type ApprovalRequest } from "./approval-card";
import { ApprovalsFiltersForm } from "./approvals-filters";
import { approvalsHref, type ApprovalFilters } from "./approvals-href";

interface Props {
  requests: ApprovalRequest[];
  filters: ApprovalFilters;
  page: { page: number; pageSize: number; total: number };
  /** Every pending request in the queue, whatever the filters and page. */
  pendingCount: number;
  /** The queue couldn't be loaded: say so rather than showing an empty, "all done" queue. */
  loadFailed?: boolean;
}

export function ApprovalsClient({ requests, filters, page, pendingCount, loadFailed = false }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [processing, setProcessing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionedIds, setActionedIds] = useState<Record<string, "approved" | "rejected">>({});

  async function decide(id: string, outcome: "approved" | "rejected") {
    setProcessing(id);
    const decided = await runAction(() => (outcome === "approved" ? approveLeave(id, notes[id]) : rejectLeave(id, notes[id])));
    setProcessing(null);
    if (!decided.ok) {
      setToast(decided.message);
      // Someone else may have decided it, or the employee left: show the queue as it is now.
      router.refresh();
      return;
    }
    // Approved for one level only: the request stays open and the refresh shows who has it next.
    const result = decided.data;
    if (result.message) setNotes((n) => ({ ...n, [id]: "" }));
    else setActionedIds((p) => ({ ...p, [id]: outcome }));
    setToast(result.message ?? (outcome === "approved" ? "Leave approved successfully!" : "Leave rejected."));
    router.refresh();
  }

  return (
    <div className="page-container">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/leave" className="hover:text-primary-600">Leave</Link>
            <span>/</span>
            <span>Approvals</span>
          </div>
          <div className="flex items-center gap-2">
            <h1 className="page-title">Pending Approvals</h1>
            {pendingCount > 0 && (
              <span className="badge-error">
                {pendingCount}
              </span>
            )}
          </div>
          <p className="text-muted mt-0.5">Review and action team leave requests</p>
        </div>
      </div>

      <ApprovalsFiltersForm filters={filters} />

      {/* Cards */}
      <div className="space-y-4">
        {loadFailed ? (
          <div className="card p-12 text-center" role="alert">
            <p className="text-body-medium text-rose-600 dark:text-rose-400">Couldn&apos;t load pending requests</p>
            <p className="text-muted mt-1">Check your connection, then try again. Requests may still be waiting.</p>
            <button type="button" onClick={() => router.refresh()} className="btn-secondary mt-4">Try again</button>
          </div>
        ) : requests.length === 0 ? (
          <div className="card p-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gray-2 dark:bg-dark-3">
              <svg className="h-6 w-6 text-dark-5 dark:text-dark-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-body-medium">{filters.search || filters.leaveType ? "No pending requests match your filters" : "No pending requests"}</p>
            <p className="text-muted mt-1">{filters.search || filters.leaveType ? "Clear the search or choose another leave type." : "All leave requests have been actioned."}</p>
          </div>
        ) : (
          requests.map((req) => {
            const actioned = actionedIds[req.id];

            if (actioned) {
              return (
                <div key={req.id} className="card-p opacity-60">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-gray-2 dark:bg-dark-3 text-sm font-bold text-dark dark:text-white">
                      {req.employeeName.charAt(0)}
                    </div>
                    <div className="flex-1">
                      <p className="text-body-medium">{req.employeeName}</p>
                      <p className="text-muted">{leaveTypeLabel(req.leaveType)}</p>
                    </div>
                    <span className={actioned === "approved" ? "badge-success" : "badge-error"}>
                      {actioned === "approved" ? "Approved" : "Rejected"}
                    </span>
                  </div>
                </div>
              );
            }

            return (
              <ApprovalCard
                key={req.id}
                req={req}
                note={notes[req.id] ?? ""}
                busy={processing === req.id}
                onNote={(value) => setNotes((n) => ({ ...n, [req.id]: value }))}
                onDecide={(outcome) => decide(req.id, outcome)}
              />
            );
          })
        )}
      </div>

      <Pagination page={page.page} pageSize={page.pageSize} total={page.total} hrefFor={(n) => approvalsHref({ ...filters, page: n })} />

      <Toast message={toast} />
    </div>
  );
}
