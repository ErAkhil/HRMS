"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";
import type { DeclarationFilters, DeclarationsPage, Form16, TaxPeopleFilters, TaxPerson, TaxRegime } from "./tax-types";

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export async function getDeclarations(filters: DeclarationFilters): Promise<DeclarationsPage> {
  await requireRole(...HR);
  const params = new URLSearchParams({ fy: String(filters.fy), page: String(filters.page ?? 1) });
  if (filters.status) params.set("status", filters.status);
  if (filters.search) params.set("search", filters.search);
  return api.get<DeclarationsPage>(`/tax/declarations?${params}`);
}

const reviewSchema = z.object({
  status: z.enum(["APPROVED", "REJECTED"]),
  approvedAmount: z.number().min(0, "The approved amount cannot be negative").max(100_000_000).optional(),
  reviewNote: z.string().trim().max(500).optional(),
});

export async function reviewDeclaration(id: string, data: z.infer<typeof reviewSchema>): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = reviewSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid review" };
  try {
    await api.patch<unknown>(`/tax/declarations/${encodeURIComponent(id)}/review`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the review");
  }
  revalidatePath("/payroll/declarations");
  revalidatePath("/payroll/tax-people");
  return { ok: true };
}

export async function getTaxPeople(filters: TaxPeopleFilters): Promise<Page<TaxPerson>> {
  await requireRole(...HR);
  const params = new URLSearchParams({ fy: String(filters.fy), page: String(filters.page ?? 1) });
  if (filters.search) params.set("search", filters.search);
  return api.get<Page<TaxPerson>>(`/tax/employees?${params}`);
}

export async function setEmployeeRegime(employeeId: string, fy: number, regime: TaxRegime): Promise<ActionResult> {
  await requireRole(...HR);
  if (regime !== "NEW" && regime !== "OLD") return { ok: false, error: "Choose the new or the old regime" };
  try {
    await api.put<unknown>(`/tax/employees/${encodeURIComponent(employeeId)}/regime`, { fy, regime });
  } catch (err) {
    return actionFailure(err, "Could not set the regime");
  }
  revalidatePath("/payroll/tax-people");
  return { ok: true };
}

const money = (label: string) =>
  z.number({ error: `Enter ${label}` }).min(0, `${label} cannot be negative`).max(100_000_000, `${label} is too large`);

const priorSchema = z.object({
  fy: z.number().int().min(2000).max(2100),
  gross: money("Gross pay"),
  tds: money("Tax deducted"),
  pf: money("PF"),
  professionalTax: money("Professional tax"),
  note: z.string().trim().max(500).optional(),
});

export async function savePriorIncome(employeeId: string, data: z.infer<typeof priorSchema>): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = priorSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid amounts" };
  try {
    await api.put<unknown>(`/tax/employees/${encodeURIComponent(employeeId)}/prior-income`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Could not save the earlier income");
  }
  revalidatePath("/payroll/tax-people");
  return { ok: true };
}

export async function getEmployeeForm16(employeeId: string, fy: number): Promise<Form16> {
  await requireRole(...HR);
  return api.get<Form16>(`/tax/employees/${encodeURIComponent(employeeId)}/form16?fy=${fy}`);
}
