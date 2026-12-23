"use client";

import { useState } from "react";
import type { OrgReview } from "@/lib/actions/performance";
import { ScoreReviewModal } from "./score-review-modal";

interface Props {
  reviews: readonly OrgReview[];
  setToast: (message: string) => void;
}

const nameOf = (r: OrgReview) => `${r.reviewee.firstName} ${r.reviewee.lastName}`;

export function ReviewsToScore({ reviews, setToast }: Readonly<Props>) {
  const [scoring, setScoring] = useState<OrgReview | null>(null);
  if (reviews.length === 0) return null;

  return (
    <div className="card-p mb-5">
      <h2 className="section-title">Waiting for Your Score</h2>
      <ul className="mt-3 divide-y divide-gray-3 dark:divide-dark-3">
        {reviews.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 py-3">
            <div>
              <p className="text-body-medium">{nameOf(r)}</p>
              <p className="text-muted">{r.period} · {r.type}</p>
            </div>
            <button type="button" onClick={() => setScoring(r)} aria-label={`Score ${nameOf(r)}, ${r.period}`} className="btn-primary py-1.5 text-xs">Score</button>
          </li>
        ))}
      </ul>
      {scoring && (
        <ScoreReviewModal
          review={{ ...scoring, revieweeName: nameOf(scoring) }}
          onClose={() => setScoring(null)}
          onScored={setToast}
        />
      )}
    </div>
  );
}
