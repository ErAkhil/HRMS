"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/session";
import { api } from "@/lib/api-client";
import type { Page } from "@/lib/paging";
import type { ActionResult } from "./approval-routing";
import { actionFailure } from "./utils";

const TICKET_CATEGORY_VALUES = ["PAYROLL", "LEAVE", "ATTENDANCE", "IT", "POLICY", "DOCUMENTS", "OTHER"] as const;
const TICKET_PRIORITY_VALUES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
const TICKET_STATUS_VALUES = ["OPEN", "IN_PROGRESS", "WAITING", "RESOLVED", "CLOSED"] as const;
export type TicketCategory = (typeof TICKET_CATEGORY_VALUES)[number];
export type TicketPriority = (typeof TICKET_PRIORITY_VALUES)[number];
export type TicketStatus = (typeof TICKET_STATUS_VALUES)[number];

type Person = { id: string; firstName: string; lastName: string };

export type Ticket = {
  id: string;
  number: number;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  subject: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt: string | null;
  raisedBy: Person;
  assignee: Person | null;
  _count?: { comments: number };
};

export type TicketComment = { id: string; body: string; internal: boolean; createdAt: string; author: Person };

export type TicketDetail = Ticket & {
  comments: TicketComment[];
  allowedMoves: TicketStatus[];
  isHr: boolean;
  isRaiser: boolean;
};

export type TicketQueue = Page<Ticket> & { counts: Record<TicketStatus, number> };

export type TicketFilters = {
  page?: number;
  status?: TicketStatus;
  category?: TicketCategory;
  priority?: TicketPriority;
  /** An employee id, "me" or "none". */
  assignee?: string;
  search?: string;
};

export type Assignee = { id: string; name: string };

const ticketSchema = z.object({
  category: z.enum(TICKET_CATEGORY_VALUES),
  priority: z.enum(TICKET_PRIORITY_VALUES),
  subject: z.string().trim().min(3, "Enter a subject of at least 3 characters").max(150, "Keep the subject under 150 characters"),
  description: z.string().trim().min(5, "Describe the issue in at least 5 characters").max(5000),
});

export type TicketInput = z.infer<typeof ticketSchema>;

const HR = ["SUPER_ADMIN", "HR_ADMIN"] as const;
const ticketPath = (id: string) => `/helpdesk/tickets/${encodeURIComponent(id)}`;

export async function getMyTickets(page = 1, status?: TicketStatus): Promise<Page<Ticket>> {
  await requireAuth();
  const params = new URLSearchParams({ page: String(page) });
  if (status) params.set("status", status);
  return api.get<Page<Ticket>>(`/helpdesk/tickets/mine?${params}`);
}

export async function getTicketQueue(filters: TicketFilters = {}): Promise<TicketQueue> {
  await requireRole(...HR);
  const params = new URLSearchParams({ page: String(filters.page ?? 1) });
  for (const key of ["status", "category", "priority", "assignee", "search"] as const) {
    const value = filters[key];
    if (value) params.set(key, value);
  }
  return api.get<TicketQueue>(`/helpdesk/tickets?${params}`);
}

export async function getTicket(id: string): Promise<TicketDetail> {
  await requireAuth();
  return api.get<TicketDetail>(ticketPath(id));
}

export async function getAssignees(): Promise<Assignee[]> {
  await requireRole(...HR);
  return api.get<Assignee[]>("/helpdesk/assignees");
}

export async function raiseTicket(data: TicketInput): Promise<ActionResult & { id?: string }> {
  await requireAuth();
  const parsed = ticketSchema.safeParse(data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid data" };
  let created: { id: string };
  try {
    created = await api.post<{ id: string }>("/helpdesk/tickets", parsed.data);
  } catch (err) {
    return actionFailure(err, "Failed to raise the ticket");
  }
  revalidatePath("/helpdesk");
  return { ok: true, id: created.id };
}

async function change(id: string, call: () => Promise<unknown>, fallback: string): Promise<ActionResult> {
  try {
    await call();
  } catch (err) {
    return actionFailure(err, fallback);
  }
  revalidatePath("/helpdesk");
  revalidatePath(`/helpdesk/${id}`);
  return { ok: true };
}

export async function addTicketComment(id: string, body: string, internal = false): Promise<ActionResult> {
  await requireAuth();
  const text = body.trim();
  if (!text) return { ok: false, error: "Write a message first" };
  if (text.length > 5000) return { ok: false, error: "Keep the message under 5000 characters" };
  return change(id, () => api.post<unknown>(`${ticketPath(id)}/comments`, { body: text, ...(internal ? { internal: true } : {}) }), "Failed to send the message");
}

export async function setTicketStatus(id: string, status: TicketStatus): Promise<ActionResult> {
  await requireAuth();
  if (!TICKET_STATUS_VALUES.includes(status)) return { ok: false, error: "Unknown status" };
  return change(id, () => api.patch<unknown>(`${ticketPath(id)}/status`, { status }), "Failed to change the status");
}

export async function assignTicket(id: string, assigneeId: string | null): Promise<ActionResult> {
  await requireRole(...HR);
  return change(id, () => api.patch<unknown>(`${ticketPath(id)}/assignee`, { assigneeId }), "Failed to assign the ticket");
}
