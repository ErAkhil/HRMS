"use client";

import { useState } from "react";
import type { OrgUser } from "@/lib/actions/admin";
import { PersonPicker, type PickedPerson } from "@/app/(app)/employees/_components/person-picker";

type Choice = "automatic" | "pick" | "none";

interface Props {
  user: OrgUser;
  pending: boolean;
  error: string | null;
  /** undefined: the default rule (their own manager); a person's id; or null for no manager. */
  onConfirm: (reassignTo: string | null | undefined) => void;
  onClose: () => void;
}

/** Asks where someone's direct reports go before switching them off. */
export function ReassignReportsDialog({ user, pending, error, onConfirm, onClose }: Readonly<Props>) {
  const [choice, setChoice] = useState<Choice>("automatic");
  const [manager, setManager] = useState<PickedPerson | null>(null);
  const [missing, setMissing] = useState(false);
  const first = user.name.split(" ")[0];
  const reports = user.activeReports;

  function confirm() {
    if (choice === "pick" && !manager) { setMissing(true); return; }
    onConfirm(choice === "automatic" ? undefined : choice === "none" ? null : manager?.id);
  }

  const option = (value: Choice, label: string) => (
    <label className="flex items-center gap-2 text-sm text-dark dark:text-white">
      <input type="radio" name="reassign" checked={choice === value} onChange={() => { setChoice(value); setMissing(false); }} />
      {label}
    </label>
  );

  return (
    <div className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="reassign-title">
      <div className="modal-panel w-full max-w-lg">
        <div className="modal-header">
          <h2 id="reassign-title" className="text-lg font-bold text-dark dark:text-white">Deactivate {user.name}?</h2>
        </div>
        <div className="space-y-4 p-6">
          <p className="text-sm text-dark-5 dark:text-dark-6">
            They will lose access immediately. {reports} {reports === 1 ? "person reports" : "people report"} to {first}.
          </p>
          <fieldset className="space-y-3 rounded-lg border border-gray-3 p-4 dark:border-dark-3">
            <legend className="px-1 text-sm font-medium text-dark dark:text-white">Who should they report to?</legend>
            {option("automatic", `${first}'s own manager (no manager if ${first} has none)`)}
            {option("pick", "Someone else")}
            {choice === "pick" && (
              <PersonPicker
                inputId="admin-reassign-manager" label="New manager" selected={manager} onSelect={setManager}
                emptyText="Nobody chosen" removeText="Clear" excludeId={user.employeeId ?? undefined} needsApprover
              />
            )}
            {option("none", "Leave them without a manager")}
          </fieldset>
          {missing && <p role="alert" className="text-sm text-rose-600">Pick the new manager first.</p>}
          {error && <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-400">{error}</p>}
          <div className="flex justify-end gap-3">
            <button type="button" onClick={onClose} className="btn-secondary" disabled={pending}>Cancel</button>
            <button type="button" onClick={confirm} disabled={pending} className="rounded-lg bg-rose-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60">
              {pending ? "Deactivating…" : "Deactivate"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
