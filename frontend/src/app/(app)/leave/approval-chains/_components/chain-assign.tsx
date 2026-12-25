"use client";

import { useMemo, useState } from "react";
import { assignApprovalChain, type ApprovalChain, type ChainEmployee } from "@/lib/actions/approval-routing";
import { runAction } from "@/lib/run-action";
import { FIELD, LABEL } from "@/app/(app)/attendance/schedules/_components/field";

type Props = { chains: ApprovalChain[]; employees: ChainEmployee[]; onDone: (message: string) => void };

export function ChainAssign({ chains, employees, onDone }: Readonly<Props>) {
  const [target, setTarget] = useState<string>(chains[0]?.id ?? "");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const nameOf = useMemo(() => new Map(chains.map((c) => [c.id, c.name])), [chains]);
  const defaultName = chains.find((c) => c.isDefault)?.name ?? "Manager or HR";

  const shown = employees.filter((e) => `${e.firstName} ${e.lastName} ${e.department?.name ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id: string) => setPicked((p) => {
    const next = new Set(p);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  });

  async function handleAssign() {
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => assignApprovalChain(target === "" ? null : target, [...picked]));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setPicked(new Set());
    onDone(`Chain assigned to ${picked.size} employee${picked.size === 1 ? "" : "s"}`);
  }

  return (
    <section className="card-p" aria-labelledby="chain-assign-title">
      <h2 id="chain-assign-title" className="section-title">Who follows which chain</h2>
      <p className="text-muted mb-4 mt-0.5">Anyone without a chain follows the default.</p>
      <div className="mb-3 flex flex-wrap items-end gap-3">
        <label className={`${LABEL} min-w-[200px] flex-1`}>
          Find
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or department" className={FIELD} />
        </label>
        <label className={LABEL}>
          Move selected to
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={FIELD}>
            {chains.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            <option value="">Default (follow org default)</option>
          </select>
        </label>
        <button type="button" onClick={handleAssign} disabled={saving || picked.size === 0} className="btn-primary disabled:opacity-50">
          {saving ? "Saving…" : `Assign (${picked.size})`}
        </button>
      </div>
      {error && <p role="alert" className="mb-2 text-sm text-rose-600">{error}</p>}
      <div className="max-h-96 overflow-y-auto rounded-lg border border-gray-3 dark:border-dark-3">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-gray-1 dark:bg-dark-2">
            <tr className="text-left text-xs uppercase tracking-wide text-dark-5 dark:text-dark-6">
              <th className="w-10 px-3 py-2"><span className="sr-only">Select</span></th>
              <th className="px-3 py-2">Employee</th>
              <th className="px-3 py-2">Department</th>
              <th className="px-3 py-2">Chain</th>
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
                <td className="px-3 py-2">{e.approvalChainId ? nameOf.get(e.approvalChainId) : <span className="text-dark-5 dark:text-dark-6">{defaultName} (default)</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
