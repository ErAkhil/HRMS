"use client";

import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import Link from "next/link";
import { createGoal, scheduleReview } from "@/lib/actions/performance";
import { ScoreCard } from "./score-card";
import { GoalsList } from "./goals-list";
import { ReviewsTab } from "./tabs/reviews-tab";
import { ReviewsToScore } from "./reviews-to-score";
import { TeamTab } from "./tabs/team-tab";
import { AnalyticsTab } from "./tabs/analytics-tab";
import { ScheduleReviewModal } from "./schedule-review-modal";
import { SetGoalModal } from "./set-goal-modal";
import type { OrgReview, SerializedGoal, SerializedReview, TeamPerformanceSummary } from "@/lib/actions/performance";
import { runAction } from "@/lib/run-action";

type Tab = "goals" | "reviews" | "team" | "analytics";

const TABS: { id: Tab; label: string; teamOnly?: boolean }[] = [
  { id: "goals", label: "Goals" },
  { id: "reviews", label: "Reviews" },
  { id: "team", label: "Team", teamOnly: true },
  { id: "analytics", label: "Analytics", teamOnly: true },
];

type PerformancePageClientProps = {
  goals: readonly SerializedGoal[];
  reviews: readonly SerializedReview[];
  reviewsToScore: readonly OrgReview[];
  teamData: TeamPerformanceSummary | null;
  canSeeTeam: boolean;
  isManager: boolean;
};

function getGoalMetrics(goals: readonly SerializedGoal[]) {
  const totalGoals = goals.length;
  const completedGoals = goals.filter((goal) => goal.status === "COMPLETED").length;
  const inProgressGoals = goals.filter((goal) => goal.status === "IN_PROGRESS").length;
  const completionPct = totalGoals > 0 ? Math.round((completedGoals / totalGoals) * 100) : 0;

  return { totalGoals, completedGoals, inProgressGoals, completionPct };
}

function getLatestScore(reviews: readonly SerializedReview[]): number | null {
  return reviews.find((review) => review.score !== null)?.score ?? null;
}

export function PerformancePageClient({ goals: initialGoals, reviews, reviewsToScore, teamData, canSeeTeam, isManager }: Readonly<PerformancePageClientProps>) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<Tab>("goals");
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [showGoalModal, setShowGoalModal] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [goals, setGoals] = useState(initialGoals);
  const [isPending, startTransition] = useTransition();
  const { toast, setToast } = useToast();

  useEffect(() => { setGoals(initialGoals); }, [initialGoals]);

  const { totalGoals, completedGoals, inProgressGoals, completionPct } = getGoalMetrics(goals);
  const completedReviews = reviews.filter((review) => review.status === "COMPLETED").length;
  const latestScore = getLatestScore(reviews);
  const latestReview = reviews[0];

  function handleCreateGoal(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormError(null);
    startTransition(async () => {
      const result = await runAction(() => createGoal({
        title: fd.get("title") as string,
        description: (fd.get("description") as string) || undefined,
        dueDate: (fd.get("dueDate") as string) || undefined,
      }));
      if (!result.ok) { setFormError(result.message); return; }
      setShowGoalModal(false);
      setToast("Goal created successfully!");
      router.refresh();
    });
  }

  function handleScheduleReviewSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setFormError(null);
    startTransition(async () => {
      const result = await runAction(() => scheduleReview({
        type: fd.get("type") as string,
        period: fd.get("period") as string,
        notes: (fd.get("notes") as string) || undefined,
      }));
      if (!result.ok) { setFormError(result.message); return; }
      setShowReviewModal(false);
      setToast("Review scheduled successfully!");
      router.refresh();
    });
  }

  return (
    <div className="page-container">
      <nav className="flex items-center gap-1.5 text-xs text-dark-5 dark:text-dark-6">
        <Link href="/dashboard" className="hover:text-dark dark:hover:text-white transition-colors">Dashboard</Link>
        <span>/</span>
        <span className="text-dark dark:text-white font-medium">Performance</span>
      </nav>

      <div className="page-header">
        <div>
          <h1 className="page-title">Performance</h1>
          <p className="mt-0.5 text-muted text-sm">Track goals, reviews, and team performance</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => { setFormError(null); setShowReviewModal(true); }} className="btn-secondary">Schedule Review</button>
          <button onClick={() => { setFormError(null); setShowGoalModal(true); }} className="btn-primary">Set New Goal</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="card-p">
          <p className="text-muted">My Score</p>
          <div className="mt-2 flex items-end gap-1">
            <span className="text-3xl font-bold text-primary-600">{latestScore ?? "—"}</span>
            {latestScore && <span className="mb-1 text-muted">/ 100</span>}
          </div>
          <span className="mt-1 badge-ai">
            {latestReview ? new Date(latestReview.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" }) : "No review yet"}
          </span>
        </div>
        <div className="card-p">
          <p className="text-muted">Goals Completed</p>
          <div className="mt-2 flex items-end gap-1">
            <span className="text-3xl font-bold text-emerald-600">{completedGoals}</span>
            <span className="mb-1 text-muted">/ {totalGoals}</span>
          </div>
          <span className="mt-1 badge-success">{completionPct}% completion rate</span>
        </div>
        <div className="card-p">
          <p className="text-muted">Reviews Done</p>
          <div className="mt-2">
            <span className="text-3xl font-bold text-violet-600">{completedReviews}</span>
          </div>
          <span className="mt-1 badge-ai">{reviews.length} total</span>
        </div>
        <div className="card-p">
          <p className="text-muted">In Progress Goals</p>
          <div className="mt-2 flex items-end gap-1">
            <span className="text-3xl font-bold text-amber-600">{inProgressGoals}</span>
            <span className="mb-1 text-muted">active</span>
          </div>
          <span className="mt-1 badge-warning">of {totalGoals} total</span>
        </div>
      </div>

      <div className="border-b border-gray-3 dark:border-dark-3 flex gap-6">
        {TABS.filter((tab) => canSeeTeam || !tab.teamOnly).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`pb-3 text-sm font-medium transition-colors ${
              activeTab === tab.id
                ? "border-b-2 border-primary-600 text-primary-600 dark:text-primary-400"
                : "border-b-2 border-transparent text-dark-5 hover:text-dark dark:text-dark-6 dark:hover:text-white"
            }`}
          >
            {tab.label}
            {tab.id === "reviews" && reviewsToScore.length > 0 && (
              <span className="badge-warning ml-1.5">{reviewsToScore.length} to score</span>
            )}
          </button>
        ))}
      </div>

      {activeTab === "goals" && (
        <div className="space-y-5">
          <ScoreCard score={latestScore} reviews={reviews} />
          <GoalsList goals={goals} setToast={setToast} />
        </div>
      )}
      {activeTab === "reviews" && (
        <div>
          <ReviewsToScore reviews={reviewsToScore} setToast={setToast} />
          <ReviewsTab reviews={reviews} canSeeAll={canSeeTeam} />
        </div>
      )}
      {activeTab === "team" && <TeamTab teamData={teamData} isManager={isManager} />}
      {activeTab === "analytics" && <AnalyticsTab teamData={teamData} isManager={isManager} />}

      {showReviewModal && (
        <ScheduleReviewModal
          error={formError}
          onClose={() => setShowReviewModal(false)}
          isPending={isPending}
          onSubmit={handleScheduleReviewSubmit}
        />
      )}

      {showGoalModal && (
        <SetGoalModal
          error={formError}
          isPending={isPending}
          onClose={() => setShowGoalModal(false)}
          onSubmit={handleCreateGoal}
        />
      )}

      <Toast message={toast} />
    </div>
  );
}
