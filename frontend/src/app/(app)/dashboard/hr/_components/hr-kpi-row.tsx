import Link from "next/link";
import type { HrPeople } from "@/lib/actions/dashboard";
import { cardClass, plural, tone, type Tone } from "./hr-card";

type Kpi = { label: string; value: string; note: string; icon: string; tone: Tone; href: string | null };

type Props = Readonly<{
  headcount: number;
  people: HrPeople | undefined;
  approvalsTotal: number | undefined;
  employeesHref: string | null;
}>;

export function HrKpiRow({ headcount, people, approvalsTotal, employeesHref }: Props) {
  const kpis: Kpi[] = [
    {
      label: "Active Employees",
      value: String(people?.active ?? headcount),
      note: people ? `${plural(people.exitsScheduledTotal, "exit")} scheduled` : "Currently employed",
      icon: "👥",
      tone: "primary",
      href: employeesHref,
    },
  ];
  if (people) {
    kpis.push(
      {
        label: "Joined This Month",
        value: String(people.joinedThisMonth),
        note: people.joinedThisMonth === 0 ? "No new joiners yet" : "Started this month",
        icon: "🆕",
        tone: "emerald",
        href: employeesHref,
      },
      {
        label: "Attrition This Month",
        value: people.attritionPct === null ? "0%" : `${people.attritionPct}%`,
        note: people.leftThisMonth === 0 ? "Nobody left this month" : people.leftThisMonth === 1 ? "1 person left" : `${people.leftThisMonth} people left`,
        icon: "📉",
        tone: "rose",
        href: employeesHref,
      },
    );
  }
  if (approvalsTotal !== undefined) {
    kpis.push({
      label: "Pending Approvals",
      value: String(approvalsTotal),
      note: approvalsTotal === 0 ? "All caught up" : "Waiting for a decision",
      icon: "✅",
      tone: "amber",
      href: null,
    });
  }

  return (
    <div className={`grid grid-cols-2 gap-4 md:gap-6 ${kpis.length >= 4 ? "lg:grid-cols-4" : "md:grid-cols-3"}`}>
      {kpis.map((kpi) => {
        const body = (
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-dark-5 dark:text-dark-6">{kpi.label}</p>
              <p className="mt-1.5 text-2xl font-bold text-dark dark:text-white sm:text-3xl">{kpi.value}</p>
              <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">{kpi.note}</p>
            </div>
            <span className={`hidden rounded-lg p-2 text-lg sm:inline ${tone[kpi.tone]}`}>{kpi.icon}</span>
          </div>
        );
        return kpi.href ? (
          <Link key={kpi.label} href={kpi.href} className={`${cardClass} transition-shadow hover:shadow-md`}>{body}</Link>
        ) : (
          <div key={kpi.label} className={cardClass}>{body}</div>
        );
      })}
    </div>
  );
}
