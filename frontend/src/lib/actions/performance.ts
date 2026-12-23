"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const goalSchema = z.object({
  title: z.string().min(1),
  description: z.string().optional(),
  dueDate: z.string().optional(),
});

const reviewCycleSchema = z.object({
  period: z.string().min(1),
  type: z.string().min(1),
});

export type SerializedGoal = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  progress: number;
  dueDate: string | null;
};

export type SerializedReview = {
  id: string;
  score: number | null;
  type: string;
  period: string;
  status: string;
  comments: string | null;
  completedAt: string | null;
  createdAt: string;
  reviewer: { firstName: string; lastName: string; title: string | null } | null;
  canScore: boolean;
};

export type OrgReview = {
  id: string;
  score: number | null;
  type: string;
  period: string;
  status: string;
  completedAt: string | null;
  createdAt: string;
  reviewee: { firstName: string; lastName: string; title: string | null; department: { name: string } | null };
  reviewer: { firstName: string; lastName: string };
  canScore: boolean;
  employeeNotes: string | null;
};

export type TeamMemberScore = {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  dept: string;
  score: number | null;
};

export type TeamGoalSummary = {
  id: string;
  title: string;
  dept: string;
  progress: number;
  status: string;
};

export type TeamPerformanceSummary = {
  /** At most 10 of memberCount. */
  teamMembers: TeamMemberScore[];
  memberCount: number;
  topPerformers: TeamMemberScore[];
  teamGoals: TeamGoalSummary[];
  avgScore: number;
  /** Of openGoals; both cover the people the viewer manages. */
  onTrackGoals: number;
  openGoals: number;
  completedReviews: number;
  totalReviews: number;
  distribution: { bucket: string; count: number }[];
  attentionCount: number;
  /** At most 5 of attentionCount. */
  attentionEmployees: { name: string; score: number; dept: string }[];
};

export async function scheduleReview(data: { type: string; period: string; notes?: string }): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.post<unknown>("/performance/reviews/self", data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Failed to schedule review" };
  }
  revalidatePath("/performance");
  return { ok: true };
}

export async function createReviewCycle(
  data: z.infer<typeof reviewCycleSchema>,
): Promise<{ ok: true; created: number; skipped: number } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");

  const parsed = reviewCycleSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a cycle name and type" };

  let result: { created: number; skipped: number };
  try {
    result = await api.post<{ created: number; skipped: number }>("/performance/reviews", parsed.data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Failed to create review cycle" };
  }
  revalidatePath("/performance/reviews");
  return { ok: true, ...result };
}

export async function getMyGoals(): Promise<SerializedGoal[]> {
  await requireAuth();
  return api.get<SerializedGoal[]>("/performance/goals");
}

export async function createGoal(data: z.infer<typeof goalSchema>): Promise<ActionResult> {
  await requireAuth();

  const parsed = goalSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a goal title" };

  try {
    await api.post<unknown>("/performance/goals", parsed.data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Failed to create goal" };
  }
  revalidatePath("/performance");
  return { ok: true };
}

export async function updateGoalProgress(goalId: string, progress: number): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.patch<unknown>(`/performance/goals/${goalId}/progress`, { progress });
  } catch (err) {
    return actionFailure(err, "Failed to update progress");
  }
  revalidatePath("/performance");
  return { ok: true };
}

export async function getMyReviews(): Promise<SerializedReview[]> {
  await requireAuth();
  return api.get<SerializedReview[]>("/performance/reviews/me");
}

export async function getOrgReviews(): Promise<OrgReview[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<OrgReview[]>("/performance/reviews/org");
}

export async function getReviewsToScore(): Promise<OrgReview[]> {
  await requireAuth();
  return api.get<OrgReview[]>("/performance/reviews/to-score");
}

const completeReviewSchema = z.object({
  score: z.number().int().min(0).max(100),
  comments: z.string().trim().max(4000),
});

export async function completeReview(reviewId: string, data: z.infer<typeof completeReviewSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = completeReviewSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a whole score from 0 to 100" };
  try {
    await api.patch<unknown>(`/performance/reviews/${encodeURIComponent(reviewId)}/complete`, parsed.data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not save the score" };
  }
  revalidatePath("/performance", "layout");
  return { ok: true };
}

export async function getEmployeeReviews(employeeId: string): Promise<SerializedReview[]> {
  await requireAuth();
  return api.get<SerializedReview[]>(`/performance/reviews/employee/${employeeId}`);
}

export type PerformanceAnalytics = {
  departments: { name: string; headcount: number; avgScore: number; topPerformer: string }[];
  distribution: { label: string; range: string; count: number; pct: number; color: string }[];
  topPerformers: { id: string; name: string; avatarUrl: string | null; dept: string; score: number }[];
  companyAvg: number;
  reviewedCount: number;
};

export async function getPerformanceAnalytics(): Promise<PerformanceAnalytics | null> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<PerformanceAnalytics | null>("/performance/analytics");
}

export async function getTeamPerformanceSummary(): Promise<TeamPerformanceSummary> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<TeamPerformanceSummary>("/performance/team-summary");
}
