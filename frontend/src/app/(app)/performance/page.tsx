import { requireAuth } from "@/lib/session";
import { getMyGoals, getMyReviews, getReviewsToScore, getTeamPerformanceSummary } from "@/lib/actions/performance";
import { PerformancePageClient } from "./_components/PerformancePageClient";
import { orElse } from "@/lib/or-else";

export default async function PerformancePage() {
  const user = await requireAuth();
  const canSeeTeam = user.role !== "EMPLOYEE";
  const [goals, reviews, reviewsToScore, teamData] = await Promise.all([
    getMyGoals().catch(orElse([])),
    getMyReviews().catch(orElse([])),
    getReviewsToScore().catch(orElse([])),
    canSeeTeam ? getTeamPerformanceSummary().catch(orElse(null)) : null,
  ]);

  return (
    <PerformancePageClient
      goals={goals}
      reviews={reviews}
      reviewsToScore={reviewsToScore}
      teamData={teamData}
      canSeeTeam={canSeeTeam}
      isManager={user.role === "MANAGER"}
    />
  );
}
