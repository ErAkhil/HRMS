import type { SalaryHistory } from "@/lib/actions/employees";

const STATUS: Record<SalaryHistory["items"][number]["status"], { label: string; cls: string } | null> = {
  CURRENT: { label: "Current", cls: "badge badge-success" },
  UPCOMING: { label: "Upcoming", cls: "badge badge-info" },
  PAST: null,
};

const day = (key: string) =>
  new Date(`${key}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Every annual salary the person has had, newest first; payroll pays each month at the ones in force on its days. */
export function SalaryHistoryCard({ history }: Readonly<{ history: SalaryHistory }>) {
  return (
    <div className="rounded-xl bg-white p-5 shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
      <h2 className="mb-3 text-base font-semibold text-dark dark:text-white">Salary history</h2>
      {history.items.length === 0 ? (
        <p className="text-sm text-dark-5 dark:text-dark-6">No changes recorded yet. Payroll uses the current annual salary.</p>
      ) : (
        <ul className="space-y-3 text-sm">
          {history.items.map((r) => {
            const status = STATUS[r.status];
            return (
              <li key={r.id} className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-dark dark:text-white">₹{r.annualSalary.toLocaleString("en-IN")} <span className="font-normal text-dark-5 dark:text-dark-6">a year</span></p>
                  <p className="text-xs text-dark-5 dark:text-dark-6">
                    From {day(r.effectiveFrom)}{r.changedBy ? ` · set by ${r.changedBy}` : ""}
                  </p>
                </div>
                {status && <span className={status.cls}>{status.label}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
