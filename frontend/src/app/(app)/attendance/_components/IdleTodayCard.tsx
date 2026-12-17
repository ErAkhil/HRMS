import type { IdleCategory, IdleDay } from "@/lib/actions/idle";

const LABEL: Record<IdleCategory, string> = {
  MEETING: "Meeting", CALL: "Call", WORK: "Working", BREAK: "Break", AWAY: "Away", OTHER: "Other", SKIPPED: "Skipped",
};

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** The employee's own idle answers for today (PRO MAX, when idle tracking is on). */
export function IdleTodayCard({ idle }: Readonly<{ idle: IdleDay }>) {
  return (
    <section className="card-p mt-5" aria-labelledby="idle-today-title">
      <h2 id="idle-today-title" className="section-title">Idle today</h2>
      <div className="mt-3 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-amber-50 p-2 dark:bg-amber-500/10">
          <p className="text-lg font-semibold text-amber-700 dark:text-amber-400">{idle.deductedMinutes}m</p>
          <p className="text-xs text-dark-5 dark:text-dark-6">Not counted</p>
        </div>
        <div className="rounded-lg bg-emerald-50 p-2 dark:bg-emerald-500/10">
          <p className="text-lg font-semibold text-emerald-700 dark:text-emerald-400">{idle.workMinutes}m</p>
          <p className="text-xs text-dark-5 dark:text-dark-6">Counted as work</p>
        </div>
        <div className="rounded-lg bg-gray-2 p-2 dark:bg-dark-3">
          <p className="text-lg font-semibold text-dark dark:text-white">{idle.skippedMinutes}m</p>
          <p className="text-xs text-dark-5 dark:text-dark-6">Skipped</p>
        </div>
      </div>
      {idle.periods.length === 0 ? (
        <p className="text-muted mt-3">No idle time recorded today.</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-2 text-sm dark:divide-dark-3">
          {idle.periods.map((p) => (
            <li key={p.id} className="flex items-center justify-between gap-2 py-2">
              <span className="text-dark dark:text-white">{time(p.start)}–{time(p.end)}<span className="ml-2 text-xs text-dark-5 dark:text-dark-6">{p.minutes} min</span></span>
              <span className={p.deducted ? "badge badge-warning" : p.category === "SKIPPED" ? "badge badge-gray" : "badge badge-success"} title={p.reason ?? undefined}>
                {LABEL[p.category]}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
