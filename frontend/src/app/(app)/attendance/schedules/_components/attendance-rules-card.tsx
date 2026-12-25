"use client";

import { useState } from "react";
import Link from "next/link";
import { updateAttendanceSettings, type AttendanceSettings } from "@/lib/actions/attendance-setup";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "./field";

type Props = { settings: AttendanceSettings; onDone: (message: string) => void };

export function AttendanceRulesCard({ settings, onDone }: Readonly<Props>) {
  const [form, setForm] = useState(settings);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => updateAttendanceSettings({
      requireLocation: form.requireLocation,
      minHours: form.minHours,
      ...(settings.advanced && {
        compOffFullDayMinutes: form.compOffFullDayMinutes,
        compOffHalfDayMinutes: form.compOffHalfDayMinutes,
        compOffValidDays: form.compOffValidDays,
      }),
    }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (result.ok) onDone("Attendance rules saved");
    else setError(result.error);
  }

  const n = (key: "minHours" | "compOffFullDayMinutes" | "compOffHalfDayMinutes" | "compOffValidDays") =>
    (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: Number(e.target.value) }));

  return (
    <section className="card-p" aria-labelledby="rules-title">
      <h2 id="rules-title" className="section-title">Attendance rules</h2>
      <p className="text-muted mb-4 mt-0.5">Times are in {settings.timezone}. Forgotten clock-outs close at 11:59 PM; absences are recorded after each working day ends.</p>
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex flex-wrap items-end gap-4">
          <label className="flex h-9 items-center gap-2 text-sm text-dark dark:text-white">
            <input type="checkbox" checked={form.requireLocation} onChange={(e) => setForm((f) => ({ ...f, requireLocation: e.target.checked }))} className="h-4 w-4 accent-primary-600" />
            Require location to clock in/out
          </label>
          <label className={LABEL}>
            Half day below (hours)
            <input type="number" step={0.5} min={0} max={12} value={form.minHours} onChange={n("minHours")} className={`${FIELD} w-28`} />
          </label>
        </div>
        {settings.advanced ? (
          <fieldset className="flex flex-wrap items-end gap-4">
            <legend className="mb-2 text-sm font-semibold text-dark dark:text-white">Comp-off for work on days off and holidays</legend>
            <label className={LABEL}>
              Full day from (min)
              <input type="number" min={60} max={1440} value={form.compOffFullDayMinutes} onChange={n("compOffFullDayMinutes")} className={`${FIELD} w-28`} />
            </label>
            <label className={LABEL}>
              Half day from (min, 0 = off)
              <input type="number" min={0} max={1440} value={form.compOffHalfDayMinutes} onChange={n("compOffHalfDayMinutes")} className={`${FIELD} w-28`} />
            </label>
            <label className={LABEL}>
              Expires after (days, 0 = never)
              <input type="number" min={0} max={730} value={form.compOffValidDays} onChange={n("compOffValidDays")} className={`${FIELD} w-28`} />
            </label>
          </fieldset>
        ) : (
          <p className="text-muted">
            Comp-off, attendance corrections, On Duty and late/early/long-break flags are on the PRO plan. <Link href="/upgrade" className="text-primary-600 hover:underline">Upgrade</Link>
          </p>
        )}
        <div className="flex items-center gap-3">
          <button type="submit" disabled={saving} className="btn-primary disabled:opacity-50">{saving ? "Saving…" : "Save rules"}</button>
          {error && <p role="alert" className="text-sm text-rose-600">{error}</p>}
        </div>
      </form>
    </section>
  );
}
