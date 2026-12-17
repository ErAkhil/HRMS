import Link from "next/link";
import { requirePlan, requireRole } from "@/lib/session";
import { getIdleAlerts, getIdleConfig, getIdleTeam } from "@/lib/actions/idle";
import { IdleTeamTable } from "./_components/idle-team-table";
import { IdleAlertsList } from "./_components/idle-alerts-list";

export const metadata = { title: "Idle Tracking | Monja HRMS" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function IdlePage({ searchParams }: Readonly<{ searchParams: SearchParams }>) {
  await requirePlan("PRO_MAX");
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN", "MANAGER");
  const sp = await searchParams;
  const raw = typeof sp.date === "string" ? sp.date : undefined;
  const date = raw && /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined;
  const showAll = sp.alerts === "all";
  const [team, alerts, config] = await Promise.all([getIdleTeam(date), getIdleAlerts(showAll ? "all" : "open"), getIdleConfig()]);
  const isHr = user.role === "SUPER_ADMIN" || user.role === "HR_ADMIN";

  return (
    <div className="page-container">
      <div className="page-header">
        <div>
          <div className="mb-1 flex items-center gap-2 text-muted">
            <Link href="/attendance" className="hover:text-primary-600">Attendance</Link>
            <span>/</span>
            <span>Idle Tracking</span>
          </div>
          <h1 className="page-title">Idle Tracking</h1>
          <p className="text-muted mt-0.5">How your team answered &quot;where were you?&quot; after idle stretches and portal gaps.</p>
        </div>
        <form className="flex items-end gap-2" action="/attendance/idle">
          <label className="grid gap-1 text-xs font-medium text-dark dark:text-white">
            Day
            <input type="date" name="date" defaultValue={team.date} className="h-9 rounded-lg border border-gray-3 bg-transparent px-3 text-sm outline-none focus:border-primary-600 dark:border-dark-3 dark:text-white" />
          </label>
          <button type="submit" className="btn-secondary">Show</button>
        </form>
      </div>

      {config && !config.enabled && (
        <p role="status" className="rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          Idle tracking is off for your organization.{isHr && <> Turn it on in <Link href="/attendance/schedules" className="font-medium text-primary-600 hover:underline">Schedules &amp; Rules</Link>.</>}
        </p>
      )}

      <IdleAlertsList alerts={alerts} showAll={showAll} date={date} />
      <IdleTeamTable team={team} />
    </div>
  );
}
