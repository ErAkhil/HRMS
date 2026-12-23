"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { api } from "@/lib/api-client";
import { refusalMessage } from "@/lib/api-refusal";
import { clientAddressHeaders } from "@/lib/client-address";
import { requireRole } from "@/lib/session";
import type { Page } from "@/lib/paging";
import { actionFailure, toActionError } from "./utils";

const API = process.env.API_URL ?? "http://localhost:3001/api/v1";

export type TalentArea =
  | "ENGINEERING" | "DESIGN" | "PRODUCT" | "HR" | "SALES" | "CUSTOMER_SUCCESS" | "MARKETING" | "MANAGEMENT" | "OTHER";
export type TalentStatus = "NEW" | "REVIEWED" | "CONTACTED" | "ARCHIVED";

export type TalentIntroduction = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  area: TalentArea;
  roleTitle: string | null;
  experienceYears: number | null;
  location: string | null;
  linkedinUrl: string | null;
  portfolioUrl: string | null;
  intro: string;
  status: TalentStatus;
  note: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TalentPage = Page<TalentIntroduction> & { counts: Record<TalentStatus, number> };
export type TalentFilters = { page?: number; status?: TalentStatus; area?: TalentArea; search?: string };
export type ActionResult = { ok: true } | { ok: false; error: string };

const AREAS = ["ENGINEERING", "DESIGN", "PRODUCT", "HR", "SALES", "CUSTOMER_SUCCESS", "MARKETING", "MANAGEMENT", "OTHER"] as const;
const STATUSES = ["NEW", "REVIEWED", "CONTACTED", "ARCHIVED"] as const;

const optionalText = (max: number) => z.string().trim().max(max).optional().transform((v) => v || undefined);
const optionalUrl = z
  .string()
  .trim()
  .max(300)
  .optional()
  .transform((v) => v || undefined)
  .refine((v) => v === undefined || /^https?:\/\/\S+$/i.test(v), "Links must start with http:// or https://");

const introductionSchema = z.object({
  name: z.string().trim().min(2, "Please enter your name").max(100),
  email: z.string().trim().toLowerCase().email("Please enter a valid email").max(200),
  phone: optionalText(30),
  area: z.enum(AREAS, "Please choose an area"),
  roleTitle: optionalText(100),
  experienceYears: z.number().int().min(0).max(60).optional(),
  location: optionalText(100),
  linkedinUrl: optionalUrl,
  portfolioUrl: optionalUrl,
  intro: z.string().trim().min(50, "Please write at least 50 characters about yourself").max(2000, "Please keep it under 2000 characters"),
  consent: z.literal(true, "Please agree so we can keep your introduction on file"),
  website: z.string().max(500).optional(),
});

export type IntroductionInput = z.input<typeof introductionSchema>;

/** Signed out by design: anyone may introduce themselves from the careers page. */
export async function submitIntroduction(data: IntroductionInput): Promise<ActionResult> {
  const parsed = introductionSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const failed = "Something went wrong. Please try again.";
  try {
    const res = await fetch(`${API}/careers/introductions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(await clientAddressHeaders()) },
      body: JSON.stringify(parsed.data),
      cache: "no-store",
    });
    if (res.ok) return { ok: true };
    if (res.status === 429) return { ok: false, error: "You've sent a few introductions already. Please try again later." };
    return { ok: false, error: await refusalMessage(res, failed) };
  } catch {
    // Only the network can fail here, and "fetch failed" means nothing to a visitor.
    return { ok: false, error: failed };
  }
}

export async function getTalentIntroductions(filters: TalentFilters): Promise<TalentPage> {
  await requireRole("SUPER_ADMIN");
  const qs = new URLSearchParams();
  if (filters.page && filters.page > 1) qs.set("page", String(filters.page));
  if (filters.status) qs.set("status", filters.status);
  if (filters.area) qs.set("area", filters.area);
  if (filters.search) qs.set("search", filters.search);
  try {
    return await api.get<TalentPage>(`/careers/introductions${qs.size ? `?${qs}` : ""}`);
  } catch (err) {
    throw toActionError(err);
  }
}

export async function getTalentIntroduction(id: string): Promise<TalentIntroduction | null> {
  await requireRole("SUPER_ADMIN");
  try {
    return await api.get<TalentIntroduction>(`/careers/introductions/${encodeURIComponent(id)}`);
  } catch {
    return null;
  }
}

const updateSchema = z.object({
  status: z.enum(STATUSES).optional(),
  note: z.string().max(2000).optional(),
});

export async function updateTalentIntroduction(id: string, data: z.input<typeof updateSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN");
  const parsed = updateSchema.safeParse(data);
  if (!parsed.success || !id) return { ok: false, error: "Invalid data" };
  try {
    await api.patch<TalentIntroduction>(`/careers/introductions/${encodeURIComponent(id)}`, parsed.data);
    revalidatePath("/admin/talent");
    return { ok: true };
  } catch (err) {
    return actionFailure(err, "Could not save the changes");
  }
}

/** Permanent, so someone who asks to be forgotten really is; the audit log keeps only a masked name and email. */
export async function deleteTalentIntroduction(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN");
  if (!id) return { ok: false, error: "Invalid data" };
  try {
    await api.delete<unknown>(`/careers/introductions/${encodeURIComponent(id)}`);
    revalidatePath("/admin/talent");
    return { ok: true };
  } catch (err) {
    return actionFailure(err, "Could not delete the introduction");
  }
}
