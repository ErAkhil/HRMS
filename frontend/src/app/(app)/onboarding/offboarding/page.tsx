import { getOffboardingRecords, getOffboardingStats, getActiveEmployees } from "@/lib/actions/onboarding";
import { OffboardingClient } from "./_components/offboarding-client";
import { orElse } from "@/lib/or-else";
import { requireAuth } from "@/lib/session";

export const metadata = { title: "Offboarding" };

export default async function OffboardingPage() {
  const user = await requireAuth();
  const [records, stats, activeEmployees] = await Promise.all([
    getOffboardingRecords().catch(orElse([])),
    getOffboardingStats().catch(orElse({
      exitingThisMonth: 0,
      assetsPending: 0,
      exitInterviews: 0,
      completed: 0,
    })),
    getActiveEmployees().catch(orElse([])),
  ]);

  // Managers may start an exit for their reports; only HR may withdraw one (the API refuses others).
  const canCancel = user.role === "HR_ADMIN" || user.role === "SUPER_ADMIN";
  return <OffboardingClient records={records} stats={stats} activeEmployees={activeEmployees} canCancel={canCancel} />;
}
