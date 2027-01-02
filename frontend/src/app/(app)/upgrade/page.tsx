import { requireAuth } from "@/lib/session";
import { getPlanSeats } from "@/lib/actions/plan";
import { getBillingStatus } from "@/lib/actions/billing";
import { getBillingDetails } from "@/lib/actions/billing-invoice";
import { orElse } from "@/lib/or-else";
import { UpgradeClient } from "./_components/upgrade-client";
import { PlanStatusCard } from "./_components/plan-status-card";
import { PaymentHistory } from "./_components/payment-history";
import { BillingDetailsCard } from "./_components/billing-details-card";

export const metadata = { title: "Upgrade Plan" };

export default async function UpgradePage() {
  const user = await requireAuth();
  const [seats, billing] = await Promise.all([getPlanSeats(), getBillingStatus()]);
  // The session's plan can be stale after a change; the seats answer comes from the database.
  const plan = seats?.plan ?? user.plan;
  // Billing status is null for anyone but HR and super admins, and so are the details.
  const details = billing ? await getBillingDetails().catch(orElse(null)) : null;
  return (
    <div className="space-y-6">
      {seats && <PlanStatusCard seats={seats} billing={billing} />}
      <UpgradeClient currentPlan={plan} trialing={!!seats?.trial} billing={billing} />
      {details && <BillingDetailsCard details={details} />}
      {billing && <PaymentHistory payments={billing.payments} total={billing.totalPayments} />}
    </div>
  );
}
