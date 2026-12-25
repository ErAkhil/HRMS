"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { cancelCorrection, decideCorrection, type Correction } from "@/lib/actions/attendance-corrections";
import type { CompOffCredit } from "@/lib/actions/attendance-setup";
import { formatLeaveDate } from "@/lib/leave-format";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { runAction } from "@/lib/run-action";
import { CorrectionForm } from "./correction-form";

type Props = { mine: Correction[]; team: Correction[]; compOffs: CompOffCredit[]; approver: boolean };

const STATUS_BADGE: Record<Correction["status"], string> = {
  PENDING: "badge badge-warning",
  APPROVED: "badge badge-success",
  REJECTED: "badge badge-error",
  CANCELLED: "badge",
};

const times = (c: Correction) => `${c.checkIn}–${c.checkOut}${c.breakMinutes ? ` · ${c.breakMinutes} min break` : ""}`;

export function CorrectionsClient({ mine, team, compOffs, approver }: Readonly<Props>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const pending = team.filter((c) => c.status === "PENDING");

  async function act(id: string, action: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) {
    setBusy(id);
    const outcome = await runAction(() => action());
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setBusy(null);
    setToast(result.ok ? success : result.error);
    if (result.ok) router.refresh();
  }

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/attendance" className="hover:text-primary-600">Attendance</Link>
            <span>/</span>
            <span>Corrections</span>
          </div>
          <h1 className="page-title">Attendance Corrections</h1>
          <p className="text-muted mt-0.5">Fix a missed or wrong clock-in for the last 31 days. Your manager approves it.</p>
        </div>
      </div>

      <section className="card-p">
        <h2 className="section-title mb-3">Request a correction</h2>
        <CorrectionForm onDone={(m) => { setToast(m); router.refresh(); }} />
      </section>

      {approver && (
        <section className="card-p" aria-labelledby="team-title">
          <h2 id="team-title" className="section-title mb-3">Waiting for your decision ({pending.length})</h2>
          {pending.length === 0 ? <p className="text-muted">Nothing to review.</p> : (
            <ul className="divide-y divide-gray-3 dark:divide-dark-3">
              {pending.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-[220px] flex-1">
                    <p className="text-sm font-semibold text-dark dark:text-white">{c.employee.firstName} {c.employee.lastName} · {formatLeaveDate(c.date)}</p>
                    <p className="text-xs text-dark-5 dark:text-dark-6">{times(c)} — {c.reason}</p>
                  </div>
                  <input
                    aria-label={`Note for ${c.employee.firstName}`}
                    placeholder="Note (optional)"
                    maxLength={500}
                    value={notes[c.id] ?? ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [c.id]: e.target.value }))}
                    className="h-9 rounded-lg border border-gray-3 bg-transparent px-3 text-sm dark:border-dark-3 dark:text-white"
                  />
                  <button type="button" disabled={busy === c.id} onClick={() => act(c.id, () => decideCorrection(c.id, true, notes[c.id]), "Correction approved")} className="btn-primary disabled:opacity-50">Approve</button>
                  <button type="button" disabled={busy === c.id} onClick={() => act(c.id, () => decideCorrection(c.id, false, notes[c.id]), "Correction rejected")} className="btn-danger disabled:opacity-50">Reject</button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card-p" aria-labelledby="mine-title">
        <h2 id="mine-title" className="section-title mb-3">My requests</h2>
        {mine.length === 0 ? <p className="text-muted">No corrections requested yet.</p> : (
          <ul className="divide-y divide-gray-3 dark:divide-dark-3">
            {mine.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-[220px] flex-1">
                  <p className="text-sm font-semibold text-dark dark:text-white">{formatLeaveDate(c.date)} · {times(c)}</p>
                  <p className="text-xs text-dark-5 dark:text-dark-6">{c.reason}{c.decisionNote ? ` · Note: ${c.decisionNote}` : ""}</p>
                </div>
                <span className={STATUS_BADGE[c.status]}>{c.status.charAt(0) + c.status.slice(1).toLowerCase()}</span>
                {c.status === "PENDING" && (
                  <button type="button" disabled={busy === c.id} onClick={() => act(c.id, () => cancelCorrection(c.id), "Request cancelled")} className="btn-secondary">Cancel</button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card-p" aria-labelledby="comp-title">
        <h2 id="comp-title" className="section-title">My comp-off credits</h2>
        <p className="text-muted mb-3 mt-0.5">Earned by working on a day off or a holiday. Book them as Comp Off leave.</p>
        {compOffs.length === 0 ? <p className="text-muted">No comp-off earned yet.</p> : (
          <ul className="divide-y divide-gray-3 dark:divide-dark-3">
            {compOffs.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <span className="flex-1 text-dark dark:text-white">
                  {formatLeaveDate(c.date)} · {c.days} day{c.days === 1 ? "" : "s"} · worked {Math.floor(c.workedMinutes / 60)}h {c.workedMinutes % 60}m
                </span>
                <span className="text-dark-5 dark:text-dark-6">{c.expiresOn ? `expires ${formatLeaveDate(c.expiresOn)}` : "never expires"}</span>
                {c.revoked && <span className="badge badge-error">Revoked</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
      <Toast message={toast} />
    </div>
  );
}
