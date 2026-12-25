"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const claimSchema = z.object({
  category: z.enum(["TRAVEL", "MEALS", "EQUIPMENT", "MEDICAL", "TRAINING", "OTHER"]),
  amount: z.coerce.number()
    .min(0.01, "Enter an amount of at least 0.01")
    .max(99_999_999.99, "The amount is too large")
    .refine((n) => Number(n.toFixed(2)) === n, "Use at most 2 decimals in the amount"),
  date: z.string(),
  description: z.string().min(5, "Describe the expense in at least 5 characters"),
});

export type ClaimCategory = z.infer<typeof claimSchema>["category"];
export type ClaimStatus = "PENDING" | "APPROVED" | "REJECTED";

export type Claim = {
  id: string;
  category: ClaimCategory;
  amount: number;
  date: string;
  description: string;
  status: ClaimStatus;
  employeeId: string;
  employee: { firstName: string; lastName: string; avatarUrl: string | null };
};

export type ClaimFilters = {
  page?: number;
  pageSize?: number;
  status?: ClaimStatus;
  category?: ClaimCategory;
  search?: string;
};

type StatusTotal = { count: number; amount: number };

/** Over every claim the caller can see, whatever the filters and page. */
export type ClaimSummary = { pending: StatusTotal; approved: StatusTotal; count: number };

export type ClaimsPage = Page<Claim> & { summary: ClaimSummary };

/** One page of the caller's own claims plus those of the people they manage, newest first. */
export async function getClaims(filters: ClaimFilters = {}): Promise<ClaimsPage> {
  await requireAuth();
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  if (filters.pageSize) params.set("pageSize", String(filters.pageSize));
  if (filters.status) params.set("status", filters.status);
  if (filters.category) params.set("category", filters.category);
  if (filters.search) params.set("search", filters.search);
  return api.get<ClaimsPage>(`/reimbursements?${params}`);
}

export async function submitClaim(data: z.infer<typeof claimSchema>): Promise<ActionResult> {
  await requireAuth();

  const parsed = claimSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };

  try {
    await api.post<unknown>("/reimbursements", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to submit claim");
  }
  revalidatePath("/payroll/reimbursements");
  return { ok: true };
}

export async function approveClaim(claimId: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    await api.patch<unknown>(`/reimbursements/${claimId}/approve`);
  } catch (err) {
    return actionFailure(err, "Failed to approve claim");
  }
  revalidatePath("/payroll/reimbursements");
  return { ok: true };
}

export async function rejectClaim(claimId: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    await api.patch<unknown>(`/reimbursements/${claimId}/reject`);
  } catch (err) {
    return actionFailure(err, "Failed to reject claim");
  }
  revalidatePath("/payroll/reimbursements");
  return { ok: true };
}

/** The owner fixes a claim while it is still pending. */
export async function updateClaim(claimId: string, data: z.infer<typeof claimSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = claimSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  try {
    await api.patch<unknown>(`/reimbursements/${encodeURIComponent(claimId)}`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to update claim");
  }
  revalidatePath("/payroll/reimbursements");
  return { ok: true };
}

/** The owner withdraws a pending claim; it is removed. */
export async function cancelClaim(claimId: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/reimbursements/${encodeURIComponent(claimId)}`);
  } catch (err) {
    return actionFailure(err, "Failed to withdraw claim");
  }
  revalidatePath("/payroll/reimbursements");
  return { ok: true };
}
