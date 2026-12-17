"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { approveLeave, rejectLeave } from "@/lib/actions/leave";
import Link from "next/link";
import { leaveTypeLabel } from "@/lib/leave-format";
import { ApprovalCard, type ApprovalRequest } from "./approval-card";


export function ApprovalsClient({ requests }: Readonly<{ requests: ApprovalRequest[] }>) {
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
    setToast(result.message ?? (outcome === "approved" ? "Leave approved successfully!" : "Leave rejected."));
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

      <Toast message={toast} />
    </div>
  );
}
