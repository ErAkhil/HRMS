"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";
import type { ActionResult } from "./attendance-setup";

type Person = { id: string; firstName: string; lastName: string; avatarUrl: string | null; title: string };

export type Correction = {
  id: string;
  date: string;
  checkIn: string;
  checkOut: string;
  breakMinutes: number;
  reason: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
  employee: Person;
};

export type AbsenceRow = { id: string; date: string; status: "ABSENT" | "ON_DUTY"; notes: string | null; employee: Person };

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}

function refresh() {
  revalidatePath("/attendance");
  revalidatePath("/attendance/corrections");
  revalidatePath("/attendance/absences");
}

export async function getCorrections(scope: "mine" | "team"): Promise<Correction[]> {
  await requireAuth();
  try {
    return await api.get<Correction[]>(`/attendance/corrections?scope=${scope}`);
  } catch (err) {
    throw toActionError(err);
  }
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);
const correctionSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkIn: hhmm,
  checkOut: hhmm,
  breakMinutes: z.number().int().min(0).max(600),
  reason: z.string().trim().min(5).max(500),
});

export async function requestCorrection(data: z.infer<typeof correctionSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = correctionSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Pick a date, both times, and a reason of at least 5 characters" };
  try {
    await api.post<unknown>("/attendance/corrections", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not send the request") };
  }
  refresh();
  return { ok: true };
}

export async function decideCorrection(id: string, approve: boolean, note?: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const parsed = z.string().max(500).optional().safeParse(note);
  if (!parsed.success) return { ok: false, error: "Keep the note under 500 characters" };
  try {
    await api.post<unknown>(`/attendance/corrections/${encodeURIComponent(id)}/${approve ? "approve" : "reject"}`, { note: parsed.data || undefined });
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the decision") };
  }
  refresh();
  return { ok: true };
}

export async function cancelCorrection(id: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.post<unknown>(`/attendance/corrections/${encodeURIComponent(id)}/cancel`, {});
  } catch (err) {
    return { ok: false, error: message(err, "Could not cancel the request") };
  }
  refresh();
  return { ok: true };
}

export async function getAbsences(mine: boolean): Promise<AbsenceRow[]> {
  await requireAuth();
  try {
    return await api.get<AbsenceRow[]>(`/attendance/absences${mine ? "?mine=true" : ""}`);
  } catch (err) {
    throw toActionError(err);
  }
}

const onDutySchema = z.object({
  employeeId: z.string().min(1),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().trim().min(3).max(500),
});

export async function markOnDuty(data: z.infer<typeof onDutySchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const parsed = onDutySchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Add a short reason (at least 3 characters)" };
  try {
    await api.post<unknown>("/attendance/on-duty", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not mark On Duty") };
  }
  refresh();
  return { ok: true };
}
