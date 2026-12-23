import { PageHeader } from "@/components/ui/page-header";
import { countAuditLogs } from "@/lib/actions/audit";
import { monthToDate } from "@/lib/month-range";
import {
  getSecuritySettings,
  getWorkflows,
} from "@/lib/actions/admin";
import { getOrganizations } from "@/lib/actions/organizations";
import { getOrgSettings } from "@/lib/actions/org-settings";
import { hasPlanAccess, requireRole } from "@/lib/session";
import { getLifecycleReminders } from "@/lib/actions/lifecycle-reminders";
import { OrgAdminSettingsClient } from "./_components/org-admin-settings-client";
import { SuperAdminSettingsClient } from "./_components/super-admin-settings-client";
import { OrgPreferencesCard } from "./_components/org-preferences-card";
import { LifecycleRemindersCard } from "./_components/lifecycle-reminders-card";
import { orElse } from "@/lib/or-else";

export const metadata = {
  title: "Settings | Monja HRMS",
  description: "Administration controls based on your role scope",
};

function getTimeZones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone");
  return zones.includes("UTC") ? zones : ["UTC", ...zones];
}

export default async function SuperAdminSettingsPage() {
  const user = await requireRole("SUPER_ADMIN", "HR_ADMIN");

  const { from, to } = monthToDate();
  const reminders = hasPlanAccess(user.plan, "PRO_MAX") ? await getLifecycleReminders().catch(orElse(null)) : null;

  if (user.role === "SUPER_ADMIN") {
    const [organizations, workflows, security, auditEventsThisMonth, orgSettings] = await Promise.all([
      getOrganizations(),
      getWorkflows(),
      getSecuritySettings(),
      countAuditLogs({ from, to }),
      getOrgSettings(),
    ]);

    const enabledWorkflows = workflows.filter((workflow) => workflow.isEnabled).length;
    const inactiveUsers = Math.max(security.userCount - security.activeCount, 0);

    return (
      <div className="page-container">
        <PageHeader
          title="Super Admin Settings"
          subtitle="Settings for your own company, and the list of companies using Monja"
        />

        <SuperAdminSettingsClient
          organizations={organizations}
          totalUsers={security.userCount}
          activeUsers={security.activeCount}
          inactiveUsers={inactiveUsers}
          totalWorkflows={workflows.length}
          enabledWorkflows={enabledWorkflows}
          auditEventsThisMonth={auditEventsThisMonth}
          security={security}
        />
        <div className="mt-6">
          <OrgPreferencesCard settings={orgSettings} timeZones={getTimeZones()} />
        </div>
        {reminders && <div className="mt-6"><LifecycleRemindersCard settings={reminders} /></div>}
      </div>
    );
  }

  const [workflows, security, auditEventsThisMonth, orgSettings] = await Promise.all([
    getWorkflows(),
    getSecuritySettings(),
    countAuditLogs({ from, to }),
    getOrgSettings(),
  ]);

  const enabledWorkflows = workflows.filter((workflow) => workflow.isEnabled).length;
  const inactiveUsers = Math.max(security.userCount - security.activeCount, 0);

  return (
    <div className="page-container">
      <PageHeader
        title="Organization Admin Settings"
        subtitle="Organization-level controls for users, workflows, security, and compliance"
        badge={<span className="badge badge-ai">Organization Scope</span>}
      />

      <OrgAdminSettingsClient
        totalUsers={security.userCount}
        activeUsers={security.activeCount}
        inactiveUsers={inactiveUsers}
        totalWorkflows={workflows.length}
        enabledWorkflows={enabledWorkflows}
        auditEventsThisMonth={auditEventsThisMonth}
        security={security}
      />
      <div className="mt-6">
        <OrgPreferencesCard settings={orgSettings} timeZones={getTimeZones()} />
      </div>
      {reminders && <div className="mt-6"><LifecycleRemindersCard settings={reminders} /></div>}
    </div>
  );
}
