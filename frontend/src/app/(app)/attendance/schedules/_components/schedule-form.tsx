"use client";

import { useState } from "react";
import { saveWorkSchedule, type ScheduleInput, type WorkSchedule } from "@/lib/actions/attendance-setup";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "./field";

type Props = { initial?: WorkSchedule; onDone: (message: string) => void; onCancel?: () => void };

const BLANK: ScheduleInput = { name: "", startTime: "09:00", endTime: "18:00", breakMinutes: 60, lateGraceMinutes: 15, earlyGraceMinutes: 15 };

export function ScheduleForm({ initial, onDone, onCancel }: Readonly<Props>) {
  const [form, setForm] = useState<ScheduleInput>(initial ? { ...initial } : BLANK);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ScheduleInput>(key: K, value: ScheduleInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const num = (key: "breakMinutes" | "lateGraceMinutes" | "earlyGraceMinutes") => (e: React.ChangeEvent<HTMLInputElement>) => set(key, Number(e.target.value));

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => saveWorkSchedule(form, initial?.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!initial) setForm(BLANK);
    onDone(initial ? "Schedule updated" : "Schedule added");
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3" noValidate aria-label={initial ? `Edit ${initial.name}` : "New schedule"}>
      <label className={`${LABEL} min-w-[180px] flex-1`}>
        Name
        <input required maxLength={60} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Morning shift" className={FIELD} />
      </label>
      <label className={LABEL}>
        Starts
        <input type="time" required value={form.startTime} onChange={(e) => set("startTime", e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        {form.endTime < form.startTime ? "Ends (next day)" : "Ends"}
        <input type="time" required value={form.endTime} onChange={(e) => set("endTime", e.target.value)} className={FIELD} />
      </label>
      <label className={LABEL}>
        Break (min)
        <input type="number" min={0} max={600} value={form.breakMinutes} onChange={num("breakMinutes")} className={`${FIELD} w-24`} />
      </label>
      <label className={LABEL}>
        Late after (min)
        <input type="number" min={0} max={240} value={form.lateGraceMinutes} onChange={num("lateGraceMinutes")} className={`${FIELD} w-24`} />
      </label>
      <label className={LABEL}>
        Early before (min)
        <input type="number" min={0} max={240} value={form.earlyGraceMinutes} onChange={num("earlyGraceMinutes")} className={`${FIELD} w-24`} />
      </label>
      {!initial?.isDefault && (
        <label className="flex h-9 items-center gap-2 text-sm text-dark dark:text-white">
          <input type="checkbox" checked={form.isDefault ?? false} onChange={(e) => set("isDefault", e.target.checked)} className="h-4 w-4 accent-primary-600" />
          Default
        </label>
      )}
      <button type="submit" disabled={saving || !form.name.trim()} className="btn-primary disabled:opacity-50">
        {saving ? "Saving…" : initial ? "Save" : "Add schedule"}
      </button>
      {onCancel && <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>}
      {error && <p role="alert" className="w-full text-sm text-rose-600">{error}</p>}
    </form>
  );
}
