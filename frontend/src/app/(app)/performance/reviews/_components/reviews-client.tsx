"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { ScoreReviewModal } from "../../_components/score-review-modal";
import { CreateCycleModal } from "./create-cycle-modal";

type Review = {
  id: string;
  revieweeName: string;
  revieweeTitle: string;
  revieweeDept: string;
  reviewerName: string;
  period: string;
  type: string;
  score: number | null;
  status: string;
  completedAt: string | null;
  canScore: boolean;
  employeeNotes: string | null;
};

type FilterStatus = "All" | "PENDING" | "COMPLETED";

const STATUS_BADGE: Record<string, string> = {
  PENDING: "rounded-full bg-amber-light px-2.5 py-0.5 text-xs font-medium text-amber-dark",
  IN_PROGRESS: "rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-medium text-sky-dark dark:bg-sky-dark/10 dark:text-sky",
  COMPLETED: "rounded-full bg-emerald-light px-2.5 py-0.5 text-xs font-medium text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
};

function getReviewStats(reviews: readonly Review[]) {
  let pending = 0;
  let completed = 0;
  let scoredCount = 0;
  let scoreTotal = 0;

  for (const review of reviews) {
    if (review.status === "PENDING") pending += 1;
    if (review.status === "COMPLETED") completed += 1;

    if (review.score !== null) {
      scoredCount += 1;
      scoreTotal += review.score;
    }
  }

  return {
    pending,
    completed,
    avgScore: scoredCount > 0 ? Math.round(scoreTotal / scoredCount) : 0,
  };
}

function getActivePeriodData(reviews: readonly Review[]) {
  const frequency: Record<string, number> = {};

  for (const review of reviews) {
    if (review.status !== "COMPLETED") {
      frequency[review.period] = (frequency[review.period] ?? 0) + 1;
    }
  }

  const activePeriod =
    Object.entries(frequency)
      .sort((a, b) => b[1] - a[1])[0]?.[0] ?? reviews[0]?.period ?? null;

  const activePeriodReviews = activePeriod
    ? reviews.filter((review) => review.period === activePeriod)
    : [];
  const activePeriodCompleted = activePeriodReviews.filter((review) => review.status === "COMPLETED").length;
  const activePeriodPct = activePeriodReviews.length > 0
    ? Math.round((activePeriodCompleted / activePeriodReviews.length) * 100)
    : 0;

  return {
    activePeriod,
    activePeriodReviews,
    activePeriodCompleted,
    activePeriodPct,
  };
}

export function ReviewsClient({ reviews }: Readonly<{ reviews: Review[] }>) {
  const router = useRouter();
  const { toast, setToast } = useToast();
  const [showModal, setShowModal] = useState(false);
  const [filterStatus, setFilterStatus] = useState<FilterStatus>("All");
  const [scoring, setScoring] = useState<Review | null>(null);

  const filtered = reviews.filter((review) => filterStatus === "All" || review.status === filterStatus);
  const { pending, completed, avgScore } = getReviewStats(reviews);
  const { activePeriod, activePeriodReviews, activePeriodCompleted, activePeriodPct } = getActivePeriodData(reviews);

  return (
    <div className="page-container">
      {/* Header */}
      <div className="page-header">
        <div>
          <h1 className="page-title">Performance Reviews</h1>
          <p className="text-muted mt-0.5">Manage review cycles and track progress</p>
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="btn-primary"
        >
          + New Review Cycle
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: "Total Reviews", value: reviews.length, color: "text-primary-600 dark:text-primary-300" },
          { label: "Pending", value: pending, color: "text-amber-dark" },
          { label: "Completed", value: completed, color: "text-emerald-dark dark:text-emerald" },
          { label: "Avg Score", value: avgScore > 0 ? `${avgScore}/100` : "—", color: "text-violet-dark dark:text-violet-300" },
        ].map((s) => (
          <div key={s.label} className="card-p">
            <p className="stat-label">{s.label}</p>
            <p className={`mt-1 text-2xl font-bold ${s.color}`}>{s.value}</p>
          </div>
        ))}
      </div>

      {/* Active cycle banner */}
      {activePeriod && (
        <div className="rounded-xl p-6 text-white" style={{ background: "linear-gradient(135deg, #4F46E5, #8B5CF6)" }}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-medium text-white">
                {activePeriodPct === 100 ? "Completed" : "Active"}
              </span>
              <h2 className="mt-1 text-xl font-bold text-white">{activePeriod}</h2>
              <p className="mt-1 text-sm text-white/70">
                {activePeriodCompleted} of {activePeriodReviews.length} reviews completed
              </p>
            </div>
            <button
              onClick={() => router.push("/performance")}
              className="self-start rounded-lg bg-white/20 px-4 py-2 text-sm font-semibold text-white backdrop-blur-sm hover:bg-white/30"
            >
              View My Review
            </button>
          </div>
          <div className="mt-4">
            <div className="mb-1.5 flex justify-between">
              <span className="text-sm text-white/80">Cycle Completion</span>
              <span className="text-sm font-bold text-white">{activePeriodPct}%</span>
            </div>
            <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/20">
              <div className="h-full rounded-full bg-white" style={{ width: `${activePeriodPct}%` }} />
            </div>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="card overflow-hidden">
        <div className="page-header border-b border-gray-3 px-5 py-4 dark:border-dark-3">
          <h2 className="section-title">All Reviews</h2>
          <div className="flex gap-2">
            {(["All", "PENDING", "COMPLETED"] as const).map((s) => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  filterStatus === s
                    ? "bg-primary-600 text-white"
                    : "border border-gray-3 text-dark-5 hover:bg-gray-2 dark:border-dark-3 dark:text-dark-6"
                }`}
              >
                {s === "All" ? "All" : s.charAt(0) + s.slice(1).toLowerCase()}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="thead-row">
                <th className="th">Employee</th>
                <th className="th">Period</th>
                <th className="th">Reviewer</th>
                <th className="th">Score</th>
                <th className="th">Status</th>
                <th className="th"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="td py-10 text-center text-dark-5 dark:text-dark-6">No reviews found.</td>
                </tr>
              ) : (
                filtered.map((r) => (
                  <tr key={r.id} className="tr-body">
                    <td className="td">
                      <p className="text-body-medium">{r.revieweeName}</p>
                      <p className="text-muted">{r.revieweeTitle} · {r.revieweeDept}</p>
                    </td>
                    <td className="td text-dark-5 dark:text-dark-6">{r.period}</td>
                    <td className="td text-dark-5 dark:text-dark-6">{r.reviewerName}</td>
                    <td className="td">
                      {r.score === null ? (
                        <span className="text-dark-5 dark:text-dark-6">—</span>
                      ) : (
                        <>
                          <span className="font-semibold text-dark dark:text-white">{r.score}</span>
                          <span className="text-dark-5 dark:text-dark-6">/100</span>
                        </>
                      )}
                    </td>
                    <td className="td">
                      <span className={STATUS_BADGE[r.status] ?? STATUS_BADGE.PENDING}>{r.status}</span>
                    </td>
                    <td className="td text-right">
                      {r.canScore && (
                        <button type="button" onClick={() => setScoring(r)} aria-label={`Score ${r.revieweeName}, ${r.period}`} className="btn-primary py-1.5 text-xs">Score</button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showModal && <CreateCycleModal onClose={() => setShowModal(false)} setToast={setToast} />}
      {scoring && <ScoreReviewModal review={scoring} onClose={() => setScoring(null)} onScored={setToast} />}

      <Toast message={toast} />
    </div>
  );
}
