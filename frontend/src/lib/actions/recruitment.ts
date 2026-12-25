"use server";

import { requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type SerializedJobPosting = {
  id: string;
  title: string;
  department: string;
  location: string;
  type: string;
  isActive: boolean;
  description: string | null;
  requirements: string | null;
  postedAt: string;
  closedAt: string | null;
  candidateCount: number;
};

export type CandidateStage = "APPLIED" | "SCREENING" | "INTERVIEW" | "OFFER" | "HIRED" | "REJECTED";

export type SerializedCandidate = {
  id: string;
  name: string;
  email: string;
  stage: CandidateStage;
  source: string | null;
  appliedAt: string;
  jobTitle: string;
  jobDepartment: string;
};

export type CandidateFilters = { page?: number; jobId?: string; stage?: CandidateStage; search?: string };
/** The counts follow the job and the search, but not the chosen stage. */
export type CandidatePage = Page<SerializedCandidate> & { stageCounts: Record<CandidateStage, number> };
export type CandidateBoard = {
  stageCounts: Record<CandidateStage, number>;
  pageSize: number;
  columns: { stage: CandidateStage; items: SerializedCandidate[] }[];
};

const candidateSchema = z.object({
  jobId: z.string().min(1),
  name: z.string().trim().min(1),
  email: z.string().trim().toLowerCase().email(),
  phone: z.string().optional(),
  source: z.string().optional(),
});

export async function getJobPostings(): Promise<SerializedJobPosting[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<SerializedJobPosting[]>("/recruitment/jobs");
}

export async function getCandidates(filters: CandidateFilters & { pageSize?: number } = {}): Promise<CandidatePage> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.jobId) params.set("jobId", filters.jobId);
  if (filters.stage) params.set("stage", filters.stage);
  if (filters.search) params.set("search", filters.search);
  return api.get<CandidatePage>(`/recruitment/candidates?${params}`);
}

/** The first cards of every stage. */
export async function getCandidateBoard(): Promise<CandidateBoard> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<CandidateBoard>("/recruitment/board");
}

export async function loadMoreCandidates(
  stage: CandidateStage,
  page: number,
  pageSize: number,
): Promise<{ ok: true; items: SerializedCandidate[] } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return { ok: true, items: (await getCandidates({ stage, page, pageSize })).items };
  } catch (err) {
    return actionFailure(err, "Could not load more candidates");
  }
}

const jobSchema = z.object({
  title: z.string().trim().min(1).max(120),
  department: z.string().trim().min(1).max(80),
  location: z.string().trim().min(1).max(120),
  type: z.enum(["Full-time", "Part-time", "Contract", "Intern"]),
  description: z.string().trim().max(5000),
  requirements: z.string().trim().max(5000),
});
export type JobInput = z.infer<typeof jobSchema>;

function refresh() {
  revalidatePath("/recruitment");
  revalidatePath("/recruitment/jobs");
  revalidatePath("/recruitment/candidates");
}

export async function saveJob(data: JobInput, id?: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = jobSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Fill in the title, department, location and type" };
  try {
    if (id) await api.patch<unknown>(`/recruitment/jobs/${encodeURIComponent(id)}`, parsed.data);
    else await api.post<unknown>("/recruitment/jobs", parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the job");
  }
  refresh();
  return { ok: true };
}

export async function setJobOpen(id: string, isActive: boolean): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.patch<unknown>(`/recruitment/jobs/${encodeURIComponent(id)}`, { isActive });
  } catch (err) {
    return actionFailure(err, "Could not update the job");
  }
  refresh();
  return { ok: true };
}

export async function addCandidate(data: z.infer<typeof candidateSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = candidateSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Pick a position and enter a name and a valid email" };
  try {
    await api.post<unknown>("/recruitment/candidates", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to add candidate");
  }
  refresh();
  return { ok: true };
}

export async function updateCandidateStage(
  candidateId: string,
  stage: CandidateStage,
): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.patch<unknown>(`/recruitment/candidates/${encodeURIComponent(candidateId)}/stage`, { stage });
  } catch (err) {
    return actionFailure(err, "Failed to update stage");
  }
  refresh();
  return { ok: true };
}
