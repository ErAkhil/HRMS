"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;

export type PayrollSettings = {
  pfFullBasic: boolean;
  pfWageCeiling: number;
  esiEnabled: boolean;
  esiWageCeiling: number;
  /** null keeps the default structure (basic = gross / 1.5). */
  basicPercent: number | null;
  hraPercent: number;
  /** MM-DD */
  regimeCutoff: string;
  /** The company's TAN and PAN, needed on TDS returns; null when not set. */
  tan: string | null;
  pan: string | null;
};

export type OfficeLocationTax = {
  id: string;
  name: string;
  address: string;
  isActive: boolean;
  state: string | null;
  ptMonthly: number;
  ptFebruary: number | null;
};

export async function getPayrollSettings(): Promise<PayrollSettings> {
  await requireRole(...HR);
  return api.get<PayrollSettings>("/payroll/settings");
}

const settingsSchema = z.object({
  pfFullBasic: z.boolean(),
  pfWageCeiling: z.number().int("Use whole rupees for the PF ceiling").min(1, "The PF ceiling must be above 0").max(1_000_000),
  esiEnabled: z.boolean(),
  esiWageCeiling: z.number().int("Use whole rupees for the ESI ceiling").min(1, "The ESI ceiling must be above 0").max(1_000_000),
  basicPercent: z.number().int().min(50, "Basic must be at least 50% of pay").max(90, "Basic can be at most 90% of pay").nullable(),
  hraPercent: z.number().int().min(0, "HRA cannot be negative").max(100, "HRA can be at most 100% of basic"),
  regimeCutoff: z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, "Pick a cut-off day"),
  tan: z.string().regex(/^[A-Z]{4}\d{5}[A-Z]$/, "A TAN is 4 letters, 5 digits and a letter, like DELA12345B").nullable(),
  pan: z.string().regex(/^[A-Z]{5}\d{4}[A-Z]$/, "A PAN is 5 letters, 4 digits and a letter, like AAACM1234A").nullable(),
});

export async function savePayrollSettings(data: PayrollSettings): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = settingsSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid settings" };
  try {
    // Blank clears the number; the API turns "" into null.
    await api.patch<unknown>("/payroll/settings", { ...parsed.data, tan: parsed.data.tan ?? "", pan: parsed.data.pan ?? "" });
  } catch (err) {
    return actionFailure(err, "Could not save the payroll settings");
  }
  revalidatePath("/payroll/settings");
  return { ok: true };
}

export async function getOfficeLocations(): Promise<OfficeLocationTax[]> {
  await requireRole(...HR);
  return api.get<OfficeLocationTax[]>("/attendance/office-locations");
}

const officeTaxSchema = z.object({
  state: z.string().trim().max(60).nullable(),
  ptMonthly: z.number().min(0, "Professional tax cannot be negative").max(10_000),
  ptFebruary: z.number().min(0, "Professional tax cannot be negative").max(10_000).nullable(),
});

export async function saveOfficeLocationTax(id: string, data: z.infer<typeof officeTaxSchema>): Promise<ActionResult> {
  await requireRole(...HR);
  const parsed = officeTaxSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid amounts" };
  try {
    await api.patch<unknown>(`/attendance/office-locations/${encodeURIComponent(id)}`, {
      ...parsed.data,
      state: parsed.data.state || null,
    });
  } catch (err) {
    return actionFailure(err, "Could not save the office's professional tax");
  }
  revalidatePath("/payroll/settings");
  return { ok: true };
}
