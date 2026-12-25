"use server";

import { requireRole } from "@/lib/session";
import { revalidatePath } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { SeatWarning } from "@/lib/actions/employees";

export type UserRole = "SUPER_ADMIN" | "HR_ADMIN" | "MANAGER" | "EMPLOYEE";
type ActionResult = { ok: true } | { ok: false; error: string };

function failure(err: unknown, message: string): { ok: false; error: string } {
  unstable_rethrow(err);
  return { ok: false, error: err instanceof Error ? err.message : message };
}

export type OrgUser = {
  id: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  isOwner: boolean;
  createdAt: string;
  lastLoginAt: string | null;
  name: string;
  avatarUrl: string | null;
  department: string;
  title: string;
  employeeId: string | null;
  managerId: string | null;
  /** Active people who report to this person. */
  activeReports: number;
};

export type Workflow = {
  id: string;
  name: string;
  description: string | null;
  trigger: string;
  isEnabled: boolean;
  runsCount: number;
  lastRunAt: string | null;
  createdAt: string;
};

export type SecuritySettings = {
  org: {
    id: string;
    name: string;
    plan: string;
  };
  userCount: number;
  activeCount: number;
  recentLogins: Array<{
    email: string;
    role: UserRole;
    lastLoginAt: string | null;
  }>;
};

export type UserFilters = { page?: number; search?: string; role?: UserRole };

export type UserPage = Page<OrgUser> & { userCount: number };

/** One page of the company's accounts; `userCount` counts every account, whatever the filters. */
export async function getOrgUsers(filters: UserFilters = {}): Promise<UserPage> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  const params = new URLSearchParams();
  if (filters.page && filters.page > 1) params.set("page", String(filters.page));
  if (filters.search) params.set("search", filters.search);
  if (filters.role) params.set("role", filters.role);
  const query = params.toString();
  return api.get<UserPage>(`/admin/users${query ? `?${query}` : ""}`);
}

const updateRoleSchema = z.object({
  userId: z.string(),
  role: z.enum(["SUPER_ADMIN", "HR_ADMIN", "MANAGER", "EMPLOYEE"]),
});

export async function updateUserRole(data: z.infer<typeof updateRoleSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = updateRoleSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Invalid data" };

  try {
    await api.patch<unknown>("/admin/users/role", parsed.data);
  } catch (err) {
    return failure(err, "Could not update the role");
  }
  revalidatePath("/admin/users");
  return { ok: true };
}

export type ToggleResult = {
  isActive: boolean;
  reassigned: number;
  newManagerId: string | null;
  seatWarning: SeatWarning | null;
};

/**
 * Sets a login on or off; `isActive` is the state wanted. When switching off, `reassignTo` says where the person's active reports go: an
 * employee id, null for no manager, or left out for their own manager (no manager if they have none).
 */
export async function setUserActive(
  userId: string,
  isActive: boolean,
  reassignTo?: string | null,
): Promise<({ ok: true } & ToggleResult) | { ok: false; error: string }> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  if (reassignTo && !/^[\w-]{1,64}$/.test(reassignTo)) return { ok: false, error: "Invalid manager" };
  try {
    const result = await api.patch<ToggleResult>(`/admin/users/${userId}/toggle-active`, { isActive, ...(reassignTo !== undefined && { reassignTo }) });
    revalidatePath("/admin/users");
    return { ok: true, ...result };
  } catch (err) {
    return failure(err, "Could not update the user");
  }
}

export async function getWorkflows(): Promise<Workflow[]> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<Workflow[]>("/admin/workflows");
}

const createWorkflowSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  trigger: z.string().min(2),
});

export async function createWorkflow(data: z.infer<typeof createWorkflowSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = createWorkflowSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Give the workflow a name and a trigger." };

  try {
    await api.post<unknown>("/admin/workflows", parsed.data);
  } catch (err) {
    return failure(err, "Could not create the workflow");
  }
  revalidatePath("/admin/workflows");
  return { ok: true };
}

export async function toggleWorkflow(workflowId: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.patch<unknown>(`/admin/workflows/${encodeURIComponent(workflowId)}/toggle`);
  } catch (err) {
    return failure(err, "Could not switch the workflow");
  }
  revalidatePath("/admin/workflows");
  return { ok: true };
}

export async function getSecuritySettings(): Promise<SecuritySettings> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  return api.get<SecuritySettings>("/admin/security");
}
