"use client";

import Link from "next/link";
import { NotificationSettings } from "@/components/settings/notification-settings";
import type { SecuritySettings } from "@/lib/actions/admin";
import type { OrgPage } from "@/lib/actions/organizations";
import { PLAN_LABELS, PLAN_OPTIONS } from "../../../admin/organizations/_components/plan-labels";
import { RelativeTime } from "@/components/ui/relative-time";

type SuperAdminSettingsClientProps = {
  organizations: OrgPage;
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  totalWorkflows: number;
  enabledWorkflows: number;
  auditEventsThisMonth: number;
  security: SecuritySettings;
};

type AdminModule = {
  title: string;
  description: string;
  href: string;
  badgeClass: string;
  badgeLabel: string;
};

const adminModules: AdminModule[] = [
  {
    title: "Organizations",
    description: "Create companies, change their plans, and assign an HR admin when one has none.",
    href: "/admin/organizations",
    badgeClass: "badge-pro",
    badgeLabel: "Companies",
  },
  {
    title: "Users & Roles",
    description: "Manage roles and access for the people in your own company.",
    href: "/admin/users",
    badgeClass: "badge-ai",
    badgeLabel: "Access",
  },
  {
    title: "Workflows",
    description: "Enable or disable automations for onboarding, approvals, and reminders.",
    href: "/admin/workflows",
    badgeClass: "badge-warning",
    badgeLabel: "Automation",
  },
  {
    title: "Security",
    description: "See account status and recent sign-ins in your own company.",
    href: "/admin/security",
    badgeClass: "badge-error",
    badgeLabel: "Risk",
  },
  {
    title: "Audit Logs",
    description: "Investigate user actions with searchable and filterable event history.",
    href: "/admin/audit",
    badgeClass: "badge-info",
    badgeLabel: "Compliance",
  },
  {
    title: "Email Log",
    description: "See every notification email the system sent or recorded, and send a test message.",
    href: "/admin/emails",
    badgeClass: "badge-success",
    badgeLabel: "Email",
  },
];

function StatCard({
  label,
  value,
  hint,
}: Readonly<{ label: string; value: string; hint: string }>) {
  return (
    <div className="stat-card">
      <p className="stat-label">{label}</p>
      <p className="stat-value">{value}</p>
      <p className="text-muted mt-1">{hint}</p>
    </div>
  );
}

export function SuperAdminSettingsClient({
  organizations,
  totalUsers,
  activeUsers,
  inactiveUsers,
  totalWorkflows,
  enabledWorkflows,
  auditEventsThisMonth,
  security,
}: Readonly<SuperAdminSettingsClientProps>) {
  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Organizations"
          value={String(organizations.total)}
          hint={`${organizations.needsAdminCount} without an active admin`}
        />
        <StatCard
          label="Your Company's Users"
          value={String(totalUsers)}
          hint={`${activeUsers} active · ${inactiveUsers} inactive`}
        />
        <StatCard
          label="Workflows"
          value={String(totalWorkflows)}
          hint={`${enabledWorkflows} currently enabled`}
        />
        <StatCard
          label="Audit Events"
          value={String(auditEventsThisMonth)}
          hint="Captured in current month"
        />
      </section>

      <section className="card-p">
        <div className="page-header">
          <div>
            <h2 className="section-title">Administration Modules</h2>
            <p className="text-muted mt-1">Apart from Organizations, these cover your own company only.</p>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {adminModules.map((module) => (
            <article key={module.href} className="card border border-gray-2 p-4 dark:border-dark-3">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-body-medium">{module.title}</h3>
                <span className={`badge ${module.badgeClass}`}>{module.badgeLabel}</span>
              </div>
              <p className="text-muted mt-2 min-h-10">{module.description}</p>
              <Link href={module.href} className="btn-primary mt-4 w-full justify-center">
                Open Module
              </Link>
            </article>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card-p">
          <h2 className="section-title">Organization Plans</h2>
          <p className="text-muted mt-1">How many companies are on each plan.</p>

          <div className="mt-4 space-y-3">
            {PLAN_OPTIONS.map((plan) => (
              <div key={plan} className="flex items-center justify-between gap-3 rounded-lg border border-gray-2 p-3 dark:border-dark-3">
                <p className="text-body-medium">{PLAN_LABELS[plan]}</p>
                <span className="badge badge-gray">{organizations.planCounts[plan]}</span>
              </div>
            ))}
          </div>

          <Link href="/admin/organizations" className="btn-secondary mt-4 w-full justify-center">
            Manage Organizations
          </Link>
        </section>

        <section className="card-p">
          <h2 className="section-title">Security Activity Snapshot</h2>
          <p className="text-muted mt-1">Recent sign-ins in your own company.</p>

          <div className="mt-4 space-y-3">
            {security.recentLogins.length === 0 && (
              <p className="text-muted rounded-lg border border-dashed border-gray-3 p-3 dark:border-dark-3">
                No login activity has been recorded yet.
              </p>
            )}
            {security.recentLogins.slice(0, 5).map((login) => (
              <div
                key={`${login.email}-${login.lastLoginAt ?? "never"}`}
                className="rounded-lg border border-gray-2 p-3 dark:border-dark-3"
              >
                <div className="flex items-center justify-between gap-3">
                  <p className="text-body-medium">{login.email}</p>
                  <span className="badge badge-gray">{login.role.replace("_", " ")}</span>
                </div>
                <p className="text-muted mt-1">Last login: <RelativeTime value={login.lastLoginAt} /></p>
              </div>
            ))}
          </div>

          <Link href="/admin/security" className="btn-secondary mt-4 w-full justify-center">
            Open Security Settings
          </Link>
        </section>
      </div>

      <section className="card-p">
        <h2 className="section-title">Notification Preferences</h2>
        <p className="text-muted mt-1">
          Configure browser push notifications for urgent admin tasks, approvals, and workflow alerts.
        </p>
        <div className="mt-4">
          <NotificationSettings />
        </div>
      </section>
    </div>
  );
}
