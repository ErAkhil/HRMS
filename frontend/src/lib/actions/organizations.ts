"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { api } from "@/lib/api-client";
import type { Plan } from "@/types/domain";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type Org = {
  id: string;
  name: string;
  slug: string;
  plan: Plan;
  createdAt: string;
  userCount: number;
  employeeCount: number;
  /** Nobody active can administer this company, so a super admin has to assign someone. */
  needsAdmin: boolean;
  /** It has an HR admin, but none has ever signed in: a super admin may resend the invitation or name someone else. */
  adminWaiting: boolean;
};

export type OrgFilters = { page?: number; search?: string; plan?: Plan; needsAdmin?: boolean };

export type OrgPage = {
  items: Org[];
  total: number;
  page: number;
  pageSize: number;
  /** Both counts cover every company, whatever the filters are. */
  planCounts: Record<Plan, number>;
  needsAdminCount: number;
};

export async function getOrganizations(filters: OrgFilters = {}): Promise<OrgPage> {
  await requireRole("SUPER_ADMIN");
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.search) params.set("search", filters.search);
  if (filters.plan) params.set("plan", filters.plan);
  if (filters.needsAdmin) params.set("needsAdmin", "true");
  return api.get<OrgPage>(`/organizations?${params}`);
}

/** Null when there is no such company. */
export async function getOrganization(id: string): Promise<Org | null> {
  await requireRole("SUPER_ADMIN");
  try {
    return await api.get<Org>(`/organizations/${encodeURIComponent(id)}`);
  } catch (err) {
    if (err instanceof Error && /not found/i.test(err.message)) return null;
    throw err;
  }
}

const assignAdminSchema = z.object({
  name: z.string().trim().min(2, "Enter the person's full name").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid email"),
});

export async function assignOrgAdmin(
  orgId: string,
  data: z.infer<typeof assignAdminSchema>,
): Promise<{ ok: true; created: boolean; email: string; tempPassword: string | null; invited: boolean | null; replaced: number } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN");

  const parsed = assignAdminSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  let result: { created: boolean; tempPassword: string | null; invited?: boolean | null; replaced: number };
  try {
    result = await api.post<typeof result>(`/organizations/${encodeURIComponent(orgId)}/admin`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not assign an HR admin");
  }
  revalidatePath("/admin/organizations", "layout");
  return { ok: true, created: result.created, email: parsed.data.email, tempPassword: result.tempPassword, invited: result.invited ?? null, replaced: result.replaced };
}

/** Only while no admin of the company has ever signed in. */
export async function resendAdminInvitation(orgId: string): Promise<{ ok: true; sent: number; failed: number } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN");
  try {
    const result = await api.post<{ sent: number; failed: number }>(`/organizations/${encodeURIComponent(orgId)}/admin/invitation`);
    return { ok: true, ...result };
  } catch (err) {
    return actionFailure(err, "Could not send the invitation");
  }
}

const createOrgSchema = z.object({
  name: z.string().min(2).max(100),
  slug: z
    .string()
    .min(2)
    .max(50)
    .regex(/^[a-z0-9-]+$/, "Slug must be lowercase letters, numbers, and hyphens only"),
  plan: z.enum(["BASIC", "PRO", "PRO_PLUS", "PRO_MAX"]),
  adminEmail: z.string().email(),
  adminName: z.string().min(2).max(100),
});

export async function createOrganization(data: z.infer<typeof createOrgSchema>): Promise<{ ok: true; invited: boolean } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN");

  const parsed = createOrgSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  let created: { invited: boolean };
  try {
    created = await api.post<{ invited: boolean }>("/organizations", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to create organization");
  }
  revalidatePath("/admin/organizations");
  return { ok: true, invited: created.invited };
}

const updatePlanSchema = z.object({
  orgId: z.string(),
  plan: z.enum(["BASIC", "PRO", "PRO_PLUS", "PRO_MAX"]),
});

export async function updateOrgPlan(data: z.infer<typeof updatePlanSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN");

  const parsed = updatePlanSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Choose a valid plan" };

  try {
    await api.patch<unknown>("/organizations/plan", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to update plan");
  }
  revalidatePath("/admin/organizations", "layout");
  return { ok: true };
}

export async function deleteOrganization(orgId: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN");
  try {
    await api.delete<unknown>(`/organizations/${encodeURIComponent(orgId)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete organization");
  }
  // No revalidatePath: it would reload the page of the company that was just deleted. The caller moves on instead.
  return { ok: true };
}

export async function requestOrgUpgrade(data: {
  plan: "BASIC" | "PRO" | "PRO_PLUS" | "PRO_MAX";
  note?: string;
}): Promise<{ ok: true; applied: boolean } | { ok: false; error: string }> {
  await requireAuth();
  let applied: boolean;
  try {
    ({ applied } = await api.post<{ applied: boolean }>("/organizations/upgrade-request", data));
  } catch (err) {
    return actionFailure(err, "Could not process upgrade request");
  }
  revalidatePath("/upgrade");
  revalidatePath("/admin/organizations");
  return { ok: true, applied };
}
