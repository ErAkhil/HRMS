import type { TicketCategory, TicketFilters, TicketPriority, TicketStatus } from "@/lib/actions/helpdesk";

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  PAYROLL: "Payroll",
  LEAVE: "Leave",
  ATTENDANCE: "Attendance",
  IT: "IT",
  POLICY: "Policy",
  DOCUMENTS: "Documents",
  OTHER: "Other",
};

export const PRIORITY_LABEL: Record<TicketPriority, string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High", URGENT: "Urgent" };

export const PRIORITY_BADGE: Record<TicketPriority, string> = {
  LOW: "badge-gray",
  MEDIUM: "badge-info",
  HIGH: "badge-warning",
  URGENT: "badge-error",
};

export const STATUS_LABEL: Record<TicketStatus, string> = {
  OPEN: "Open",
  IN_PROGRESS: "In progress",
  WAITING: "Waiting for reply",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export const STATUS_BADGE: Record<TicketStatus, string> = {
  OPEN: "badge-info",
  IN_PROGRESS: "badge-ai",
  WAITING: "badge-warning",
  RESOLVED: "badge-success",
  CLOSED: "badge-gray",
};

const MOVE_LABEL: Record<TicketStatus, string> = {
  OPEN: "Reopen",
  IN_PROGRESS: "Start work",
  WAITING: "Wait for reply",
  RESOLVED: "Mark resolved",
  CLOSED: "Close ticket",
};

/** What the button that moves a ticket from one status to another says; only a finished ticket is "reopened". */
export function moveLabel(from: TicketStatus, to: TicketStatus): string {
  if (to === "OPEN" && from !== "RESOLVED" && from !== "CLOSED") return "Back to open";
  return MOVE_LABEL[to];
}

export const CATEGORIES = Object.keys(CATEGORY_LABEL) as TicketCategory[];
export const PRIORITIES = Object.keys(PRIORITY_LABEL) as TicketPriority[];
export const STATUSES = Object.keys(STATUS_LABEL) as TicketStatus[];

export const asCategory = (v: unknown) => CATEGORIES.find((c) => c === v);
export const asPriority = (v: unknown) => PRIORITIES.find((p) => p === v);
export const asStatus = (v: unknown) => STATUSES.find((s) => s === v);

export type HelpdeskView = "queue" | "mine";
export type HelpdeskQuery = TicketFilters & { view?: HelpdeskView };

export function helpdeskHref({ view, page = 1, status, category, priority, assignee, search }: HelpdeskQuery) {
  const params = new URLSearchParams();
  if (view) params.set("view", view);
  if (search) params.set("search", search);
  if (status) params.set("status", status);
  if (category) params.set("category", category);
  if (priority) params.set("priority", priority);
  if (assignee) params.set("assignee", assignee);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/helpdesk${query ? `?${query}` : ""}`;
}

export const fullName = (p: { firstName: string; lastName: string }) => `${p.firstName} ${p.lastName}`.trim();

export function formatWhen(value: string) {
  return new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}
