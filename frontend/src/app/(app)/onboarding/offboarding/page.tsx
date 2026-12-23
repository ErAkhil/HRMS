import { getOffboardingRecords, getOffboardingStats, getActiveEmployees } from "@/lib/actions/onboarding";
import { OffboardingClient } from "./_components/offboarding-client";
import { orElse } from "@/lib/or-else";

export const metadata = { title: "Offboarding" };

export default async function OffboardingPage() {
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

  return <OffboardingClient records={records} stats={stats} activeEmployees={activeEmployees} />;
}
