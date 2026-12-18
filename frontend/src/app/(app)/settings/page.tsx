import { requireAuth } from "@/lib/session";
import { getUserPreferences } from "@/lib/actions/account";
import { PageHeader } from "@/components/ui/page-header";
import { SettingsClient } from "./_components/settings-client";

export const metadata = {
  title: "Settings | Monja HRMS",
  description: "Manage your preferences and settings",
};

export default async function SettingsPage() {
  const [user, initialPreferences] = await Promise.all([requireAuth(), getUserPreferences()]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        subtitle="Manage your preferences, notifications, and privacy"
      />
      <SettingsClient initialPreferences={initialPreferences} userRole={user.role} />
    </div>
  );
}
