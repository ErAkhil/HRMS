import type { BillingStatus } from "@/lib/actions/billing";

const DAY_MS = 24 * 60 * 60 * 1000;
const day = (d: Date) => d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function ExpiryBanner({ billing }: Readonly<{ billing: BillingStatus | null }>) {
  if (!billing?.expiryWarning || !billing.expiresAt) return null;
  const end = new Date(billing.expiresAt);
  const lowered = new Date(end.getTime() + billing.graceDays * DAY_MS);
  const how = billing.enabled ? "Renew below to keep every feature." : "Email sales@monja.app to renew.";
  return (
    <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300">
      {billing.inGrace
        ? `Your paid plan ended on ${day(end)}. Your company moves to Basic on ${day(lowered)} unless you renew; nothing is deleted. ${how}`
        : `Your paid plan ends on ${day(end)}. ${how}`}
    </div>
  );
}
