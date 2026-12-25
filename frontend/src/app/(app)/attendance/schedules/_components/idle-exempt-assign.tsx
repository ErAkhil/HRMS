"use client";

import { useState } from "react";
import { setIdleExempt, type IdleEmployee } from "@/lib/actions/idle";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "./field";

type Props = { employees: IdleEmployee[]; onDone: (message: string) => void };

export function IdleExemptAssign({ employees, onDone }: Readonly<Props>) {
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shown = employees.filter((e) => `${e.firstName} ${e.lastName} ${e.department?.name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  async function apply(exempt: boolean) {
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => setIdleExempt([...picked], exempt));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPicked(new Set());
    onDone(`${result.data.updated} employee${result.data.updated === 1 ? "" : "s"} ${exempt ? "exempted from" : "back on"} idle tracking`);
  }

  return (
    <div className="mt-6">
      <h3 className="text-sm font-semibold text-dark dark:text-white">Who is exempt</h3>
      <p className="text-muted mb-3 mt-0.5">Exempt people are never asked and have no idle time recorded.</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className={`${LABEL} min-w-[200px] flex-1`}>
          Find
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or department" className={FIELD} />
        </label>
        <button type="button" onClick={() => void apply(true)} disabled={saving || picked.size === 0} className="btn-secondary disabled:opacity-50">Exempt ({picked.size})</button>
        <button type="button" onClick={() => void apply(false)} disabled={saving || picked.size === 0} className="btn-primary disabled:opacity-50">Track ({picked.size})</button>
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-rose-600">{error}</p>}
      <div className="max-h-80 overflow-y-auto rounded-lg border border-gray-3 dark:border-dark-3">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-1 dark:bg-dark-2">
            <tr className="text-left text-xs uppercase tracking-wide text-dark-5 dark:text-dark-6">
              <th className="w-10 px-3 py-2"><span className="sr-only">Select</span></th>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Department</th>
              <th className="px-3 py-2">Idle tracking</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id} className="border-t border-gray-2 dark:border-dark-3">
                <td className="px-3 py-2">
                  <input type="checkbox" aria-label={`Select ${e.firstName} ${e.lastName}`} checked={picked.has(e.id)} onChange={() => toggle(e.id)} className="h-4 w-4 accent-primary-600" />
                </td>
                <td className="px-3 py-2 text-dark dark:text-white">{e.firstName} {e.lastName}<span className="block text-xs text-dark-5 dark:text-dark-6">{e.title}</span></td>
                <td className="px-3 py-2 text-dark-5 dark:text-dark-6">{e.department?.name ?? "—"}</td>
                <td className="px-3 py-2">{e.idleExempt ? <span className="badge badge-gray">Exempt</span> : <span className="badge badge-success">Tracked</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
