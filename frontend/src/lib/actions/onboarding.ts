"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { unstable_rethrow } from "next/navigation";
import { api } from "@/lib/api-client";
import { actionFailure } from "./utils";

export type OnboardingTask = {
  id: number;
  title: string;
  done: boolean;
};

export type OnboardingRecord = {
  id: string;
  employeeId: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  department: string;
  startDate: string;
  progress: number;
  pendingTasks: number;
  daysRemaining: number | null;
  status: string;
  tasks: OnboardingTask[];
  canEdit: boolean;
};

export async function getOnboardingRecords(): Promise<OnboardingRecord[]> {
  await requireAuth();
  return api.get<OnboardingRecord[]>("/onboarding");
}

export async function getOnboardingStats() {
  await requireAuth();
  return api.get<{
    inProgress: number;
    completedThisMonth: number;
    completingThisWeek: number;
  }>("/onboarding/stats");
}

export type OffboardingRecord = {
  id: string;
  name: string;
  avatarUrl: string | null;
  role: string;
  department: string;
  lastDay: string;
  /** Null for people the viewer doesn't manage; their tasks are empty too. */
  reason: string | null;
  tasks: OnboardingTask[];
  /** Assets still assigned to them, for HR to collect; empty for people the viewer doesn't manage. */
  assets: { id: string; tag: string; name: string; category: string }[];
  /** False once they have been switched off; only a scheduled exit of someone still active can be cancelled. */
  isActive: boolean;
  canEdit: boolean;
  canRemind: boolean;
};

export type OffboardingStats = {
  exitingThisMonth: number;
  assetsPending: number;
  exitInterviews: number;
  completed: number;
};

export async function getOffboardingRecords(): Promise<OffboardingRecord[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<OffboardingRecord[]>("/onboarding/offboarding");
}

export async function getOffboardingStats(): Promise<OffboardingStats> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<OffboardingStats>("/onboarding/offboarding/stats");
}

export type ActiveEmployee = { id: string; firstName: string; lastName: string; title: string };

export async function getActiveEmployees(): Promise<ActiveEmployee[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<ActiveEmployee[]>("/onboarding/offboarding/active-employees");
}

export async function getAvailableEmployees(): Promise<ActiveEmployee[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  return api.get<ActiveEmployee[]>("/onboarding/available-employees");
}

export async function initiateOffboarding(data: { employeeId: string; lastWorkingDay: string; reason?: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  if (!data.employeeId || !data.lastWorkingDay) return { ok: false, error: "Employee and last working day are required" };
  try {
    await api.post<unknown>("/onboarding/offboarding", data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not start offboarding" };
  }
  revalidatePath("/onboarding/offboarding");
  return { ok: true };
}

/** Withdraws a scheduled exit: the person stays, and the exit checklist is cleared. */
export async function cancelOffboarding(employeeId: string): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/onboarding/offboarding/${encodeURIComponent(employeeId)}`);
  } catch (err) {
    return actionFailure(err, "Could not cancel the exit");
  }
  revalidatePath("/onboarding/offboarding");
  return { ok: true };
}

export async function toggleExitTask(
  employeeId: string,
  taskId: number,
  done: boolean,
): Promise<{ ok: true; tasks: OnboardingTask[] } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    const { tasks } = await api.patch<{ tasks: OnboardingTask[] }>(
      `/onboarding/offboarding/${encodeURIComponent(employeeId)}/tasks/${taskId}`,
      { done },
    );
    revalidatePath("/onboarding/offboarding");
    return { ok: true, tasks };
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not update the exit task" };
  }
}

export async function sendOffboardingReminder(
  employeeId: string,
): Promise<{ ok: true; sent: boolean; name: string } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    const { success, name } = await api.post<{ success: boolean; name: string }>(`/onboarding/offboarding/${employeeId}/remind`, {});
    return { ok: true, sent: success, name };
  } catch (err) {
    return actionFailure(err, "Failed to send reminder");
  }
}

const createOnboardingSchema = z.object({
  employeeId: z.string(),
  startDate: z.string(),
  dueDate: z.string().optional(),
});

export async function createOnboarding(data: z.infer<typeof createOnboardingSchema>): Promise<{ ok: true } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");

  const parsed = createOnboardingSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Invalid data" };

  try {
    await api.post<unknown>("/onboarding", parsed.data);
  } catch (err) {
    unstable_rethrow(err);
    return { ok: false, error: err instanceof Error ? err.message : "Could not start onboarding" };
  }
  revalidatePath("/onboarding");
  return { ok: true };
}

type OnboardingProgress = { id: string; tasks: OnboardingTask[]; progress: number; pending: number; status: string };

export async function toggleOnboardingTask(
  recordId: string,
  taskId: number,
  done: boolean,
): Promise<{ ok: true; record: OnboardingProgress } | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  try {
    const record = await api.patch<OnboardingProgress>(`/onboarding/${recordId}/tasks/${taskId}`, { done });
    revalidatePath("/onboarding");
    return { ok: true, record };
  } catch (err) {
    return actionFailure(err, "Failed to update checklist task");
  }
}
