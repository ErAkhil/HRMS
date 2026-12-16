"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { approveLeave, rejectLeave } from "@/lib/actions/leave";
import Link from "next/link";
import { formatDays, formatLeaveDate, halfDayText, leaveTypeBadge, leaveTypeLabel } from "@/lib/leave-format";

type LeaveRequest = {
  id: string;
  employeeName: string;
  employeeDept: string;
  leaveType: string;
  startDate: string;
  endDate: string;
  days: number;
  halfDay: boolean;
  halfDayPeriod: "FIRST" | "SECOND" | null;
  reason: string;
  status: string;
  createdAt: string;
};

export function ApprovalsClient({ requests }: Readonly<{ requests: LeaveRequest[] }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [filter, setFilter] = useState("All");
  const [processing, setProcessing] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [actionedIds, setActionedIds] = useState<Record<string, "approved" | "rejected">>({});

  const filtered = requests.filter((r) => {
    if (filter === "All") return true;
    return r.leaveType === filter.toUpperCase();
  });

  async function decide(id: string, outcome: "approved" | "rejected") {
    setProcessing(id);
    const result = outcome === "approved" ? await approveLeave(id, notes[id]) : await rejectLeave(id, notes[id]);
    setProcessing(null);
    if (!result.ok) {
      setToast(result.error);
      return;
    }
    setActionedIds((p) => ({ ...p, [id]: outcome }));
    setToast(outcome === "approved" ? "Leave approved successfully!" : "Leave rejected.");
    router.refresh();
  }

  const pendingCount = requests.filter((r) => !actionedIds[r.id]).length;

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

      {/* Filter tabs */}
      <div className="flex flex-wrap items-center gap-1">
        {["All", "Annual", "Sick", "Casual", "Restricted_Holiday"].map((cat) => (
          <button
            key={cat}
            onClick={() => setFilter(cat)}
            className={filter === cat ? "btn-primary" : "btn-secondary"}
          >
            {cat === "Restricted_Holiday" ? "Restricted Holiday" : cat}
          </button>
        ))}
      </div>

      {/* Cards */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="card p-12 text-center">
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gray-2 dark:bg-dark-3">
              <svg className="h-6 w-6 text-dark-5 dark:text-dark-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <p className="text-body-medium">No pending requests</p>
            <p className="text-muted mt-1">All leave requests have been actioned.</p>
          </div>
        ) : (
          filtered.map((req) => {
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

            const created = new Date(req.createdAt);
            const daysAgo = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(created).setHours(0, 0, 0, 0)) / 86400000);

            return (
              <div key={req.id} className="card-p">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-600 text-sm font-bold text-white">
                      {req.employeeName.charAt(0)}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-body-medium font-semibold">{req.employeeName}</p>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${leaveTypeBadge(req.leaveType)}`}>
                          {leaveTypeLabel(req.leaveType)}
                        </span>
                      </div>
                      <p className="text-muted mt-0.5">{req.employeeDept}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <div className="flex items-center gap-1.5">
                          <svg className="h-3.5 w-3.5 text-muted" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <span className="text-body-medium text-xs">
                            {req.startDate === req.endDate
                              ? `${formatLeaveDate(req.startDate)}${req.halfDay ? ` · ${halfDayText(req)}` : ""}`
                              : `${formatLeaveDate(req.startDate)} — ${formatLeaveDate(req.endDate)}`}
                          </span>
                        </div>
                        <span className="badge-gray">
                          {formatDays(req.days)}
                        </span>
                        <span className="text-muted">
                          {daysAgo === 0 ? "Today" : daysAgo === 1 ? "Yesterday" : `${daysAgo}d ago`}
                        </span>
                      </div>
                      {req.reason && (
                        <p className="text-muted mt-2 italic">&quot;{req.reason}&quot;</p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 sm:w-64 sm:shrink-0">
                    <input
                      aria-label={`Note for ${req.employeeName}`}
                      value={notes[req.id] ?? ""}
                      onChange={(e) => setNotes((n) => ({ ...n, [req.id]: e.target.value }))}
                      maxLength={500}
                      placeholder="Note to employee (optional)"
                      className="h-9 w-full rounded-lg border border-gray-3 bg-transparent px-3 text-xs outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white"
                    />
                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      onClick={() => decide(req.id, "rejected")}
                      disabled={processing === req.id}
                      className="btn-danger"
                    >
                      Reject
                    </button>
                    <button
                      onClick={() => decide(req.id, "approved")}
                      disabled={processing === req.id}
                      className="btn rounded-lg bg-emerald-500 text-white hover:bg-emerald-600"
                    >
                      {processing === req.id ? "..." : "Approve"}
                    </button>
                  </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <Toast message={toast} />
    </div>
  );
}
