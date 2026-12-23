import { LEAVE_TYPES, type LeaveTypeKey } from "@/lib/leave-format";

export type ApprovalFilters = { page?: number; leaveType?: LeaveTypeKey; search?: string };

export function leaveTypeParam(value: string | string[] | undefined): LeaveTypeKey | undefined {
  return LEAVE_TYPES.find((t) => t === value);
}

export function approvalsHref({ page = 1, leaveType, search }: ApprovalFilters) {
  const params = new URLSearchParams();
  if (search) params.set("search", search);
  if (leaveType) params.set("type", leaveType);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return `/leave/approvals${query ? `?${query}` : ""}`;
}
