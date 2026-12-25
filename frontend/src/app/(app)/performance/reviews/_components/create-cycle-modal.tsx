"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { createReviewCycle } from "@/lib/actions/performance";
import { runAction } from "@/lib/run-action";

interface Props {
  onClose: () => void;
  setToast: (message: string) => void;
}

export function CreateCycleModal({ onClose, setToast }: Readonly<Props>) {
  const router = useRouter();
  const [cycleName, setCycleName] = useState("");
  const [reviewType, setReviewType] = useState("Quarterly");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleCreate() {
    if (!cycleName.trim()) { setError("Cycle name is required"); return; }
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => createReviewCycle({ period: cycleName.trim(), type: reviewType }));
      if (!result.ok) { setError(result.message); return; }
      onClose();
      setToast(`Review cycle created — ${result.data.created} review${result.data.created === 1 ? "" : "s"} scheduled${result.data.skipped ? `, ${result.data.skipped} already existed` : ""}`);
      router.refresh();
    });
  }

  return (
    <ModalDialog title="Create Review Cycle" size="md" busy={isPending} onClose={onClose}>
      <div className="space-y-4">
        <div>
          <label htmlFor="cycle-name" className="label-field mb-1.5">Cycle Name <span className="text-rose-500">*</span></label>
          <input id="cycle-name" type="text" value={cycleName} onChange={(e) => setCycleName(e.target.value)} placeholder="e.g. Q3 2026 Review" className="input-field h-9 w-full" />
        </div>
        <div>
          <label htmlFor="review-type" className="label-field mb-1.5">Type</label>
          <select id="review-type" value={reviewType} onChange={(e) => setReviewType(e.target.value)} className="input-field h-9 w-full">
            <option value="Annual">Annual</option>
            <option value="Mid-year">Mid-year</option>
            <option value="Quarterly">Quarterly</option>
          </select>
        </div>
        <p className="text-xs text-dark-5 dark:text-dark-6">This creates a pending review for every active employee, or only your direct reports if you are a manager.</p>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
      </div>
      <div className="mt-6 flex justify-end gap-3">
        <button type="button" onClick={onClose} className="btn-secondary" disabled={isPending}>Cancel</button>
        <button type="button" onClick={handleCreate} disabled={isPending} className="btn-primary disabled:opacity-60">
          {isPending ? "Creating…" : "Create"}
        </button>
      </div>
    </ModalDialog>
  );
}
