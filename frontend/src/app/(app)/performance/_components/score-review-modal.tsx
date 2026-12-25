"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { completeReview } from "@/lib/actions/performance";
import { runAction } from "@/lib/run-action";

export type ReviewToScore = {
  id: string;
  revieweeName: string;
  period: string;
  type: string;
  employeeNotes: string | null;
};

interface Props {
  review: ReviewToScore;
  onClose: () => void;
  onScored: (message: string) => void;
}

export function ScoreReviewModal({ review, onClose, onScored }: Readonly<Props>) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setError(null);
    startTransition(async () => {
      const result = await runAction(() => completeReview(review.id, {
        score: Number(fd.get("score")),
        comments: String(fd.get("comments") ?? ""),
      }));
      if (!result.ok) { setError(result.message); return; }
      onScored(`Review completed for ${review.revieweeName}`);
      onClose();
      router.refresh();
    });
  }

  return (
    <ModalDialog title={`Score ${review.revieweeName}`} description={`${review.period} · ${review.type}`} busy={isPending} onClose={onClose}>
      {review.employeeNotes && (
        <div className="mb-4 rounded-lg bg-gray-1 p-3 dark:bg-dark-3">
          <p className="text-xs font-semibold text-dark dark:text-white">Notes from {review.revieweeName}</p>
          <p className="mt-1 whitespace-pre-line text-xs text-dark-5 dark:text-dark-6">{review.employeeNotes}</p>
        </div>
      )}
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="review-score" className="label-field">Score (0–100) <span className="text-rose-500">*</span></label>
          <input id="review-score" name="score" type="number" required min={0} max={100} step={1} className="input-field" />
        </div>
        <div>
          <label htmlFor="review-comments" className="label-field">Comments</label>
          <textarea id="review-comments" name="comments" rows={4} maxLength={4000} placeholder="Feedback for the employee..." className="input-field" />
        </div>
        <p className="text-muted">The employee will see the score and comments. A completed review cannot be changed.</p>
        {error && <p role="alert" className="text-xs text-rose-600">{error}</p>}
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={onClose} disabled={isPending} className="btn-secondary">Cancel</button>
          <button type="submit" disabled={isPending} className="btn-primary">{isPending ? "Saving…" : "Complete Review"}</button>
        </div>
      </form>
    </ModalDialog>
  );
}
