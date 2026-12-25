"use client";

import { useState } from "react";
import { createDelegation, type ApproverPerson } from "@/lib/actions/approval-routing";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "@/app/(app)/attendance/schedules/_components/field";

type Props = { people: ApproverPerson[]; me: string; isAdmin: boolean; onDone: (message: string) => void };

const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function DelegationForm({ people, me, isAdmin, onDone }: Readonly<Props>) {
  const [fromUserId, setFromUserId] = useState(me);
  const [toUserId, setToUserId] = useState("");
  const [startDate, setStartDate] = useState(todayKey());
  const [endDate, setEndDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const standIns = people.filter((p) => p.id !== fromUserId && p.id !== me);

  async function handleSave() {
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => createDelegation({
      ...(isAdmin && fromUserId !== me ? { fromUserId } : {}),
      toUserId,
      startDate,
      endDate,
      note: note || undefined,
    }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setToUserId("");
    setEndDate("");
    setNote("");
    onDone("Handover created");
  }

  return (
    <section className="card-p" aria-labelledby="handover-form-title">
      <h2 id="handover-form-title" className="section-title">Hand over approvals</h2>
      <p className="text-muted mb-4 mt-0.5">
        Between these dates the stand-in can decide leave requests and attendance corrections that would come to {isAdmin ? "that person" : "you"}.
        You keep your own access too.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        {isAdmin && (
          <label className={LABEL}>
            Whose approvals
            <select value={fromUserId} onChange={(e) => setFromUserId(e.target.value)} className={FIELD}>
              {people.map((p) => <option key={p.id} value={p.id}>{p.id === me ? `Me (${p.name})` : p.name}</option>)}
            </select>
          </label>
        )}
        <label className={LABEL}>
          Stand-in
          <select value={toUserId} onChange={(e) => setToUserId(e.target.value)} className={FIELD}>
            <option value="">Choose…</option>
            {standIns.map((p) => <option key={p.id} value={p.id}>{p.name}{p.title ? ` — ${p.title}` : ""}</option>)}
          </select>
        </label>
        <label className={LABEL}>
          From
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={FIELD} />
        </label>
        <label className={LABEL}>
          To
          <input type="date" value={endDate} min={startDate} onChange={(e) => setEndDate(e.target.value)} className={FIELD} />
        </label>
        <label className={`${LABEL} min-w-[200px] flex-1`}>
          Note (optional)
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="e.g. On vacation" className={FIELD} />
        </label>
        <button type="button" onClick={handleSave} disabled={saving || !toUserId || !endDate} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : "Create handover"}
        </button>
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
    </section>
  );
}
