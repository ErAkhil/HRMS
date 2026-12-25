import { redirect } from "next/navigation";
import { getLeaveRequests, type LeaveRequestPage } from "@/lib/actions/leave";
import { lastPageOf, pageParam } from "@/lib/paging";
import { ApprovalsClient } from "./_components/approvals-client";
import { approvalsHref, leaveTypeParam, type ApprovalFilters } from "./_components/approvals-href";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Leave Approvals" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const NO_REQUESTS: LeaveRequestPage = { items: [], total: 0, page: 1, pageSize: 25, pending: 0 };

export default async function ApprovalsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const sp = await searchParams;
  const filters: ApprovalFilters = {
    page: pageParam(sp.page),
    leaveType: leaveTypeParam(sp.type),
    search: (typeof sp.search === "string" ? sp.search.trim() : "").slice(0, 100) || undefined,
  };
  const loaded = await getLeaveRequests({ scope: "approvals", status: "PENDING", ...filters }).catch(orElse(null));
  // An empty queue reads as "all caught up", so a failed load is shown as such.
  const data = loaded ?? NO_REQUESTS;

  const lastPage = lastPageOf(data);
  if (loaded && data.page > lastPage) redirect(approvalsHref({ ...filters, page: lastPage }));

  const requests = data.items.map((r) => ({
    id: r.id,
    employeeName: `${r.employee.firstName} ${r.employee.lastName}`,
    employeeDept: r.employee.department?.name ?? "—",
    leaveType: r.leaveType,
    startDate: r.startDate,
    endDate: r.endDate,
    days: r.days,
    halfDay: r.halfDay,
    halfDayPeriod: r.halfDayPeriod,
    reason: r.reason,
    status: r.status,
    createdAt: r.createdAt,
    approval: r.approval ?? null,
  }));

  return (
    <ApprovalsClient
      requests={requests}
      filters={filters}
      page={{ page: data.page, pageSize: data.pageSize, total: data.total }}
      pendingCount={data.pending}
      loadFailed={!loaded}
    />
  );
}
