"use client";

import { useTransition } from "react";
import { deleteOrganization, type Org } from "@/lib/actions/organizations";
import { runAction } from "@/lib/run-action";

interface Props {
  org: Org;
  onDeleted: () => void;
  onError: (message: string) => void;
}

export function DeleteOrgButton({ org, onDeleted, onError }: Readonly<Props>) {
  const [isPending, startTransition] = useTransition();

  function handleDelete() {
    if (!confirm(`Delete "${org.name}"? This will permanently remove all data for this organization.`)) return;
    startTransition(async () => {
      const result = await runAction(() => deleteOrganization(org.id));
      if (!result.ok) { onError(result.message); return; }
      onDeleted();
    });
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={isPending}
      aria-label={`Delete ${org.name}`}
      className="text-xs font-medium text-rose-600 hover:text-rose-700 disabled:opacity-50"
    >
      {isPending ? "Deleting…" : "Delete"}
    </button>
  );
}
