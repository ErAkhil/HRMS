"use client";

import { useState } from "react";
import { runAction } from "@/lib/run-action";
import { saveHoliday, type Holiday } from "@/lib/actions/leave-settings";

const FIELD =
  "h-9 rounded-lg border border-gray-3 bg-transparent px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white";

type Props = { initial?: Holiday; defaultDate: string; onDone: (message: string) => void; onCancel?: () => void };

export function HolidayForm({ initial, defaultDate, onDone, onCancel }: Readonly<Props>) {
  const [date, setDate] = useState(initial?.date ?? defaultDate);
  const [name, setName] = useState(initial?.name ?? "");
  const [optional, setOptional] = useState(initial?.optional ?? false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => saveHoliday({ date, name, optional }, initial?.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    if (!initial) setName("");
    const saved = initial ? "Holiday updated" : "Holiday added";
    onDone(result.note ? `${saved}. ${result.note}` : saved);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-end gap-3" noValidate>
      <label className="grid gap-1 text-xs font-medium text-dark dark:text-white">
        Date
        <input type="date" required value={date} onChange={(e) => setDate(e.target.value)} className={FIELD} />
      </label>
      <label className="grid min-w-[200px] flex-1 gap-1 text-xs font-medium text-dark dark:text-white">
        Name
        <input required minLength={2} maxLength={100} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Diwali" className={FIELD} />
      </label>
      <label className="flex h-9 items-center gap-2 text-sm text-dark dark:text-white" title="Optional holidays are working days that employees may take as a Restricted Holiday">
        <input type="checkbox" checked={optional} onChange={(e) => setOptional(e.target.checked)} className="h-4 w-4 accent-primary-600" />
        Optional (restricted)
      </label>
      <button type="submit" disabled={saving || name.trim().length < 2 || !date} className="btn-primary disabled:opacity-50">
        {saving ? "Saving…" : initial ? "Save" : "Add holiday"}
      </button>
      {onCancel && <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>}
      {error && <p role="alert" className="w-full text-sm text-rose-600">{error}</p>}
    </form>
  );
}
