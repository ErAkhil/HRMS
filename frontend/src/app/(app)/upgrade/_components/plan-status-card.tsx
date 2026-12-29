import type { PlanSeats } from "@/lib/actions/plan";
import type { BillingStatus } from "@/lib/actions/billing";
import { ExpiryBanner } from "./expiry-banner";

const LABELS: Record<PlanSeats["plan"], string> = { BASIC: "Basic", PRO: "Pro", PRO_PLUS: "Pro+", PRO_MAX: "Pro Max" };

function Stat({ label, value, note, tone = "" }: Readonly<{ label: string; value: string; note?: string; tone?: string }>) {
  return (
    <div className="rounded-xl border border-gray-3 p-4 dark:border-dark-3">
      <p className="text-xs font-medium uppercase tracking-wide text-dark-5 dark:text-dark-6">{label}</p>
      <p className={`mt-1 text-lg font-bold text-dark dark:text-white ${tone}`}>{value}</p>
      {note && <p className="mt-1 text-xs text-dark-5 dark:text-dark-6">{note}</p>}
    </div>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function BillingStat({ billing }: Readonly<{ billing: BillingStatus | null }>) {
  if (!billing?.enabled) {
    return <Stat label="Billing" value="By email" note="Choose a plan below and we'll set it up with you." />;
  }
  return billing.expiresAt
    ? <Stat label="Paid until" value={day(billing.expiresAt)} tone={billing.expiryWarning ? "text-amber-600 dark:text-amber-400" : ""} note="Renew below by card, UPI or netbanking." />
    : <Stat label="Billing" value="Pay online" note="Pay below by card, UPI or netbanking through Razorpay." />;
}

export function PlanStatusCard({ seats, billing = null }: Readonly<{ seats: PlanSeats; billing?: BillingStatus | null }>) {
  const seatTone = seats.blocked ? "text-rose-600 dark:text-rose-400" : seats.overLimit || seats.warn ? "text-amber-600 dark:text-amber-400" : "";
  let seatNote = "No limit on this plan";
  if (seats.limit !== null) {
    if (seats.blocked) seatNote = "Limit reached: upgrade to add more people. Nobody loses access.";
    else if (seats.overLimit) seatNote = `Over the limit: ${seats.remainingBeforeBlock} more can be added before adding is paused.`;
    else seatNote = `${seats.limit - seats.used} seats free`;
  }

  return (
    <section className="card-p" aria-label="Your plan" data-testid="plan-status">
      <ExpiryBanner billing={billing} />
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Current plan" value={LABELS[seats.plan]} note={seats.trial ? "Free trial" : undefined} />
        <Stat label="Employees" value={`${seats.used} / ${seats.limit ?? "unlimited"}`} note={seatNote} tone={seatTone} />
        {seats.trial ? (
          <Stat
            label="Trial"
            value={seats.trial.daysLeft === 0 ? "Ends today" : `${seats.trial.daysLeft} day${seats.trial.daysLeft === 1 ? "" : "s"} left`}
            note={`Ends ${new Date(seats.trial.trialEndsAt).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}. Then your company moves to Basic; nothing is deleted.`}
            tone={seats.trial.daysLeft <= 3 ? "text-amber-600 dark:text-amber-400" : ""}
          />
        ) : (
          <BillingStat billing={billing} />
        )}
      </div>
    </section>
  );
}
