"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { applyLeave, previewLeave, type LeavePreview } from "@/lib/actions/leave";
import type { Holiday, LeavePolicy } from "@/lib/actions/leave-settings";
import { runAction } from "@/lib/run-action";
import { formatDays, formatLeaveDate, type LeaveTypeKey } from "@/lib/leave-format";

interface ApplyLeaveModalProps {
  /** `message` is something the person should still read once the form is gone. */
  onClose: (message?: string) => void;
  policies: LeavePolicy[];
  holidays: Holiday[];
  today: string;
}

const FIELD =
  "h-9 w-full rounded-lg border border-gray-3 bg-gray-2 px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white";
const LABEL = "mb-1.5 block text-xs font-medium text-dark dark:text-white";

export function ApplyLeaveModal({ onClose, policies, holidays, today }: Readonly<ApplyLeaveModalProps>) {
  const router = useRouter();
  const types = policies.filter((p) => p.active);
  const [leaveType, setLeaveType] = useState<LeaveTypeKey>(types[0]?.leaveType ?? "ANNUAL");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [halfDay, setHalfDay] = useState(false);
  const [halfDayPeriod, setHalfDayPeriod] = useState<"FIRST" | "SECOND">("FIRST");
  const [reason, setReason] = useState("");
  const [preview, setPreview] = useState<LeavePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isRemote = leaveType === "WORK_FROM_HOME";
  const isRh = leaveType === "RESTRICTED_HOLIDAY";
  const canHalf = !isRemote && !isRh;
  const singleDay = halfDay || isRh;
  const effectiveEnd = singleDay ? startDate : endDate;
  const optionalHolidays = holidays.filter((h) => h.optional && h.date >= today);

  useEffect(() => {
    if (!startDate || !effectiveEnd) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const outcome = await runAction(() => previewLeave({
        leaveType, startDate, endDate: effectiveEnd,
        ...(halfDay && canHalf ? { halfDay: true, halfDayPeriod } : {}),
      }), "Couldn't check these dates. Check your connection.");
      if (!stale) setPreview(outcome.ok ? outcome.data : { ok: false, error: outcome.message });
    }, 350);
    return () => { stale = true; clearTimeout(timer); };
  }, [leaveType, startDate, effectiveEnd, halfDay, halfDayPeriod, canHalf]);

  const shownPreview = startDate && effectiveEnd ? preview : null;

  function changeType(next: LeaveTypeKey) {
    setLeaveType(next);
    setPreview(null);
    if (next === "WORK_FROM_HOME" || next === "RESTRICTED_HOLIDAY") setHalfDay(false);
    if (next === "RESTRICTED_HOLIDAY") { setStartDate(""); setEndDate(""); }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const outcome = await runAction(() => applyLeave({
      leaveType, startDate, endDate: effectiveEnd, reason,
      ...(halfDay && canHalf ? { halfDay: true, halfDayPeriod } : {}),
    }), "Couldn't send the request. Check your connection and try again.");
    setSubmitting(false);
    if (!outcome.ok) {
      setError(outcome.message);
      return;
    }
    router.refresh();
    onClose(outcome.data.message);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm p-4">
      <div role="dialog" aria-label="Apply for leave" className="w-full max-w-md rounded-xl bg-white p-6 shadow-modal dark:bg-dark-2 dark:border dark:border-dark-3">
        <div className="flex items-center justify-between mb-5">
          <h2 className="text-sm font-semibold text-dark dark:text-white">Apply for Leave</h2>
          <button type="button" onClick={() => onClose()} aria-label="Close" className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-gray-2 dark:hover:bg-dark-3 text-dark-5 dark:text-dark-6">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {error && <div role="alert" className="mb-4 rounded-lg bg-rose-light px-4 py-2.5 text-sm text-rose-dark dark:bg-rose-dark/20 dark:text-rose">{error}</div>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block">
            <span className={LABEL}>Leave Type</span>
            <select value={leaveType} onChange={(e) => changeType(e.target.value as LeaveTypeKey)} className={FIELD}>
              {types.map((p) => <option key={p.leaveType} value={p.leaveType}>{p.label}</option>)}
            </select>
          </label>

          {isRh ? (
            <label className="block">
              <span className={LABEL}>Optional holiday</span>
              <select required value={startDate} onChange={(e) => setStartDate(e.target.value)} className={FIELD}>
                <option value="">Choose a holiday…</option>
                {optionalHolidays.map((h) => <option key={h.id} value={h.date}>{formatLeaveDate(h.date, "long")} — {h.name}</option>)}
              </select>
              {optionalHolidays.length === 0 && <span className="mt-1 block text-xs text-dark-5">No upcoming optional holidays in the calendar.</span>}
            </label>
          ) : (
            <div className={`grid gap-3 ${singleDay ? "grid-cols-1" : "grid-cols-2"}`}>
              <label className="block">
                <span className={LABEL}>{singleDay ? "Date" : "From Date"}</span>
                <input type="date" required value={startDate} min={isRemote ? today : undefined} onChange={(e) => setStartDate(e.target.value)} className={FIELD} />
              </label>
              {!singleDay && (
                <label className="block">
                  <span className={LABEL}>To Date</span>
                  <input type="date" required value={endDate} min={startDate || undefined} onChange={(e) => setEndDate(e.target.value)} className={FIELD} />
                </label>
              )}
            </div>
          )}

          {canHalf && (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
                <input type="checkbox" checked={halfDay} onChange={(e) => setHalfDay(e.target.checked)} className="h-4 w-4 accent-primary-600" />
                Half day
              </label>
              {halfDay && (
                <select aria-label="Which half" value={halfDayPeriod} onChange={(e) => setHalfDayPeriod(e.target.value as "FIRST" | "SECOND")} className={`${FIELD} w-auto`}>
                  <option value="FIRST">First half</option>
                  <option value="SECOND">Second half</option>
                </select>
              )}
            </div>
          )}

          {shownPreview && (
            <p role="status" className={`rounded-lg px-3 py-2 text-xs ${shownPreview.ok ? "bg-sky-50 text-sky-dark dark:bg-sky-dark/10 dark:text-sky" : "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber"}`}>
              {shownPreview.ok
                ? `${formatDays(shownPreview.days)}${shownPreview.remainingAfter === null ? "" : ` · ${formatDays(shownPreview.remainingAfter)} left after this`}${shownPreview.requiresApproval ? "" : " · approved automatically"}`
                : shownPreview.error}
            </p>
          )}

          {shownPreview?.ok && shownPreview.noApprover && (
            <p role="alert" className="rounded-lg bg-amber-light px-3 py-2 text-xs text-amber-dark dark:bg-amber-dark/20 dark:text-amber">
              Nobody else in your company can approve this request. It will stay pending until another HR admin or a manager who can approve it is added.
            </p>
          )}

          <label className="block">
            <span className={LABEL}>Reason</span>
            <textarea rows={3} required minLength={5} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder={isRemote ? "What you'll be working on from home…" : "Briefly describe the reason for leave..."}
              className="w-full rounded-lg border border-gray-3 bg-gray-2 px-3 py-2 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:bg-dark-3 dark:text-white dark:placeholder-dark-6 resize-none" />
          </label>

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={() => onClose()} disabled={submitting} className="flex-1 rounded-lg border border-gray-3 px-4 py-2 text-sm font-medium text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6 disabled:opacity-50">
              Cancel
            </button>
            <button type="submit" disabled={submitting || (shownPreview !== null && !shownPreview.ok)} className="flex-1 rounded-lg bg-primary-600 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-700 disabled:opacity-60">
              {submitting ? "Submitting..." : "Submit Request"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
