import type { TimesheetStatus } from "@/lib/actions/timesheets";

export type ApprovalsParams = {
  page: number;
  status: TimesheetStatus | "All";
  from: string;
  to: string;
  project?: string;
  submitted: boolean;
};

export function approvalsHref(p: ApprovalsParams) {
  const q = new URLSearchParams();
  if (p.page > 1) q.set("page", String(p.page));
  if (p.status !== "SUBMITTED") q.set("status", p.status);
  q.set("from", p.from);
  q.set("to", p.to);
  if (p.project) q.set("project", p.project);
  if (p.submitted) q.set("submitted", "1");
  return `/timesheets/approvals?${q}`;
}
