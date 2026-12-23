"use client";

import { ModalDialog } from "@/components/ui/modal-dialog";

interface Props {
  error: string | null;
  onClose: () => void;
  onSubmit: (e: React.FormEvent<HTMLFormElement>) => void;
  isPending: boolean;
}

// Previous, current and next two quarters, so the list never goes stale.
function reviewPeriods(now = new Date()) {
  const q = Math.floor(now.getMonth() / 3);
  return [-1, 0, 1, 2].map((offset) => {
    const idx = now.getFullYear() * 4 + q + offset;
    return `Q${(idx % 4) + 1} ${Math.floor(idx / 4)}`;
  });
}

export function ScheduleReviewModal({ error, onClose, onSubmit, isPending }: Readonly<Props>) {
  const periods = reviewPeriods();
  return (
    <ModalDialog title="Schedule Performance Review" busy={isPending} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="review-type" className="label-field">Review Type</label>
            <select id="review-type" name="type" className="input-field">
              <option value="Annual Review">Annual Review</option>
              <option value="Mid-year Review">Mid-year Review</option>
              <option value="Quarterly Check-in">Quarterly Check-in</option>
              <option value="360° Feedback">360° Feedback</option>
            </select>
          </div>
          <div>
            <label htmlFor="review-period" className="label-field">Review Period</label>
            <select id="review-period" name="period" defaultValue={periods[1]} className="input-field">
              {periods.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="review-notes" className="label-field">Notes <span className="text-muted">(optional)</span></label>
          <textarea id="review-notes" name="notes" rows={2} placeholder="Any notes for the reviewer..." className="input-field resize-none" />
        </div>
        <p className="text-xs text-dark-5 dark:text-dark-6">Your manager will be assigned as the reviewer automatically.</p>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-60">
            {isPending ? "Scheduling…" : "Schedule Review"}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
