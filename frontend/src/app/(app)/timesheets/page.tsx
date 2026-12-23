import Link from "next/link";
import { auth } from "@/auth";
import { getMyWeek, getTimesheetOptions } from "@/lib/actions/timesheets";
import { orElse } from "@/lib/or-else";
import { WeekClient } from "./_components/week-client";

export const metadata = { title: "Timesheet" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const APPROVERS = ["SUPER_ADMIN", "HR_ADMIN", "MANAGER"];

export default async function TimesheetsPage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  const [session, sp] = await Promise.all([auth(), searchParams]);
  const week = typeof sp.week === "string" && /^\d{4}-\d{2}-\d{2}$/.test(sp.week) ? sp.week : undefined;
  const [data, options] = await Promise.all([
    getMyWeek(week).catch(orElse(null)),
    getTimesheetOptions().catch(orElse({ projects: [], tasks: [] })),
  ]);
  const canApprove = APPROVERS.includes(session?.user?.role ?? "");

  if (!data) {
    return (
      <div className="page-container">
        <div className="page-header"><h1 className="page-title">Timesheet</h1></div>
        <div className="card card-p text-center text-muted">
          {session?.user?.employeeId
            ? "Couldn't load this week. Please try again."
            : "Your account has no employee profile, so there is no timesheet to fill in."}
          {canApprove && <p className="mt-3"><Link href="/timesheets/approvals" className="text-primary-600 hover:underline">Review your team&apos;s timesheets</Link></p>}
        </div>
      </div>
    );
  }

  return <WeekClient key={`${data.weekStart}-${data.status}-${data.entries.map((e) => e.id).join(",")}`} week={data} options={options} canApprove={canApprove} />;
}
