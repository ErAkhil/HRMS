"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type KudosBadge = "TEAM_PLAYER" | "PROBLEM_SOLVER" | "EXTRA_MILE" | "CUSTOMER_HERO" | "LEADERSHIP" | "INNOVATION";
const BADGES = ["TEAM_PLAYER", "PROBLEM_SOLVER", "EXTRA_MILE", "CUSTOMER_HERO", "LEADERSHIP", "INNOVATION"] as const;

const kudosSchema = z.object({
  toId: z.string().min(1, "Pick a colleague").max(50),
  badge: z.enum(BADGES),
  message: z.string().trim().min(5, "Write at least 5 characters").max(280, "Keep the message under 280 characters"),
});

export type KudosPerson = { id: string; name: string; avatarUrl: string | null; title: string };
export type KudosItem = { id: string; badge: KudosBadge; message: string; createdAt: string; from: KudosPerson; to: KudosPerson };

export type Leaderboard = {
  month: string;
  totalKudos: number;
  /** Everyone recognised that month; `top` holds only the first 8. */
  peopleRecognised: number;
  top: (KudosPerson & { count: number })[];
  badges: { badge: KudosBadge; count: number }[];
};

export async function getKudosFeed(page = 1): Promise<Page<KudosItem>> {
  await requireAuth();
  return api.get<Page<KudosItem>>(`/recognition/kudos?page=${page}`);
}

export async function getLeaderboard(month?: string): Promise<Leaderboard> {
  await requireAuth();
  const query = month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? `?month=${month}` : "";
  return api.get<Leaderboard>(`/recognition/leaderboard${query}`);
}

export async function giveKudos(data: z.infer<typeof kudosSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = kudosSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    await api.post<unknown>("/recognition/kudos", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to give kudos");
  }
  revalidatePath("/recognition");
  return { ok: true };
}

// ─── Pulse surveys ────────────────────────────────────────────────────────────

export type SurveyKind = "ENPS" | "RATING";

export type Survey = { id: string; title: string; question: string; kind: SurveyKind; opensAt: string; closesAt: string; createdAt: string };
export type OpenSurvey = Survey & { min: number; max: number };
export type HrSurvey = Survey & { open: boolean; responseCount: number };

/** `shownCount` answers are in the results: they move in steps of `resultsStep` while open, so no single answer stands out. */
type ResultsBase = { survey: Survey & { open: boolean }; responseCount: number; shownCount: number; resultsStep: number; participationRate: number };
export type SurveyResults =
  | (ResultsBase & { enough: false; message: string })
  | (ResultsBase & {
      enough: true;
      average: number | null;
      distribution: { score: number; count: number }[];
      enps: number | null;
      comments: Page<string>;
    });

const surveySchema = z.object({
  title: z.string().trim().min(3, "Enter a title of at least 3 characters").max(120, "Keep the title under 120 characters"),
  question: z.string().trim().min(5, "Write a question of at least 5 characters").max(300, "Keep the question under 300 characters"),
  kind: z.enum(["ENPS", "RATING"]),
  closesAt: z.iso.datetime({ message: "Enter a valid closing date" }),
});

const answerSchema = z.object({
  score: z.number().int(),
  comment: z.string().trim().max(500, "Keep the comment under 500 characters").optional(),
});

export async function getOpenSurveys(page = 1): Promise<Page<OpenSurvey>> {
  await requireAuth();
  return api.get<Page<OpenSurvey>>(`/surveys/open?page=${page}`);
}

export async function getSurveys(page = 1): Promise<Page<HrSurvey>> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<Page<HrSurvey>>(`/surveys?page=${page}`);
}

export async function getSurveyResults(id: string, page = 1): Promise<SurveyResults> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<SurveyResults>(`/surveys/${encodeURIComponent(id)}/results?page=${page}`);
}

export async function createSurvey(data: z.infer<typeof surveySchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = surveySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    await api.post<unknown>("/surveys", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to create the survey");
  }
  revalidatePath("/surveys");
  return { ok: true };
}

export async function answerSurvey(id: string, data: z.infer<typeof answerSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = answerSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    await api.post<unknown>(`/surveys/${encodeURIComponent(id)}/respond`, { score: parsed.data.score, comment: parsed.data.comment || undefined });
  } catch (err) {
    return actionFailure(err, "Failed to send your answer");
  }
  revalidatePath("/surveys");
  return { ok: true };
}

export async function closeSurvey(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.post<unknown>(`/surveys/${encodeURIComponent(id)}/close`);
  } catch (err) {
    return actionFailure(err, "Failed to close the survey");
  }
  revalidatePath("/surveys");
  return { ok: true };
}

export async function deleteSurvey(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/surveys/${encodeURIComponent(id)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete the survey");
  }
  revalidatePath("/surveys");
  return { ok: true };
}
