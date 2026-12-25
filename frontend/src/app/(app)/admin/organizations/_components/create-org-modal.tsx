"use client";

import { useState, useTransition } from "react";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { createOrganization } from "@/lib/actions/organizations";
import { PLAN_LABELS, PLAN_OPTIONS } from "./plan-labels";
import { runAction } from "@/lib/run-action";

interface Props {
  onClose: () => void;
  onCreated: (name: string, invitedEmail: string | null) => void;
}

const toSlug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50).replace(/^-|-$/g, "");

export function CreateOrgModal({ onClose, onCreated }: Readonly<Props>) {
  const [slug, setSlug] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const text = (field: string) => String(fd.get(field) ?? "").trim();
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => createOrganization({
        name: text("name"),
        slug,
        plan: PLAN_OPTIONS.find((p) => p === fd.get("plan")) ?? "PRO",
        adminName: text("adminName"),
        adminEmail: text("adminEmail"),
      }));
      if (!result.ok) { setError(result.message); return; }
      onCreated(text("name"), result.data.invited ? text("adminEmail") : null);
    });
  }

  return (
    <ModalDialog title="New Organization" size="md" busy={isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="org-name" className="label-field">Organization Name</label>
          <input id="org-name" name="name" required minLength={2} maxLength={100} onChange={(e) => setSlug(toSlug(e.target.value))} placeholder="Acme Corp" className="input-field" />
        </div>
        <div>
          <label htmlFor="org-slug" className="label-field">Slug</label>
          <input id="org-slug" required minLength={2} maxLength={50} value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="acme-corp" className="input-field font-mono" />
          <p className="mt-0.5 text-[10px] text-dark-5 dark:text-dark-6">Lowercase letters, numbers, hyphens only</p>
        </div>
        <div>
          <label htmlFor="new-org-plan" className="label-field">Plan</label>
          <select id="new-org-plan" name="plan" defaultValue="PRO" className="input-field">
            {PLAN_OPTIONS.map((p) => <option key={p} value={p}>{PLAN_LABELS[p]}</option>)}
          </select>
        </div>
        <fieldset className="space-y-3 border-t border-gray-2 pt-4 dark:border-dark-3">
          <legend className="sr-only">Admin account</legend>
          <p className="text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Admin Account</p>
          <div>
            <label htmlFor="org-admin-name" className="label-field">Full Name</label>
            <input id="org-admin-name" name="adminName" required minLength={2} placeholder="Jane Smith" className="input-field" />
          </div>
          <div>
            <label htmlFor="org-admin-email" className="label-field">Email</label>
            <input id="org-admin-email" name="adminEmail" type="email" required placeholder="admin@acmecorp.com" className="input-field" />
          </div>
          <p className="text-xs text-dark-5 dark:text-dark-6">We&apos;ll email them an invitation to choose their own password. The link lasts 7 days. Until they sign in, you can send it again or name someone else from the company&apos;s page here.</p>
        </fieldset>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">{isPending ? "Creating…" : "Create Organization"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
