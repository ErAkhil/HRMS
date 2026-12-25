"use client";

import { useState } from "react";
import {
  saveApprovalChain, type ApprovalChain, type ApproverPerson, type ApproverRole, type ChainStep,
} from "@/lib/actions/approval-routing";
import { FIELD, LABEL } from "@/app/(app)/attendance/schedules/_components/field";
import { runAction } from "@/lib/run-action";
import { ROLE_LABEL } from "./chain-labels";

type Props = { chain?: ApprovalChain; approvers: ApproverPerson[]; onDone: (message: string) => void; onCancel: () => void };

const MAX_LEVELS = 3;
const blankStep = (): ChainStep => ({ kind: "MANAGER", role: null, userId: null, autoApprove: false });

export function ChainForm({ chain, approvers, onDone, onCancel }: Readonly<Props>) {
  const [name, setName] = useState(chain?.name ?? "");
  const [isDefault, setIsDefault] = useState(chain?.isDefault ?? false);
  const [steps, setSteps] = useState<ChainStep[]>(chain?.steps ?? [blankStep()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<ChainStep>) => setSteps((all) => all.map((s, j) => (j === i ? { ...s, ...patch } : s)));

  function setKind(i: number, kind: ChainStep["kind"]) {
    update(i, { kind, role: kind === "ROLE" ? "HR_ADMIN" : null, userId: kind === "USER" ? approvers[0]?.id ?? null : null });
  }

  async function handleSave() {
    setSaving(true);
    setError(null);
    const outcome = await runAction(() => saveApprovalChain({ name, isDefault, steps: steps.map((s, i) => ({ ...s, autoApprove: i > 0 && s.autoApprove })) }, chain?.id));
    const result = outcome.ok ? outcome.data : { ok: false as const, error: outcome.message };
    setSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone(chain ? "Chain updated" : "Chain created");
  }

  return (
    <div className="rounded-lg border border-gray-3 p-4 dark:border-dark-3">
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <label className={`${LABEL} min-w-[220px] flex-1`}>
          Chain name
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="e.g. Manager then HR" className={FIELD} />
        </label>
        <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-4 w-4 accent-primary-600" />
          Default for everyone without a chain
        </label>
      </div>

      <ol className="space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex flex-wrap items-end gap-3 rounded-lg bg-gray-1 p-3 dark:bg-dark-3">
            <span className="w-16 pb-2 text-xs font-semibold uppercase text-dark-5 dark:text-dark-6">Level {i + 1}</span>
            <label className={LABEL}>
              Who approves
              <select aria-label={`Level ${i + 1} approver type`} value={s.kind} onChange={(e) => setKind(i, e.target.value as ChainStep["kind"])} className={FIELD}>
                <option value="MANAGER">Employee&apos;s manager</option>
                <option value="ROLE">Anyone with role</option>
                <option value="USER">Specific person</option>
              </select>
            </label>
            {s.kind === "ROLE" && (
              <label className={LABEL}>
                Role
                <select aria-label={`Level ${i + 1} role`} value={s.role ?? "HR_ADMIN"} onChange={(e) => update(i, { role: e.target.value as ApproverRole })} className={FIELD}>
                  {(["MANAGER", "HR_ADMIN", "SUPER_ADMIN"] as const).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </select>
              </label>
            )}
            {s.kind === "USER" && (
              <label className={LABEL}>
                Person
                <select aria-label={`Level ${i + 1} person`} value={s.userId ?? ""} onChange={(e) => update(i, { userId: e.target.value })} className={FIELD}>
                  {approvers.map((a) => <option key={a.id} value={a.id}>{a.name}{a.title ? ` — ${a.title}` : ""}</option>)}
                </select>
              </label>
            )}
            {i > 0 && (
              <label className="flex items-center gap-2 pb-2 text-xs text-dark dark:text-white">
                <input type="checkbox" checked={s.autoApprove} onChange={(e) => update(i, { autoApprove: e.target.checked })} className="h-4 w-4 accent-primary-600" />
                Skip if an earlier level approved
              </label>
            )}
            {steps.length > 1 && (
              <button type="button" onClick={() => setSteps((all) => all.filter((_, j) => j !== i))} className="ml-auto pb-2 text-xs text-rose-600 hover:underline">
                Remove
              </button>
            )}
          </li>
        ))}
      </ol>

      {steps.length < MAX_LEVELS && (
        <button type="button" onClick={() => setSteps((all) => [...all, blankStep()])} className="mt-3 text-sm text-primary-600 hover:underline">
          + Add level
        </button>
      )}
      {error && <p role="alert" className="mt-3 text-sm text-rose-600">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="btn-secondary">Cancel</button>
        <button type="button" onClick={handleSave} disabled={saving} className="btn-primary disabled:opacity-50">{saving ? "Saving…" : "Save chain"}</button>
      </div>
    </div>
  );
}
