"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { addCandidate, type SerializedJobPosting } from "@/lib/actions/recruitment";
import { runAction } from "@/lib/run-action";

const SOURCES = ["LinkedIn", "Indeed", "Referral", "Direct", "Other"];

interface Props {
  jobs: SerializedJobPosting[];
  activeJob: SerializedJobPosting | null;
  onClose: () => void;
  onAdded: (message: string) => void;
}

export function AddCandidateModal({ jobs, activeJob, onClose, onAdded }: Readonly<Props>) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => addCandidate({
        jobId: fd.get("jobId") as string,
        name: fd.get("name") as string,
        email: fd.get("email") as string,
        phone: (fd.get("phone") as string) || undefined,
        source: (fd.get("source") as string) || undefined,
      }));
      if (!result.ok) { setError(result.message); return; }
      onClose();
      onAdded("Candidate added successfully!");
      router.refresh();
    });
  }

  return (
    <ModalDialog title="Add Candidate" busy={isPending} onClose={onClose}>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="candidate-job" className="label-field">Position <span className="text-rose-500">*</span></label>
          <select id="candidate-job" name="jobId" required defaultValue={activeJob?.isActive ? activeJob.id : ""} className="input-field">
            <option value="">Select a position</option>
            {jobs.filter((j) => j.isActive).map((j) => (
              <option key={j.id} value={j.id}>{j.title}</option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="candidate-name" className="label-field">Full Name <span className="text-rose-500">*</span></label>
            <input id="candidate-name" name="name" type="text" required placeholder="John Doe" className="input-field" />
          </div>
          <div>
            <label htmlFor="candidate-email" className="label-field">Email <span className="text-rose-500">*</span></label>
            <input id="candidate-email" name="email" type="email" required placeholder="john@example.com" className="input-field" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="candidate-phone" className="label-field">Phone</label>
            <input id="candidate-phone" name="phone" type="tel" placeholder="+1 234 567 8900" className="input-field" />
          </div>
          <div>
            <label htmlFor="candidate-source" className="label-field">Source</label>
            <select id="candidate-source" name="source" className="input-field">
              <option value="">Select source</option>
              {SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Adding…" : "Add Candidate"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
