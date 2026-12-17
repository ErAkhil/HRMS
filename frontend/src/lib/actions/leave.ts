"use server";

import { requireAuth, requireRole } from "@/lib/session";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { api } from "@/lib/api-client";
import { LEAVE_TYPES, type LeaveTypeKey } from "@/lib/leave-format";
import { toActionError } from "./utils";

export type SerializedLeaveBalance = {
  leaveType: LeaveTypeKey;
  label: string;
  year: number;
  unlimited: boolean;
  paid: boolean;
  requiresApproval: boolean;
  /** Credited so far plus carry-forward; null when unlimited. */
  allowance: number | null;
  yearAllowance: number | null;
  carried: number;
  used: number;
  pending: number;
  remaining: number | null;
  nextCredit: { date: string; amount: number } | null;
};

export type ApprovalTrailStep = {
  level: number;
  label: string;
  status: "WAITING" | "PENDING" | "APPROVED" | "REJECTED" | "SKIPPED";
  decidedBy: string | null;
  onBehalfOf: string | null;
  decidedAt: string | null;
  note: string | null;
  auto: boolean;
};

export type LeaveApprovalInfo = {
  canDecide: boolean;
  /** Name of the approver this user stands in for, when deciding through a handover. */
  coveringFor: string | null;
  level: number | null;
  totalLevels: number;
  waitingOn: string | null;
  trail: ApprovalTrailStep[];
};

export type SerializedLeaveRequest = {
  id: string;
  employeeId: string;
  leaveType: LeaveTypeKey;
  startDate: string;
  endDate: string;
  days: number;
  halfDay: boolean;
  halfDayPeriod: "FIRST" | "SECOND" | null;
  reason: string;
  status: string;
  approvedBy: string | null;
  approvedAt: string | null;
  decisionNote: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  employee: {
    firstName: string;
    lastName: string;
    avatarUrl: string | null;
    department: { name: string } | null;
  };
  approval?: LeaveApprovalInfo;
};

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const draftSchema = z.object({
  leaveType: z.enum(LEAVE_TYPES),
  startDate: day,
  endDate: day,
  halfDay: z.boolean().optional(),
  halfDayPeriod: z.enum(["FIRST", "SECOND"]).optional(),
});

const leaveRequestSchema = draftSchema.extend({ reason: z.string().trim().min(5).max(1000) });

export type LeaveDraft = z.infer<typeof draftSchema>;
export type LeavePreview = { ok: true; days: number; remainingAfter: number | null; requiresApproval: boolean } | { ok: false; error: string };
export type LeaveActionResult = { ok: true; message?: string } | { ok: false; error: string };

const message = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

function revalidateLeave() {
  for (const path of ["/leave", "/leave/calendar", "/leave/approvals", "/calendar", "/"]) revalidatePath(path);
}

export async function getMyLeaveBalances(year?: number): Promise<SerializedLeaveBalance[]> {
  await requireAuth();
  try {
    return await api.get<SerializedLeaveBalance[]>(`/leave/balances${year ? `?year=${year}` : ""}`);
  } catch (err) {
    throw toActionError(err);
  }
}

/** scope "mine" = only the caller's requests; "approvals" = requests the caller may decide (excludes their own). */
export async function getLeaveRequests(status?: string, scope?: "mine" | "approvals"): Promise<SerializedLeaveRequest[]> {
  await requireAuth();
  const params = new URLSearchParams();
  if (status && status !== "All") params.set("status", status);
  if (scope) params.set("scope", scope);
  const qs = params.size ? `?${params}` : "";
  try {
    return await api.get<SerializedLeaveRequest[]>(`/leave/requests${qs}`);
  } catch (err) {
    throw toActionError(err);
  }
}

// Rule violations ("not enough balance", "outside the booking window") are returned, not thrown:
// Next.js redacts thrown server-action messages in production and the user needs to read them.
export async function previewLeave(data: LeaveDraft): Promise<LeavePreview> {
  await requireAuth();
  const parsed = draftSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Choose a leave type and valid dates" };
  try {
    const r = await api.post<{ days: number; remainingAfter: number | null; requiresApproval: boolean }>("/leave/preview", parsed.data);
    return { ok: true, ...r };
  } catch (err) {
    return { ok: false, error: message(err, "Could not check these dates") };
  }
}

export async function applyLeave(data: z.infer<typeof leaveRequestSchema>): Promise<LeaveActionResult> {
  await requireAuth();
  const parsed = leaveRequestSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: "Fill in the leave type, dates and a reason of at least 5 characters" };
  try {
    await api.post<unknown>("/leave/requests", parsed.data);
  } catch (err) {
    return { ok: false, error: message(err, "Failed to submit leave request") };
  }
  revalidateLeave();
  return { ok: true };
}

const noteSchema = z.string().trim().max(500).optional();

export async function approveLeave(requestId: string, note?: string): Promise<LeaveActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const parsedNote = noteSchema.safeParse(note);
  if (!parsedNote.success) return { ok: false, error: "Note must be at most 500 characters" };
  let final = true;
  try {
    const res = await api.patch<{ final?: boolean }>(`/leave/requests/${encodeURIComponent(requestId)}/approve`, { note: parsedNote.data || undefined });
    final = res.final !== false;
  } catch (err) {
    return { ok: false, error: message(err, "Could not approve the request") };
  }
  revalidateLeave();
  return final ? { ok: true } : { ok: true, message: "Approved — sent to the next level" };
}

export async function rejectLeave(requestId: string, note?: string): Promise<LeaveActionResult> {
  await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const parsedNote = noteSchema.safeParse(note);
  if (!parsedNote.success) return { ok: false, error: "Note must be at most 500 characters" };
  try {
    await api.patch<unknown>(`/leave/requests/${encodeURIComponent(requestId)}/reject`, { note: parsedNote.data || undefined });
  } catch (err) {
    return { ok: false, error: message(err, "Could not reject the request") };
  }
  revalidateLeave();
  return { ok: true };
}

export async function cancelLeave(requestId: string): Promise<LeaveActionResult> {
  await requireAuth();
  try {
    await api.patch<{ success: boolean }>(`/leave/requests/${encodeURIComponent(requestId)}/cancel`);
  } catch (err) {
    return { ok: false, error: message(err, "Could not cancel the request") };
  }
  revalidateLeave();
  return { ok: true };
}
