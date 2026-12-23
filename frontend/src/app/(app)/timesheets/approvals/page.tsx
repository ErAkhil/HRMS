import { redirect, unstable_rethrow } from "next/navigation";
import { auth } from "@/auth";
import { getApprovals, getTimesheetReport, type ApprovalItem, type TimesheetReport } from "@/lib/actions/timesheets";
import { getProjects } from "@/lib/actions/tasks";
import { lastPageOf, pageParam, type Page } from "@/lib/paging";
import { orElse } from "@/lib/or-else";
import { addDays } from "../_components/hours";
import { ApprovalsList } from "./_components/approvals-list";
import { HoursReport } from "./_components/hours-report";
import { approvalsHref, type ApprovalsParams } from "./_components/approvals-href";

export const metadata = { title: "Timesheet approvals" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const STATUSES = ["SUBMITTED", "APPROVED", "REJECTED", "DRAFT", "All"] as const;
const APPROVERS = ["SUPER_ADMIN", "HR_ADMIN", "MANAGER"];
const one = (v: string | string[] | undefined) => (typeof v === "string" ? v.trim() : "");
const isDay = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v);

function readParams(sp: Record<string, string | string[] | undefined>): ApprovalsParams {
  const status = STATUSES.find((s) => s === one(sp.status)) ?? "SUBMITTED";
  const to = isDay(one(sp.to)) ? one(sp.to) : new Date().toISOString().slice(0, 10);
  const from = isDay(one(sp.from)) ? one(sp.from) : addDays(to, -29);
  const project = one(sp.project).slice(0, 40) || undefined;
  return { page: pageParam(sp.page), status, from, to, project, submitted: one(sp.submitted) === "1" };
}

async function loadReport(p: ApprovalsParams): Promise<{ report: TimesheetReport | null; error: string | null }> {
  try {
    return { report: await getTimesheetReport({ from: p.from, to: p.to, projectId: p.project, includeSubmitted: p.submitted }), error: null };
  } catch (err) {
    unstable_rethrow(err);
    return { report: null, error: err instanceof Error ? err.message : "Couldn't load the report." };
  }
}

export default async function TimesheetApprovalsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  if (!APPROVERS.includes(session?.user?.role ?? "")) redirect("/timesheets");

  const params = readParams(sp);
  const empty: Page<ApprovalItem> = { items: [], total: 0, page: 1, pageSize: 25 };
  const [list, { report, error }, projects] = await Promise.all([
    getApprovals({ page: params.page, status: params.status }).catch(orElse(null)),
    loadReport(params),
    getProjects().catch(orElse([])),
  ]);
  const data = list ?? empty;
  const lastPage = lastPageOf(data);
  if (data.page > lastPage) redirect(approvalsHref({ ...params, page: lastPage }));

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <h1 className="page-title">Timesheet approvals</h1>
          <p className="mt-0.5 text-muted">Review your team&apos;s weekly hours and see where time goes.</p>
        </div>
      </div>
      <ApprovalsList items={data.items} paging={{ page: data.page, pageSize: data.pageSize, total: data.total }} params={params} loadFailed={!list} />
      <HoursReport report={report} error={error} params={params} projects={projects.map((p) => ({ id: p.id, name: p.name }))} />
    </div>
  );
}
