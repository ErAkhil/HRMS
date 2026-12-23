"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const deptSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name too long"),
  description: z.string().max(500, "Description too long").optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/, "Invalid color")
    .default("#6366F1"),
  headId: z.string().optional(),
});

export type DepartmentRow = {
  id: string;
  name: string;
  description: string | null;
  color: string;
  headId: string | null;
  head: {
    id: string;
    firstName: string;
    lastName: string;
    title: string;
    avatarUrl: string | null;
  } | null;
  employeeCount: number;
  sampleEmployees: { id: string; firstName: string; lastName: string; avatarUrl: string | null }[];
  createdAt: string;
};

export async function getDepartments(): Promise<DepartmentRow[]> {
  await requireAuth();
  return api.get<DepartmentRow[]>("/departments");
}

export async function getDepartmentWithEmployees(departmentId: string) {
  await requireAuth();
  return api.get<unknown>(`/departments/${departmentId}`);
}

export async function createDepartment(data: z.infer<typeof deptSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = deptSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  try {
    await api.post<unknown>("/departments", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to create department");
  }
  revalidatePath("/employees/departments");
  revalidatePath("/employees");
  return { ok: true };
}

export async function updateDepartment(id: string, data: z.infer<typeof deptSchema>): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const parsed = deptSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  try {
    await api.patch<unknown>(`/departments/${id}`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to update department");
  }
  revalidatePath("/employees/departments");
  revalidatePath("/employees");
  return { ok: true };
}

export async function deleteDepartment(id: string): Promise<ActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN");
  try {
    await api.delete<unknown>(`/departments/${id}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete department");
  }
  revalidatePath("/employees/departments");
  revalidatePath("/employees");
  return { ok: true };
}
