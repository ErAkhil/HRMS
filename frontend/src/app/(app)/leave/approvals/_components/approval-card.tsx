"use client";

import type { LeaveApprovalInfo } from "@/lib/actions/leave";
import { formatDays, formatLeaveDate, halfDayText, leaveTypeBadge, leaveTypeLabel } from "@/lib/leave-format";

export type ApprovalRequest = {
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
  approval: LeaveApprovalInfo | null;
};

type Props = {
  req: ApprovalRequest;
  note: string;
  busy: boolean;
  onNote: (value: string) => void;
  onDecide: (outcome: "approved" | "rejected") => void;
};

function ago(createdAt: string) {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(createdAt).setHours(0, 0, 0, 0)) / 86400000);
  if (days === 0) return "Today";
  return days === 1 ? "Yesterday" : `${days}d ago`;
}

export function ApprovalCard({ req, note, busy, onNote, onDecide }: Readonly<Props>) {
  const a = req.approval;
  // Rows from before approval routing carry no info: they were always decidable from this queue.
  const canDecide = a ? a.canDecide : true;

  return (
    <div className="card-p">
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
              {a?.coveringFor && <span className="badge-info">Covering for {a.coveringFor}</span>}
            </div>
            <p className="text-muted mt-0.5">{req.employeeDept}</p>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <span className="text-body-medium text-xs">
                {req.startDate === req.endDate
                  ? `${formatLeaveDate(req.startDate)}${req.halfDay ? ` · ${halfDayText(req)}` : ""}`
                  : `${formatLeaveDate(req.startDate)} — ${formatLeaveDate(req.endDate)}`}
              </span>
              <span className="badge-gray">{formatDays(req.days)}</span>
              <span className="text-muted">{ago(req.createdAt)}</span>
            </div>
            {a && a.totalLevels > 0 && (
              <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">
                {a.level ? `Level ${a.level} of ${a.totalLevels}` : `${a.totalLevels}-level chain`}
                {a.waitingOn && ` · waiting on ${a.waitingOn}`}
              </p>
            )}
            {req.reason && <p className="text-muted mt-2 italic">&quot;{req.reason}&quot;</p>}
          </div>
        </div>

        <div className="flex flex-col gap-2 sm:w-64 sm:shrink-0">
          {canDecide ? (
            <>
              <input
                aria-label={`Note for ${req.employeeName}`}
                value={note}
                onChange={(e) => onNote(e.target.value)}
                maxLength={500}
                placeholder="Note to employee (optional)"
                className="h-9 w-full rounded-lg border border-gray-3 bg-transparent px-3 text-xs outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white"
              />
              <div className="flex flex-wrap items-center justify-end gap-2">
                <button onClick={() => onDecide("rejected")} disabled={busy} className="btn-danger">Reject</button>
                <button onClick={() => onDecide("approved")} disabled={busy} className="btn rounded-lg bg-emerald-500 text-white hover:bg-emerald-600">
                  {busy ? "..." : "Approve"}
                </button>
              </div>
            </>
          ) : (
            <p className="rounded-lg bg-gray-1 px-3 py-2 text-right text-xs text-dark-5 dark:bg-dark-3 dark:text-dark-6">
              Waiting on {a?.waitingOn ?? "another approver"}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
