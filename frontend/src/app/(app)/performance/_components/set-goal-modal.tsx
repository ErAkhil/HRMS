"use client";

import { ModalDialog } from "@/components/ui/modal-dialog";

interface Props {
  error: string | null;
  isPending: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
}

export function SetGoalModal({ error, isPending, onClose, onSubmit }: Readonly<Props>) {
  return (
    <ModalDialog title="Set New Goal" busy={isPending} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <label htmlFor="goal-title" className="label-field">Goal Title <span className="text-rose-500">*</span></label>
          <input id="goal-title" name="title" type="text" required placeholder="Enter goal title" className="input-field" />
        </div>
        <div>
          <label htmlFor="goal-due-date" className="label-field">Target Date</label>
          <input id="goal-due-date" name="dueDate" type="date" className="input-field" />
        </div>
        <div>
          <label htmlFor="goal-description" className="label-field">Description</label>
          <textarea id="goal-description" name="description" rows={2} placeholder="Describe the goal..." className="input-field resize-none" />
        </div>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Creating…" : "Create Goal"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
