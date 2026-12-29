import { requireAuth } from "@/lib/session";
import { getPlanSeats } from "@/lib/actions/plan";
import { getBillingStatus } from "@/lib/actions/billing";
import { UpgradeClient } from "./_components/upgrade-client";
import { PlanStatusCard } from "./_components/plan-status-card";
import { PaymentHistory } from "./_components/payment-history";

export const metadata = { title: "Upgrade Plan" };

export default async function UpgradePage() {
  const user = await requireAuth();
  const [seats, billing] = await Promise.all([getPlanSeats(), getBillingStatus()]);
  // The session's plan can be stale after a change; the seats answer comes from the database.
  const plan = seats?.plan ?? user.plan;
  return (
    <div className="space-y-6">
      {seats && <PlanStatusCard seats={seats} billing={billing} />}
      <UpgradeClient currentPlan={plan} trialing={!!seats?.trial} billing={billing} />
      {billing && <PaymentHistory payments={billing.payments} total={billing.totalPayments} />}
    </div>
  );
}
