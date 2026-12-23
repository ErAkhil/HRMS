import Link from "next/link";
import type { MyDashboard } from "@/lib/actions/my-dashboard";
import { leaveTypeLabel } from "@/lib/leave-format";
import { formatDay } from "./my-dashboard-format";

interface Props {
  upcomingLeave: MyDashboard["upcomingLeave"];
  requests: MyDashboard["myRequests"];
  tasks: MyDashboard["tasks"];
  correctionsAvailable: boolean;
}

function CountLink({ href, label, count, tone }: Readonly<{ href: string | null; label: string; count: number; tone?: string }>) {
  const body = (
    <>
      <span className="text-sm text-dark-5 dark:text-dark-6">{label}</span>
      <span className={`text-sm font-semibold ${count > 0 && tone ? tone : "text-dark dark:text-white"}`}>{count}</span>
    </>
  );
  const cls = "flex items-center justify-between rounded-lg px-3 py-2 transition-colors";
  return href ? (
    <Link href={href} className={`${cls} hover:bg-gray-1 dark:hover:bg-dark-2`}>{body}</Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

function UpcomingLeave({ upcomingLeave }: Readonly<{ upcomingLeave: Props["upcomingLeave"] }>) {
  const more = upcomingLeave.total - upcomingLeave.items.length;
  if (upcomingLeave.items.length === 0) {
    return <p className="px-3 text-sm text-dark-5 dark:text-dark-6">You have no leave booked from today onward.</p>;
  }
  return (
    <ul className="space-y-1.5">
      {upcomingLeave.items.map((l) => (
        <li key={l.id} className="flex items-center justify-between gap-2 rounded-lg px-3 py-1.5">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-dark dark:text-white">{leaveTypeLabel(l.leaveType)}</p>
            <p className="text-muted">
              {l.startDate === l.endDate ? formatDay(l.startDate) : `${formatDay(l.startDate, false)} – ${formatDay(l.endDate)}`} · {l.days}{" "}
              {l.days === 1 ? "day" : "days"}
            </p>
          </div>
          <span className={`badge ${l.status === "APPROVED" ? "badge-success" : "badge-warning"}`}>
            {l.status === "APPROVED" ? "Approved" : "Pending"}
          </span>
        </li>
      ))}
      {more > 0 && (
        <li>
          <Link href="/leave" className="px-3 text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
            {more} more
          </Link>
        </li>
      )}
    </ul>
  );
}

export function MyRequestsCard({ upcomingLeave, requests, tasks, correctionsAvailable }: Readonly<Props>) {
  return (
    <div className="flex h-full flex-col card-p">
      <h3 className="section-title">Leave, requests &amp; tasks</h3>

      <p className="mt-4 px-3 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Upcoming leave</p>
      <div className="mt-1.5">
        <UpcomingLeave upcomingLeave={upcomingLeave} />
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-4 sm:grid-cols-2">
        <div>
          <p className="px-3 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">Waiting for approval</p>
          <div className="mt-1">
            <CountLink href="/leave" label="Leave requests" count={requests.leavePending} tone="text-amber-600 dark:text-amber-400" />
            <CountLink href="/payroll/reimbursements" label="Expense claims" count={requests.claimsPending} tone="text-amber-600 dark:text-amber-400" />
            <CountLink
              href={correctionsAvailable ? "/attendance/corrections" : null}
              label="Attendance corrections"
              count={requests.correctionsPending}
              tone="text-amber-600 dark:text-amber-400"
            />
          </div>
        </div>
        <div className="mt-3 sm:mt-0">
          <p className="px-3 text-xs font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">My tasks</p>
          <div className="mt-1">
            <CountLink href="/tasks" label="Open" count={tasks.open} />
            <CountLink href="/tasks" label="Overdue" count={tasks.overdue} tone="text-rose-600 dark:text-rose-400" />
            <CountLink href="/tasks" label="Due this week" count={tasks.dueThisWeek} tone="text-sky-600 dark:text-sky-400" />
          </div>
        </div>
      </div>
    </div>
  );
}
