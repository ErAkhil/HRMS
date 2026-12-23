import Link from "next/link";
import type { MyMonthSummary } from "@/lib/actions/my-dashboard";
import { formatHours, monthLabel } from "./my-dashboard-format";

function Stat({ label, value, tone }: Readonly<{ label: string; value: string | number; tone: string }>) {
  return (
    <div className="rounded-lg bg-gray-1 px-3 py-2 dark:bg-dark-2">
      <p className="text-muted">{label}</p>
      <p className={`text-lg font-bold ${tone}`}>{value}</p>
    </div>
  );
}

export function MyMonthCard({ month }: Readonly<{ month: MyMonthSummary }>) {
  const neutral = "text-dark dark:text-white";
  return (
    <div className="flex h-full flex-col card-p">
      <div className="flex items-center justify-between">
        <h3 className="section-title">This month</h3>
        <span className="text-muted">{monthLabel(month.label)}</span>
      </div>
      <p className="mt-1 text-sm text-dark-5 dark:text-dark-6">
        {month.workingDays === 0
          ? "No working days so far this month."
          : `${month.workingDays} working ${month.workingDays === 1 ? "day" : "days"} so far, including today.`}
      </p>

      <div className="mt-4 grid flex-1 grid-cols-2 gap-2 sm:grid-cols-4">
        <Stat label="Present" value={month.present} tone="text-emerald-600 dark:text-emerald-400" />
        <Stat label="Late" value={month.late} tone="text-amber-600 dark:text-amber-400" />
        <Stat label="Half days" value={month.halfDay} tone="text-amber-600 dark:text-amber-400" />
        <Stat label="Absent" value={month.absent} tone="text-rose-600 dark:text-rose-400" />
        <Stat label="On leave" value={month.onLeave} tone="text-sky-600 dark:text-sky-400" />
        <Stat label="Remote" value={month.remote} tone={neutral} />
        <Stat label="Hours worked" value={formatHours(month.hoursWorked)} tone={neutral} />
        <Stat label="Avg check-in" value={month.avgCheckIn ?? "—"} tone={neutral} />
      </div>

      <Link href="/attendance" className="mt-4 text-center text-xs font-semibold text-primary-600 hover:underline dark:text-primary-400">
        Open attendance
      </Link>
    </div>
  );
}
