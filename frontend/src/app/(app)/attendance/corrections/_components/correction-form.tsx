"use client";

import { useState } from "react";
import { runAction } from "@/lib/run-action";
import { requestCorrection } from "@/lib/actions/attendance-corrections";

const FIELD =
  "h-9 rounded-lg border border-gray-3 bg-transparent px-3 text-sm outline-none focus:border-primary-600 focus:ring-primary-500 dark:border-dark-3 dark:text-white";
const LABEL = "grid gap-1 text-xs font-medium text-dark dark:text-white";

export function CorrectionForm({ onDone }: Readonly<{ onDone: (message: string) => void }>) {
  const [date, setDate] = useState("");
  const [checkIn, setCheckIn] = useState("09:00");
  const [checkOut, setCheckOut] = useState("18:00");
  const [breakMinutes, setBreak] = useState(60);
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => requestCorrection({ date, checkIn, checkOut, breakMinutes, reason }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDate("");
    setReason("");
    onDone("Correction requested");
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3" noValidate aria-label="Request a correction">
      <label className={LABEL}>
        Day
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Clock in
        <input type="time" required value={checkIn} onChange={(e) => setCheckIn(e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Clock out
        <input type="time" required value={checkOut} onChange={(e) => setCheckOut(e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Break (min)
        <input type="number" min={0} max={600} value={breakMinutes} onChange={(e) => setBreak(Number(e.target.value))} className={`${FIELD} w-24`} />
      </label>
      <label className={`${LABEL} min-w-[220px] flex-1`}>
        Reason
        <input required minLength={5} maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Forgot to clock out" className={FIELD} />
      </label>
      <button type="submit" disabled={saving || !date || reason.trim().length < 5} className="btn-primary disabled:opacity-50">
        {saving ? "Sending…" : "Request"}
      </button>
      <p className="w-full text-xs text-dark-5 dark:text-dark-6">For an overnight shift, choose the day it started. Times after midnight count as the next morning.</p>
      {error && <p role="alert" className="w-full text-sm text-rose-600">{error}</p>}
    </form>
  );
}
