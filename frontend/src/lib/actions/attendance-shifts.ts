"use server";

import { api } from "@/lib/api-client";
import { requireAuth, requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import type { ShiftType } from "@/types/domain";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type ShiftDay = {
  date: string;
  dayName: string;
  label: string;
};

export type ShiftScheduleEmployee = {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  avatarUrl: string | null;
  department: { name: string } | null;
  assignments: Partial<Record<string, ShiftType>>;
};

export type WeeklyShiftSchedule = {
  weekStart: string;
  weekEnd: string;
  days: ShiftDay[];
  employees: ShiftScheduleEmployee[];
};

export async function getWeeklyShiftSchedule(startDate?: string): Promise<WeeklyShiftSchedule> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const query = startDate ? `?startDate=${encodeURIComponent(startDate)}` : "";
  return api.get<WeeklyShiftSchedule>(`/attendance/shifts/week${query}`);
}

export async function getMyWeeklyShiftSchedule(startDate?: string): Promise<WeeklyShiftSchedule> {
  await requireAuth();
  const query = startDate ? `?startDate=${encodeURIComponent(startDate)}` : "";
  return api.get<WeeklyShiftSchedule>(`/attendance/shifts/me/week${query}`);
}

export async function upsertShiftAssignment(data: {
  employeeId: string;
  date: string;
  shiftType: ShiftType;
  notes?: string;
}): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    await api.patch<unknown>("/attendance/shifts/assignment", data);
  } catch (err) {
    return actionFailure(err, "Failed to update shift");
  }
  revalidatePath("/attendance/scheduling");
  return { ok: true };
}

export async function clearShiftAssignment(data: { employeeId: string; date: string }): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    await api.post<unknown>("/attendance/shifts/assignment/clear", data);
  } catch (err) {
    return actionFailure(err, "Failed to clear shift");
  }
  revalidatePath("/attendance/scheduling");
  return { ok: true };
}

export async function bulkAssignShifts(data: {
  employeeIds: string[];
  dates: string[];
  shiftType: ShiftType;
  notes?: string;
}): Promise<{ ok: true; updated: number; skippedConflicts: number } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  let result: { updated: number; skippedConflicts: number };
  try {
    result = await api.post<typeof result>("/attendance/shifts/bulk-assignment", data);
  } catch (err) {
    return actionFailure(err, "Bulk assignment failed");
  }
  revalidatePath("/attendance/scheduling");
  return { ok: true, updated: result.updated, skippedConflicts: result.skippedConflicts };
}

export async function copyPreviousWeekSchedule(
  startDate?: string,
): Promise<{ ok: true; copied: number; skippedConflicts: number } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  let result: { copied: number; skippedConflicts: number };
  try {
    result = await api.post<typeof result>("/attendance/shifts/copy-previous-week", { startDate });
  } catch (err) {
    return actionFailure(err, "Copy previous week failed");
  }
  revalidatePath("/attendance/scheduling");
  return { ok: true, copied: result.copied, skippedConflicts: result.skippedConflicts };
}
