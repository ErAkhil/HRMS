"use client";

import { useState } from "react";
import { runAction } from "@/lib/run-action";
import { updateLeavePolicy, type LeavePolicy } from "@/lib/actions/leave-settings";

const NUM = "h-8 w-20 rounded-lg border border-gray-3 bg-transparent px-2 text-sm outline-none focus:border-primary-600 disabled:opacity-50 dark:border-dark-3 dark:text-white";
const CHECK = "h-4 w-4 accent-primary-600 disabled:opacity-50";

type Props = { policy: LeavePolicy; advanced: boolean; onSaved: (message: string) => void };

export function PolicyRow({ policy, advanced, onSaved }: Readonly<Props>) {
  const [draft, setDraft] = useState(policy);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remote = policy.leaveType === "WORK_FROM_HOME";
  const dirty = JSON.stringify(draft) !== JSON.stringify(policy);
  const set = <K extends keyof LeavePolicy>(key: K, value: LeavePolicy[K]) => setDraft((d) => ({ ...d, [key]: value }));

  async function save() {
    setSaving(true);
    setError(null);
    const { leaveType, label: _label, ...fields } = draft;
    const outcome = await runAction(() => updateLeavePolicy(leaveType, advanced ? fields : { ...fields, accrual: policy.accrual, prorate: policy.prorate, carryForwardMax: policy.carryForwardMax }));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (result.ok) onSaved(`${policy.label} saved`);
    else setError(result.error);
  }

  return (
    <tr className="border-b border-gray-3 align-top last:border-0 dark:border-dark-3">
      <td className="py-3 pr-3">
        <p className="text-sm font-medium text-dark dark:text-white">{policy.label}</p>
        {error && <p role="alert" className="mt-1 max-w-[220px] text-xs text-rose-600">{error}</p>}
      </td>
      <td className="py-3 pr-3"><input type="checkbox" aria-label={`${policy.label} active`} checked={draft.active} onChange={(e) => set("active", e.target.checked)} className={CHECK} /></td>
      <td className="py-3 pr-3">
        <div className="flex items-center gap-2">
          <input type="number" aria-label={`${policy.label} allowance`} min={0} max={366} step={0.5} value={draft.allowance} disabled={draft.unlimited}
            onChange={(e) => set("allowance", Number(e.target.value))} className={NUM} />
          <label className="flex items-center gap-1 text-xs text-dark-5 dark:text-dark-6">
            <input type="checkbox" checked={draft.unlimited} disabled={remote} onChange={(e) => set("unlimited", e.target.checked)} className={CHECK} />
            Unlimited
          </label>
        </div>
      </td>
      <td className="py-3 pr-3"><input type="checkbox" aria-label={`${policy.label} paid`} checked={draft.paid} onChange={(e) => set("paid", e.target.checked)} className={CHECK} /></td>
      <td className="py-3 pr-3"><input type="checkbox" aria-label={`${policy.label} requires approval`} checked={draft.requiresApproval} onChange={(e) => set("requiresApproval", e.target.checked)} className={CHECK} /></td>
      <td className="py-3 pr-3">
        <select aria-label={`${policy.label} accrual`} value={draft.accrual} disabled={!advanced || draft.unlimited}
          onChange={(e) => set("accrual", e.target.value as LeavePolicy["accrual"])} className={`${NUM} w-28`}>
          <option value="YEARLY">Yearly</option>
          <option value="MONTHLY">Monthly</option>
        </select>
      </td>
      <td className="py-3 pr-3">
        <input type="checkbox" aria-label={`${policy.label} prorate`} checked={draft.prorate} disabled={!advanced || draft.unlimited || draft.accrual === "MONTHLY"}
          onChange={(e) => set("prorate", e.target.checked)} className={CHECK} />
      </td>
      <td className="py-3 pr-3">
        <input type="number" aria-label={`${policy.label} carry forward`} min={0} max={366} step={0.5} value={draft.carryForwardMax} disabled={!advanced || draft.unlimited}
          onChange={(e) => set("carryForwardMax", Number(e.target.value))} className={NUM} />
      </td>
      <td className="py-3 text-right">
        <button type="button" onClick={save} disabled={!dirty || saving} className="btn-primary disabled:opacity-40">{saving ? "…" : "Save"}</button>
      </td>
    </tr>
  );
}
