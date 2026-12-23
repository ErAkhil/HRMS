import { requireAuth } from "@/lib/session";
import { getPlanSeats } from "@/lib/actions/plan";
import { UpgradeClient } from "./_components/upgrade-client";
import { PlanStatusCard } from "./_components/plan-status-card";

export const metadata = { title: "Upgrade Plan" };

export default async function UpgradePage() {
  const user = await requireAuth();
  const seats = await getPlanSeats();
  // The session's plan can be stale after a change; the seats answer comes from the database.
  const plan = seats?.plan ?? user.plan;
  return (
    <div className="space-y-6">
      {seats && <PlanStatusCard seats={seats} />}
      <UpgradeClient currentPlan={plan} trialing={!!seats?.trial} />
    </div>
  );
}
