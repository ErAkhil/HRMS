import Link from "next/link";
import type { EmployeeOverview } from "@/lib/actions/employees";

interface Props {
  overview: EmployeeOverview;
  deptCount: number;
}

type Kpi = { label: string; badge: string; badgeClass: string; value: number; note: React.ReactNode; href?: string };

export function EmployeesKpiRow({ overview, deptCount }: Readonly<Props>) {
  const { total, onLeaveToday, joinedLast30Days, inactive, openPositions } = overview;
  const kpis: Kpi[] = [
    {
      label: "Active Employees", badge: "Now", value: total,
      badgeClass: "bg-primary-50 text-primary-600 dark:bg-primary-900/20 dark:text-primary-300",
      note: <><span className="font-semibold text-primary-600">{deptCount}</span> departments{inactive > 0 && <> · {inactive} former</>}</>,
    },
    {
      label: "Joined in 30 Days", badge: "New", value: joinedLast30Days,
      badgeClass: "bg-emerald-light text-emerald-dark dark:bg-emerald-dark/20 dark:text-emerald",
      note: "Started in the last 30 days",
    },
    {
      label: "On Leave Today", badge: "Leave", value: onLeaveToday, href: "/leave/calendar",
      badgeClass: "bg-amber-light text-amber-dark dark:bg-amber-dark/20 dark:text-amber",
      note: total > 0 ? `${Math.round((onLeaveToday / total) * 100)}% of the team` : "No one yet",
    },
    ...(openPositions === null ? [] : [{
      label: "Open Positions", badge: "Hiring", value: openPositions, href: "/recruitment",
      badgeClass: "bg-violet-light text-violet-dark dark:bg-violet-dark/20 dark:text-violet-300",
      note: openPositions === 1 ? "1 job is open" : `${openPositions} jobs are open`,
    }]),
  ];

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-4 md:gap-6">
      {kpis.map((k) => {
        const body = (
          <>
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-dark-5 dark:text-dark-6">{k.label}</p>
              <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${k.badgeClass}`}>{k.badge}</span>
            </div>
            <p className="mt-3 text-3xl font-bold text-dark dark:text-white">{k.value}</p>
            <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">{k.note}</p>
          </>
        );
        const cls = "rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3";
        return k.href
          ? <Link key={k.label} href={k.href} className={`${cls} transition hover:ring-1 hover:ring-primary-500`}>{body}</Link>
          : <div key={k.label} className={cls}>{body}</div>;
      })}
    </div>
  );
}
