"use server";

import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import { toActionError } from "./utils";

export type ActionResult = { ok: true } | { ok: false; error: string };

export type AttendanceSettings = {
  requireLocation: boolean;
  minHours: number;
  /** PRO and above: comp-off, corrections, On Duty, punctuality flags. */
  advanced: boolean;
  compOffFullDayMinutes: number;
  compOffHalfDayMinutes: number;
  compOffValidDays: number;
  timezone: string;
};

export type WorkSchedule = {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  lateGraceMinutes: number;
  earlyGraceMinutes: number;
  isDefault: boolean;
  employeeCount: number;
};

export type ScheduleFallback = Omit<WorkSchedule, "id" | "isDefault" | "employeeCount">;
export type ScheduleEmployee = { id: string; firstName: string; lastName: string; title: string; workScheduleId: string | null; department: { name: string } | null };
export type CompOffCredit = { id: string; date: string; days: number; workedMinutes: number; expiresOn: string | null; revoked: boolean };

/** Lets the sign-out redirect of an expired session through instead of turning it into a message. */
function message(err: unknown, fallback: string) {
  unstable_rethrow(err);
  return err instanceof Error ? err.message : fallback;
}

function refresh() {
  revalidatePath("/attendance");
  revalidatePath("/attendance/schedules");
  revalidatePath("/dashboard");
}

export async function getAttendanceSettings(): Promise<AttendanceSettings> {
  await requireAuth();
  try {
    return await api.get<AttendanceSettings>("/attendance/settings");
  } catch (err) {
    throw toActionError(err);
  }
}

const settingsSchema = z.object({
  requireLocation: z.boolean().optional(),
  minHours: z.number().min(0).max(12).optional(),
  compOffFullDayMinutes: z.number().int().min(60).max(1440).optional(),
  compOffHalfDayMinutes: z.number().int().min(0).max(1440).optional(),
  compOffValidDays: z.number().int().min(0).max(730).optional(),
});

export async function updateAttendanceSettings(data: z.infer<typeof settingsSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = settingsSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Check the values: hours 0–12, full day 60–1440 min, validity 0–730 days" };
  try {
    await api.patch<unknown>("/attendance/settings", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save attendance rules") };
  }
  refresh();
  return { ok: true };
}

export async function getWorkSchedules(): Promise<{ fallback: ScheduleFallback | null; schedules: WorkSchedule[] }> {
  await requireAuth();
  try {
    return await api.get<{ fallback: ScheduleFallback | null; schedules: WorkSchedule[] }>("/attendance/schedules");
  } catch (err) {
    throw toActionError(err);
  }
}

export async function getScheduleEmployees(): Promise<ScheduleEmployee[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    return await api.get<ScheduleEmployee[]>("/attendance/schedules/employees");
  } catch (err) {
    throw toActionError(err);
  }
}

const hhmm = z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/);
const scheduleSchema = z.object({
  name: z.string().trim().min(1).max(60),
  startTime: hhmm,
  endTime: hhmm,
  breakMinutes: z.number().int().min(0).max(600),
  lateGraceMinutes: z.number().int().min(0).max(240),
  earlyGraceMinutes: z.number().int().min(0).max(240),
  isDefault: z.boolean().optional(),
});
export type ScheduleInput = z.infer<typeof scheduleSchema>;

export async function saveWorkSchedule(data: ScheduleInput, id?: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = scheduleSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a name, times as HH:MM and minutes within range" };
  try {
    if (id) await api.put<unknown>(`/attendance/schedules/${encodeURIComponent(id)}`, parsed.data);
    else await api.post<unknown>("/attendance/schedules", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Could not save the schedule") };
  }
  refresh();
  return { ok: true };
}

export async function deleteWorkSchedule(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/attendance/schedules/${encodeURIComponent(id)}`);
  } catch (err) {
    return { ok: false, error: message(err, "Could not delete the schedule") };
  }
  refresh();
  return { ok: true };
}

export async function assignWorkSchedule(scheduleId: string | null, employeeIds: string[]): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const parsed = z.array(z.string().min(1)).min(1).max(1000).safeParse(employeeIds);
  if (!parsed.success) return { ok: false, error: "Pick at least one employee" };
  try {
    await api.post<unknown>("/attendance/schedules/assign", { scheduleId, employeeIds: parsed.data });
  } catch (err) {
    return { ok: false, error: message(err, "Could not assign the schedule") };
  }
  refresh();
  return { ok: true };
}

export async function getCompOffs(employeeId?: string): Promise<CompOffCredit[]> {
  await requireAuth();
  try {
    return await api.get<CompOffCredit[]>(`/attendance/comp-offs${employeeId ? `?employeeId=${encodeURIComponent(employeeId)}` : ""}`);
  } catch (err) {
    throw toActionError(err);
  }
}

export async function setCompOffRevoked(id: string, revoked: boolean): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.post<unknown>(`/attendance/comp-offs/${encodeURIComponent(id)}/${revoked ? "revoke" : "restore"}`, {});
  } catch (err) {
    return { ok: false, error: message(err, "Could not update the comp-off") };
  }
  revalidatePath("/attendance/corrections");
  revalidatePath("/leave");
  return { ok: true };
}
