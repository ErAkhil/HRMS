"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

export type TimesheetStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export type TimesheetEntry = {
  id: string;
  date: string;
  projectId: string | null;
  project: { id: string; name: string } | null;
  taskId: string | null;
  task: { id: string; title: string } | null;
  minutes: number;
  billable: boolean;
  note: string | null;
};

export type TimesheetWeek = {
  id: string | null;
  employeeId: string;
  employeeName: string;
  weekStart: string;
  days: string[];
  today: string;
  status: TimesheetStatus;
  editable: boolean;
  submittedAt: string | null;
  decidedAt: string | null;
  decisionNote: string | null;
  entries: TimesheetEntry[];
  dayTotals: number[];
  totalMinutes: number;
  billableMinutes: number;
  /** From attendance; null where the day has no clocked hours. */
  clockedMinutes: (number | null)[];
};

export type TimesheetOptions = {
  projects: { id: string; name: string }[];
  tasks: { id: string; title: string; projectId: string | null }[];
};

export type ApprovalItem = {
  id: string;
  employeeId: string;
  employeeName: string;
  weekStart: string;
  status: TimesheetStatus;
  submittedAt: string | null;
  decisionNote: string | null;
  minutes: number;
  billableMinutes: number;
};

export type HoursTotal = { minutes: number; billableMinutes: number };

export type TimesheetReport = {
  from: string;
  to: string;
  statuses: TimesheetStatus[];
  total: HoursTotal;
  byProject: (HoursTotal & { projectId: string | null; name: string })[];
  byPerson: (HoursTotal & { employeeId: string; name: string })[];
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date");

const rowSchema = z.object({
  projectId: z.string().max(40).nullable(),
  taskId: z.string().max(40).nullable(),
  billable: z.boolean(),
  note: z.string().max(500, "Keep notes under 500 characters").nullable(),
  minutes: z.array(z.number().int().min(0).max(1440)).length(7),
});

export type TimesheetRowInput = z.infer<typeof rowSchema>;

const APPROVERS = ["SUPER_ADMIN", "HR_ADMIN", "MANAGER"] as const;

export async function getMyWeek(week?: string): Promise<TimesheetWeek> {
  await requireAuth();
  const query = week && day.safeParse(week).success ? `?week=${week}` : "";
  return api.get<TimesheetWeek>(`/timesheets/me${query}`);
}

export async function getTimesheetOptions(): Promise<TimesheetOptions> {
  await requireAuth();
  return api.get<TimesheetOptions>("/timesheets/options");
}

export async function getTimesheet(id: string): Promise<TimesheetWeek> {
  await requireAuth();
  return api.get<TimesheetWeek>(`/timesheets/${encodeURIComponent(id)}`);
}

export async function saveWeek(week: string, rows: TimesheetRowInput[]): Promise<ActionResult> {
  await requireAuth();
  const parsed = z.object({ week: day, rows: z.array(rowSchema).max(50, "Use at most 50 rows") }).safeParse({ week, rows });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid timesheet" };
  try {
    await api.put<unknown>("/timesheets/me", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to save the timesheet");
  }
  revalidatePath("/timesheets");
  return { ok: true };
}

export async function submitWeek(week: string): Promise<ActionResult> {
  await requireAuth();
  if (!day.safeParse(week).success) return { ok: false, error: "Pick a valid week" };
  try {
    await api.post<unknown>("/timesheets/me/submit", { week });
  } catch (err) {
    return actionFailure(err, "Failed to submit the timesheet");
  }
  revalidatePath("/timesheets");
  return { ok: true };
}

export async function getApprovals(filters: { page?: number; status?: TimesheetStatus | "All" } = {}): Promise<Page<ApprovalItem>> {
  await requireRole(...APPROVERS);
  const params = new URLSearchParams({ page: String(filters.page ?? 1), status: filters.status ?? "SUBMITTED" });
  return api.get<Page<ApprovalItem>>(`/timesheets/approvals?${params}`);
}

export async function getTimesheetReport(filters: { from: string; to: string; projectId?: string; includeSubmitted?: boolean }): Promise<TimesheetReport> {
  await requireRole(...APPROVERS);
  const params = new URLSearchParams({ from: filters.from, to: filters.to });
  if (filters.projectId) params.set("projectId", filters.projectId);
  if (filters.includeSubmitted) params.set("includeSubmitted", "true");
  return api.get<TimesheetReport>(`/timesheets/report?${params}`);
}

export async function decideTimesheet(id: string, decision: "approve" | "reject", note?: string): Promise<ActionResult> {
  await requireRole(...APPROVERS);
  const reason = note?.trim() ?? "";
  if (decision === "reject" && !reason) return { ok: false, error: "Say why you are sending it back" };
  if (reason.length > 500) return { ok: false, error: "Keep the note under 500 characters" };
  try {
    await api.patch<unknown>(`/timesheets/${encodeURIComponent(id)}/${decision}`, reason ? { note: reason } : {});
  } catch (err) {
    return actionFailure(err, `Failed to ${decision} the timesheet`);
  }
  revalidatePath("/timesheets/approvals");
  return { ok: true };
}
