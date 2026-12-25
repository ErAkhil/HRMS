"use client";

import { useState, useTransition } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { assignOrgAdmin, type Org } from "@/lib/actions/organizations";
import { runAction } from "@/lib/run-action";

interface Props {
  org: Org;
  onClose: () => void;
  onAssigned: (email: string, tempPassword: string | null, invited: boolean | null) => void;
}

export function AssignAdminModal({ org, onClose, onAssigned }: Readonly<Props>) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => assignOrgAdmin(org.id, { name: String(fd.get("name") ?? ""), email: String(fd.get("email") ?? "") }));
      if (!result.ok) { setError(result.message); return; }
      onAssigned(result.data.email, result.data.tempPassword, result.data.invited);
    });
  }

  return (
    <ModalDialog title="Assign HR admin" description={org.name} size="md" busy={isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="admin-name" className="label-field">Full Name <span className="text-rose-500">*</span></label>
          <input id="admin-name" name="name" required minLength={2} maxLength={100} className="input-field" />
        </div>
        <div>
          <label htmlFor="admin-email" className="label-field">Email <span className="text-rose-500">*</span></label>
          <input id="admin-email" name="email" type="email" required className="input-field" />
        </div>
        <p className="text-muted">If this email already has an account in the company, that account becomes the HR admin. Otherwise a new account is created.</p>
        {org.adminWaiting && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
            Any other HR admin who never signed in is switched off, and their invitation stops working.
          </p>
        )}
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Assigning…" : "Assign"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
