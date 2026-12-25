"use server";

import { requireAuth } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type SerializedTask = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  dueDate: string | null;
  project: { name: string } | null;
  assignee: { firstName: string; lastName: string; avatarUrl: string | null } | null;
  assigneeId: string | null;
  projectId: string | null;
};

/** Someone the caller may give a task to. */
export type TaskAssignee = { id: string; name: string };

export type SerializedProject = {
  id: string;
  name: string;
  description: string | null;
  status: string;
  startDate: string | null;
  dueDate: string | null;
  totalTasks: number;
  doneTasks: number;
  progress: number;
};

const taskSchema = z.object({
  title: z.string().trim().min(1),
  description: z.string().optional(),
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]).default("MEDIUM"),
  status: z.enum(["TODO", "IN_PROGRESS", "IN_REVIEW", "DONE"]).optional(),
  dueDate: z.string().optional(),
  assigneeId: z.string().optional(),
  projectId: z.string().optional(),
});

const projectSchema = z.object({
  name: z.string().trim().min(1),
  description: z.string().optional(),
  startDate: z.string().optional(),
  dueDate: z.string().optional(),
});

export async function getMyTasks(): Promise<SerializedTask[]> {
  await requireAuth();
  return api.get<SerializedTask[]>("/tasks/my");
}

export async function getOrgTasks(): Promise<SerializedTask[]> {
  await requireAuth();
  return api.get<SerializedTask[]>("/tasks");
}

export async function getProjects(): Promise<SerializedProject[]> {
  await requireAuth();
  return api.get<SerializedProject[]>("/tasks/projects");
}

/** Active people within the caller's reach: HR everyone, a manager themselves and their reports, an employee themselves. */
export async function getTaskAssignees(): Promise<TaskAssignee[]> {
  await requireAuth();
  return api.get<TaskAssignee[]>("/tasks/assignees");
}

export type TeamMember = { id: string; name: string; avatarUrl: string | null; tasks: number; done: number };
/** The busiest few people, with how many are on the team and how many have tasks at all. */
export type TeamWorkload = { members: TeamMember[]; teamSize: number; withTasks: number };

export async function getTeamTaskWorkload(): Promise<TeamWorkload> {
  await requireAuth();
  return api.get<TeamWorkload>("/tasks/workload");
}

export async function createTask(data: z.infer<typeof taskSchema>): Promise<ActionResult> {
  await requireAuth();

  const parsed = taskSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a task title" };

  try {
    await api.post<unknown>("/tasks", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to create task");
  }
  revalidatePath("/tasks");
  return { ok: true };
}

export async function updateTaskStatus(taskId: string, status: "TODO" | "IN_PROGRESS" | "IN_REVIEW" | "DONE"): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.patch<unknown>(`/tasks/${taskId}/status`, { status });
  } catch (err) {
    return actionFailure(err, "Failed to update task status");
  }
  revalidatePath("/tasks");
  revalidatePath("/tasks/kanban");
  return { ok: true };
}

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).optional(),
  priority: z.enum(["HIGH", "MEDIUM", "LOW"]).optional(),
  description: z.string().optional(),
  /** null clears it. */
  dueDate: z.string().nullable().optional(),
  /** null unassigns or takes it out of its project; only managers and HR may change these. */
  assigneeId: z.string().nullable().optional(),
  projectId: z.string().nullable().optional(),
});

export async function updateTask(taskId: string, data: z.infer<typeof updateTaskSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = updateTaskSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a task title" };
  try {
    await api.patch<unknown>(`/tasks/${taskId}`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to update task");
  }
  revalidatePath("/tasks");
  revalidatePath("/tasks/kanban");
  return { ok: true };
}

export async function deleteTask(taskId: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/tasks/${taskId}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete task");
  }
  revalidatePath("/tasks");
  revalidatePath("/tasks/kanban");
  return { ok: true };
}

const projectUpdateSchema = projectSchema.partial().extend({
  status: z.enum(["ACTIVE", "ON_HOLD", "COMPLETED", "CANCELLED"]).optional(),
});

export async function updateProject(projectId: string, data: z.infer<typeof projectUpdateSchema>): Promise<ActionResult> {
  await requireAuth();
  const parsed = projectUpdateSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Check the project details" };
  try {
    await api.patch<unknown>(`/tasks/projects/${encodeURIComponent(projectId)}`, parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to update project");
  }
  revalidatePath("/tasks/projects");
  revalidatePath("/tasks");
  return { ok: true };
}

export async function deleteProject(projectId: string): Promise<ActionResult> {
  await requireAuth();
  try {
    await api.delete<unknown>(`/tasks/projects/${encodeURIComponent(projectId)}`);
  } catch (err) {
    return actionFailure(err, "Failed to delete project");
  }
  revalidatePath("/tasks/projects");
  return { ok: true };
}

export async function createProject(data: z.infer<typeof projectSchema>): Promise<ActionResult> {
  await requireAuth();

  const parsed = projectSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Enter a project name" };

  try {
    await api.post<unknown>("/tasks/projects", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to create project");
  }
  revalidatePath("/tasks/projects");
  return { ok: true };
}
