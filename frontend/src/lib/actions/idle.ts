"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type IdleCategory = "MEETING" | "CALL" | "WORK" | "BREAK" | "AWAY" | "OTHER" | "SKIPPED";
export type IdleSource = "IDLE" | "GAP";
export type IdleConfig = { enabled: boolean; idleMinutes: number; idleAlertMinutes: number; noticeAcknowledged: boolean; exempt: boolean };
export type IdleStretch = { start: string; end: string; minutes: number };
export type IdlePeriod = { id: string; start: string; end: string; minutes: number; category: IdleCategory; reason: string | null; deducted: boolean; source: IdleSource };
export type IdleDay = { periods: IdlePeriod[]; deductedMinutes: number; workMinutes: number; skippedMinutes: number };
export type IdleTeamRow = {
  employee: { id: string; firstName: string; lastName: string; title: string; avatarUrl: string | null };
  deductedMinutes: number;
  workMinutes: number;
  skippedMinutes: number;
  periods: IdlePeriod[];
};
export type IdleTeam = { date: string; rows: IdleTeamRow[] };
export type IdleEmployee = { id: string; firstName: string; lastName: string; title: string; idleExempt: boolean; department: { name: string } | null };
export type IdleAlert = {
  id: string;
  date: string;
  type: "LONG_IDLE" | "SKIPPED";
  minutes: number;
  resolvedAt: string | null;
  employee: { id: string; firstName: string; lastName: string };
};

export type IdleResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; conflict?: boolean };

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}
const dayKey = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const iso = z.string().datetime();

export async function getIdleConfig(): Promise<IdleConfig | null> {
  await requireAuth();
  try {
    return await api.get<IdleConfig>("/attendance/idle/config");
  } catch (err) {
    unstable_rethrow(err);
    // Below PRO MAX the endpoint is plan-gated: no idle tracking for this user.
    return null;
  }
}

export async function acknowledgeIdleNotice(): Promise<IdleResult> {
  await requireAuth();
  try {
    await api.post<unknown>("/attendance/idle/notice", {});
  } catch (err) {
    return { ok: false, error: message(err, "Could not save") };
  }
  return { ok: true, data: undefined };
}

export async function sendIdleHeartbeat(mode: "system" | "limited"): Promise<IdleResult<IdleStretch | null>> {
  await requireAuth();
  if (mode !== "system" && mode !== "limited") return { ok: false, error: "Invalid mode" };
  try {
    const res = await api.post<{ gap: IdleStretch | null }>("/attendance/heartbeat", { mode });
    return { ok: true, data: res.gap };
  } catch (err) {
    return { ok: false, error: message(err, "Heartbeat failed") };
  }
}

export async function checkIdleStretch(start: string, end: string): Promise<IdleResult<IdleStretch | null>> {
  await requireAuth();
  if (!iso.safeParse(start).success || !iso.safeParse(end).success) return { ok: false, error: "Invalid time range" };
  try {
    return { ok: true, data: await api.post<IdleStretch | null>("/attendance/idle/check", { start, end }) };
  } catch (err) {
    // A null result can arrive as an empty body, which fails JSON parsing: nothing left to ask about.
    if (err instanceof SyntaxError) return { ok: true, data: null };
    return { ok: false, error: message(err, "Could not check idle time") };
  }
}

const answerSchema = z
  .object({
    start: iso,
    end: iso,
    category: z.enum(["MEETING", "CALL", "WORK", "BREAK", "AWAY", "OTHER", "SKIPPED"]),
    reason: z.string().trim().max(300).optional(),
    source: z.enum(["IDLE", "GAP"]),
  })
  .refine((v) => v.category !== "OTHER" || (v.reason ?? "").length >= 3, { message: "Add a short reason (3+ characters)" });

export async function answerIdle(data: z.infer<typeof answerSchema>): Promise<IdleResult<{ minutes: number; deducted: boolean }>> {
  await requireAuth();
  const parsed = answerSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid answer" };
  try {
    const res = await api.post<{ id: string; minutes: number; deducted: boolean }>("/attendance/idle", parsed.data);
    revalidatePath("/attendance");
    return { ok: true, data: { minutes: res.minutes, deducted: res.deducted } };
  } catch (err) {
    const msg = message(err, "Could not save your answer");
    return { ok: false, error: msg, conflict: /already/i.test(msg) };
  }
}

export async function getMyIdleDay(date?: string): Promise<IdleDay | null> {
  await requireAuth();
  const q = date && dayKey.safeParse(date).success ? `?date=${date}` : "";
  try {
    return await api.get<IdleDay>(`/attendance/idle/mine${q}`);
  } catch (err) {
    unstable_rethrow(err);
    return null;
  }
}

export async function getIdleTeam(date?: string): Promise<IdleTeam> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const q = date && dayKey.safeParse(date).success ? `?date=${date}` : "";
  try {
    return await api.get<IdleTeam>(`/attendance/idle/team${q}`);
  } catch (err) {
    throw toActionError(err);
  }
}

export async function getIdleAlerts(status: "open" | "all" = "open"): Promise<IdleAlert[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    return await api.get<IdleAlert[]>(`/attendance/idle/alerts?status=${status === "all" ? "all" : "open"}`);
  } catch (err) {
    throw toActionError(err);
  }
}

export async function resolveIdleAlert(id: string): Promise<IdleResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  if (!id) return { ok: false, error: "Missing alert" };
  try {
    await api.post<unknown>(`/attendance/idle/alerts/${encodeURIComponent(id)}/resolve`, {});
  } catch (err) {
    return { ok: false, error: message(err, "Could not resolve the alert") };
  }
  revalidatePath("/attendance/idle");
  return { ok: true, data: undefined };
}

export async function getIdleEmployees(): Promise<IdleEmployee[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<IdleEmployee[]>("/attendance/idle/employees");
  } catch (err) {
    throw toActionError(err);
  }
}

const settingsSchema = z
  .object({
    idleMinutes: z.number().int().refine((v) => v === 0 || (v >= 5 && v <= 240)),
    idleAlertMinutes: z.number().int().min(10).max(480),
  })
  .refine((v) => v.idleMinutes === 0 || v.idleAlertMinutes >= v.idleMinutes * 2);

export async function updateIdleSettings(data: z.infer<typeof settingsSchema>): Promise<IdleResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = settingsSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Idle after 0 (off) or 5–240 min; alert after 10–480 min and at least twice the idle time" };
  try {
    await api.patch<unknown>("/attendance/idle/settings", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save idle settings") };
  }
  revalidatePath("/attendance/schedules");
  return { ok: true, data: undefined };
}

export async function setIdleExempt(employeeIds: string[], exempt: boolean): Promise<IdleResult<{ updated: number }>> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = z.array(z.string().min(1)).min(1).max(1000).safeParse(employeeIds);
  if (!parsed.success) return { ok: false, error: "Pick at least one employee" };
  try {
    const res = await api.patch<{ updated: number }>("/attendance/idle/exempt", { employeeIds: parsed.data, exempt: exempt === true });
    revalidatePath("/attendance/schedules");
    return { ok: true, data: { updated: res.updated } };
  } catch (err) {
    return { ok: false, error: message(err, "Could not update exemptions") };
  }
}
