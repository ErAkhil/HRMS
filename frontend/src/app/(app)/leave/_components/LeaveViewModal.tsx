"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { SerializedLeaveRequest } from "@/lib/actions/leave";
import { cancelLeave } from "@/lib/actions/leave";
import { formatDays, formatLeaveDate, halfDayText, leaveTypeLabel } from "@/lib/leave-format";
import { runAction } from "@/lib/run-action";
import { ApprovalTrail } from "./ApprovalTrail";

interface Props {
  request: SerializedLeaveRequest;
  today: string;
  onClose: () => void;
}

const STATUS_COLORS: Record<string, string> = {
  APPROVED: "bg-emerald-light text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
  PENDING: "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
  REJECTED: "bg-rose-light text-rose-dark dark:bg-rose-dark/20 dark:text-rose",
  CANCELLED: "bg-gray-2 text-dark-5 dark:bg-dark-3 dark:text-dark-6",
};

/** Owners may withdraw a pending request any time, and approved leave only before it starts. */
export function canCancel(request: SerializedLeaveRequest, today: string) {
  return request.status === "PENDING" || (request.status === "APPROVED" && request.startDate > today);
}

function Row({ label, children }: Readonly<{ label: string; children: React.ReactNode }>) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-dark-5 dark:text-dark-6">{label}</span>
      <span className="text-right text-sm text-dark dark:text-white">{children}</span>
    </div>
  );
}

export function LeaveViewModal({ request, today, onClose }: Readonly<Props>) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const half = halfDayText(request);
  const sameDay = request.startDate === request.endDate;

  function handleCancel() {
    startTransition(async () => {
      const outcome = await runAction(() => cancelLeave(request.id));
      const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
      if (!result.ok) {
        setError(result.error);
        return;
      }
      router.refresh();
      onClose();
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4">
      <div role="dialog" aria-label="Leave request details" className="w-full max-w-md rounded-2xl bg-white shadow-xl dark:bg-dark-2">
        <div className="flex items-center justify-between border-b border-gray-3 px-6 py-4 dark:border-dark-3">
          <h2 className="text-base font-semibold text-dark dark:text-white">Leave Request Details</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-gray-1 dark:hover:bg-dark-3">
            <svg aria-hidden="true" className="h-4 w-4 text-dark-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <Row label="Leave Type">{leaveTypeLabel(request.leaveType)}</Row>
          <Row label="Status">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_COLORS[request.status] ?? ""}`}>
              {request.status.charAt(0) + request.status.slice(1).toLowerCase()}
            </span>
          </Row>
          {sameDay ? (
            <Row label="Date">{formatLeaveDate(request.startDate, "long")}{half && ` · ${half}`}</Row>
          ) : (
            <>
              <Row label="From">{formatLeaveDate(request.startDate, "long")}</Row>
              <Row label="To">{formatLeaveDate(request.endDate, "long")}</Row>
            </>
          )}
          <Row label="Duration"><span className="font-semibold">{formatDays(request.days)}</span></Row>
          <Row label="Applied On">{formatLeaveDate(request.createdAt, "long")}</Row>
          {request.approvedAt && request.status !== "PENDING" && (
            <Row label={request.status === "REJECTED" ? "Rejected On" : "Approved On"}>{formatLeaveDate(request.approvedAt, "long")}</Row>
          )}
          <div className="rounded-lg bg-gray-1 p-3 dark:bg-dark-3">
            <p className="mb-1 text-xs font-medium text-dark-5 dark:text-dark-6">Reason</p>
            <p className="text-sm text-dark dark:text-white">{request.reason}</p>
          </div>
          {request.decisionNote && (
            <div className="rounded-lg bg-gray-1 p-3 dark:bg-dark-3">
              <p className="mb-1 text-xs font-medium text-dark-5 dark:text-dark-6">Approver&apos;s note</p>
              <p className="text-sm text-dark dark:text-white">{request.decisionNote}</p>
            </div>
          )}
          {request.approval && request.approval.trail.length > 0 && <ApprovalTrail trail={request.approval.trail} />}
          {error && <p role="alert" className="rounded-lg bg-rose-light px-3 py-2 text-sm text-rose-dark dark:bg-rose-dark/20 dark:text-rose">{error}</p>}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-3 px-6 py-4 dark:border-dark-3">
          {canCancel(request, today) && (
            <button type="button" onClick={handleCancel} disabled={isPending}
              className="rounded-lg border border-rose-300 px-4 py-2 text-sm font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-60 dark:border-rose-800 dark:hover:bg-rose-900/20">
              {isPending ? "Cancelling…" : request.status === "APPROVED" ? "Cancel Leave" : "Cancel Request"}
            </button>
          )}
          <button type="button" onClick={onClose}
            className="rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark hover:bg-gray-1 dark:border-dark-3 dark:text-white dark:hover:bg-dark-3">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
