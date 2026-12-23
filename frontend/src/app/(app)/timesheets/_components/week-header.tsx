import Link from "next/link";
import type { TimesheetWeek } from "@/lib/actions/timesheets";
import { addDays, STATUS_BADGE, STATUS_LABEL, weekLabel } from "./hours";

interface Props {
  week: TimesheetWeek;
  /** Show previous/next week links (the person's own timesheet only). */
  navigate?: boolean;
  title?: string;
}

export function WeekHeader({ week, navigate = false, title = "Timesheet" }: Readonly<Props>) {
  const href = (monday: string) => `/timesheets?week=${monday}`;
  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="page-title">{title}</h1>
          <p className="mt-0.5 text-muted">
            Week of {weekLabel(week.weekStart)} <span className={`ml-2 ${STATUS_BADGE[week.status]}`}>{STATUS_LABEL[week.status]}</span>
          </p>
        </div>
        {navigate && (
          <nav aria-label="Weeks" className="flex flex-wrap items-center gap-2">
            <Link href={href(addDays(week.weekStart, -7))} className="btn-secondary">Previous week</Link>
            <Link href="/timesheets" className="btn-secondary">This week</Link>
            <Link href={href(addDays(week.weekStart, 7))} className="btn-secondary">Next week</Link>
          </nav>
        )}
      </div>

      {(week.status === "REJECTED" || week.status === "DRAFT") && week.decisionNote && (
        <div className="card card-p border-l-4 border-rose-500">
          <p className="text-sm font-medium text-rose-600">{week.status === "REJECTED" ? "Sent back for changes" : "Was sent back for changes"}</p>
          <p className="mt-1 text-sm">{week.decisionNote}</p>
          {navigate && <p className="mt-1 text-xs text-muted">Edit the hours and submit the week again.</p>}
        </div>
      )}
      {week.status === "APPROVED" && week.decisionNote && (
        <div className="card card-p border-l-4 border-emerald-500">
          <p className="text-sm font-medium text-emerald-600">Approver&apos;s note</p>
          <p className="mt-1 text-sm">{week.decisionNote}</p>
        </div>
      )}
    </>
  );
}
