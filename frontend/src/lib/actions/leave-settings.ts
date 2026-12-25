"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { LEAVE_TYPES, type LeaveTypeKey } from "@/lib/leave-format";
import { toActionError } from "./utils";

export type LeavePolicy = {
  leaveType: LeaveTypeKey;
  label: string;
  allowance: number;
  unlimited: boolean;
  paid: boolean;
  requiresApproval: boolean;
  active: boolean;
  accrual: "YEARLY" | "MONTHLY";
  prorate: boolean;
  carryForwardMax: number;
};

export type LeaveSettings = {
  /** PRO and above: accrual, proration and carry-forward apply. */
  advanced: boolean;
  leaveBackdateDays: number;
  leaveAheadDays: number;
  policies: LeavePolicy[];
};

export type Holiday = { id: string; date: string; name: string; optional: boolean };
export type SettingsResult = { ok: true } | { ok: false; error: string };

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}

export async function getLeaveSettings(): Promise<LeaveSettings> {
  await requireAuth();
  try {
    return await api.get<LeaveSettings>("/leave/policies");
  } catch (err) {
    throw toActionError(err);
  }
}

const halfDays = z.number().min(0).max(366).refine((n) => Number.isInteger(n * 2), "Use whole or half days");

const policySchema = z.object({
  allowance: halfDays.optional(),
  unlimited: z.boolean().optional(),
  paid: z.boolean().optional(),
  requiresApproval: z.boolean().optional(),
  active: z.boolean().optional(),
  accrual: z.enum(["YEARLY", "MONTHLY"]).optional(),
  prorate: z.boolean().optional(),
  carryForwardMax: halfDays.optional(),
});

export async function updateLeavePolicy(type: LeaveTypeKey, data: z.infer<typeof policySchema>): Promise<SettingsResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsedType = z.enum(LEAVE_TYPES).safeParse(type);
  const parsed = policySchema.safeParse(data);
  if (!parsedType.success || !parsed.success) return { ok: false, error: "Allowances must be 0–366 in whole or half days" };
  try {
    await api.put<unknown>(`/leave/policies/${parsedType.data}`, parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the policy") };
  }
  revalidatePath("/leave/policies");
  revalidatePath("/leave");
  return { ok: true };
}

const windowSchema = z.object({
  leaveBackdateDays: z.number().int().min(0).max(365),
  leaveAheadDays: z.number().int().min(0).max(730),
});

export async function updateLeaveWindow(data: z.infer<typeof windowSchema>): Promise<SettingsResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = windowSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Days back must be 0–365 and days ahead 0–730" };
  try {
    await api.patch<unknown>("/leave/window", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the booking window") };
  }
  revalidatePath("/leave/policies");
  return { ok: true };
}

export async function getHolidays(year: number): Promise<Holiday[]> {
  await requireAuth();
  try {
    return await api.get<Holiday[]>(`/leave/holidays?year=${encodeURIComponent(String(year))}`);
  } catch (err) {
    throw toActionError(err);
  }
}

const holidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  name: z.string().trim().min(2).max(100),
  optional: z.boolean(),
});

export async function saveHoliday(data: z.infer<typeof holidaySchema>, id?: string): Promise<{ ok: true; note: string | null } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = holidaySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a date and a name of at least 2 characters" };
  let answer: { note?: string | null } | null;
  try {
    answer = id
      ? await api.patch<{ note?: string | null } | null>(`/leave/holidays/${encodeURIComponent(id)}`, parsed.data)
      : await api.post<{ note?: string | null } | null>("/leave/holidays", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the holiday") };
  }
  revalidatePath("/leave/holidays");
  revalidatePath("/leave");
  return { ok: true, note: answer?.note ?? null };
}

/** `note` explains what removing a past holiday doesn't redo (no automatic absences for that day). */
export async function deleteHoliday(id: string): Promise<{ ok: true; note: string | null } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  let answer: { note?: string | null } | null;
  try {
    answer = await api.delete<{ note?: string | null } | null>(`/leave/holidays/${encodeURIComponent(id)}`);
  } catch (err) {
    return { ok: false, error: message(err, "Could not delete the holiday") };
  }
  revalidatePath("/leave/holidays");
  revalidatePath("/leave");
  return { ok: true, note: answer?.note ?? null };
}
