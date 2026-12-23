import { getAvailableEmployees, getOnboardingRecords, getOnboardingStats } from "@/lib/actions/onboarding";
import { OnboardingPageClient } from "./_components/onboarding-page-client";

export const metadata = { title: "Onboarding" };

export default async function OnboardingPage() {
  const [records, stats, availableEmployees] = await Promise.all([
    getOnboardingRecords(),
    getOnboardingStats(),
    getAvailableEmployees(),
  ]);

  return <OnboardingPageClient records={records} stats={stats} availableEmployees={availableEmployees} />;
}
