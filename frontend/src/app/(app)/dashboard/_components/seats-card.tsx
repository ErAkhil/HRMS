import Link from "next/link";
import type { PlanSeats } from "@/lib/actions/plan";

const LABELS: Record<PlanSeats["plan"], string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };

function tone(seats: PlanSeats) {
  if (seats.blocked) return { bar: "bg-rose-500", text: "text-rose-600 dark:text-rose-400" };
  if (seats.overLimit || seats.warn) return { bar: "bg-amber-500", text: "text-amber-600 dark:text-amber-400" };
  return { bar: "bg-primary-600", text: "text-dark-5 dark:text-dark-6" };
}

function message(seats: PlanSeats) {
  if (seats.limit === null) return "Your plan has no employee limit.";
  if (seats.blocked) return "You've reached your limit. Upgrade to add more people — everyone already here keeps their access.";
  if (seats.overLimit) return `You're over your plan's limit. You can add ${seats.remainingBeforeBlock} more before adding is paused.`;
  if (seats.warn) return `You're close to your plan's limit of ${seats.limit} employees.`;
  return `${seats.limit - seats.used} seats free on your plan.`;
}

export function SeatsCard({ seats }: Readonly<{ seats: PlanSeats }>) {
  const t = tone(seats);
  const percent = seats.limit ? Math.min(100, Math.round((seats.used / seats.limit) * 100)) : 0;

  return (
    <section className="card-p h-full" aria-labelledby="seats-title" data-testid="seats-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 id="seats-title" className="section-title">Employees on your plan</h2>
          <p className="text-muted mt-1">{LABELS[seats.plan]} plan{seats.trial ? " (trial)" : ""}</p>
        </div>
        <Link href="/upgrade" className="text-sm font-medium text-primary-600 hover:underline dark:text-primary-400">See plans</Link>
      </div>

      <p className="mt-4 text-2xl font-bold text-dark dark:text-white">
        {seats.used}
        <span className="text-base font-medium text-dark-5 dark:text-dark-6"> / {seats.limit ?? "unlimited"}</span>
      </p>
      {seats.limit !== null && (
        <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-gray-2 dark:bg-dark-3" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100} aria-label="Seats used">
          <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${percent}%` }} />
        </div>
      )}
      <p className={`mt-3 text-sm ${t.text}`}>{message(seats)}</p>
      {seats.trial && (
        <p className="mt-2 text-xs text-dark-5 dark:text-dark-6">
          Trial ends in {seats.trial.daysLeft} day{seats.trial.daysLeft === 1 ? "" : "s"}; then your company moves to Basic (up to 10 employees).
        </p>
      )}
    </section>
  );
}
