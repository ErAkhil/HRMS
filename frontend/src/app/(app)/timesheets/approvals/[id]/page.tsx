import Link from "next/link";
import { getTimesheet } from "@/lib/actions/timesheets";
import { orElse } from "@/lib/or-else";
import { formatMinutes, groupEntries } from "../../_components/hours";
import { ReadOnlyRows, WeekTable } from "../../_components/week-table";
import { WeekHeader } from "../../_components/week-header";

export const metadata = { title: "Timesheet" };

export default async function TimesheetViewPage({ params }: Readonly<{ params: Promise<{ id: string }> }>) {
  const { id } = await params;
  const week = await getTimesheet(id).catch(orElse(null));

  return (
    <div className="page-container">
      <Link href="/timesheets/approvals" className="text-sm text-primary-600 hover:underline">← Back to approvals</Link>
      {week ? (
        <>
          <WeekHeader week={week} title={week.employeeName || "Timesheet"} />
          <div className="card overflow-hidden">
            <p className="divider p-5 text-muted">{formatMinutes(week.totalMinutes)} logged · {formatMinutes(week.billableMinutes)} billable</p>
            <WeekTable days={week.days} today={week.today} totals={week.dayTotals} clocked={week.clockedMinutes}>
              <ReadOnlyRows rows={groupEntries(week.entries, week.days)} days={week.days} />
            </WeekTable>
          </div>
        </>
      ) : (
        <div className="card card-p text-center text-muted">This timesheet doesn&apos;t exist or isn&apos;t from your team.</div>
      )}
    </div>
  );
}
