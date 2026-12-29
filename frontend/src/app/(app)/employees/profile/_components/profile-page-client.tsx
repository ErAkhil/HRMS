"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { resetEmployeePassword, type EmployeeProfile, type SalaryHistory } from "@/lib/actions/employees";
import { TempPasswordModal } from "../../_components/temp-password-modal";
import { type SerializedReview } from "@/lib/actions/performance";
import { ProfileHeroCard } from "./profile-hero-card";
import { EditProfileModal } from "./edit-profile-modal";
import { DeactivateModal } from "./deactivate-modal";
import { OverviewTab } from "./tabs/overview-tab";
import { PerformanceTab } from "./tabs/performance-tab";
import { LeaveTab } from "./tabs/leave-tab";
import { DocumentsTab } from "./tabs/documents-tab";
import { runAction } from "@/lib/run-action";
import { StatutoryIdsCard } from "./statutory-ids-card";

type Tab = "overview" | "performance" | "leave" | "documents";

const TABS: { key: Tab; label: string }[] = [
  { key: "overview", label: "Overview" },
  { key: "performance", label: "Performance" },
  { key: "leave", label: "Leave History" },
  { key: "documents", label: "Documents" },
];

interface Props {
  employee: EmployeeProfile;
  departments: { id: string; name: string }[];
  reviews: SerializedReview[];
  /** Null when this viewer may not see it. */
  salaryHistory: SalaryHistory | null;
  canManage: boolean;
  /** May reset this person's password and deactivate them. */
  canManageLogin: boolean;
  isSelf: boolean;
  canSeeReviews: boolean;
  /** Office locations for the payroll details card; null hides the card. */
  offices: { id: string; name: string }[] | null;
}

export function ProfilePageClient({ employee, departments, reviews, salaryHistory, canManage, canManageLogin, isSelf, canSeeReviews, offices }: Readonly<Props>) {
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [showEdit, setShowEdit] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const [showDeactivate, setShowDeactivate] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [credentials, setCredentials] = useState<{ email: string; password: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function handleResetPassword() {
    if (!confirm(`Reset the password for ${employee.firstName} ${employee.lastName}? Their current password will stop working.`)) return;
    setActionError(null);
    startTransition(async () => {
      const result = await runAction(() => resetEmployeePassword(employee.id));
      if (result.ok) setCredentials({ email: result.data.email, password: result.data.tempPassword });
      else setActionError(result.message);
    });
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex items-center gap-1.5 text-xs text-dark-5 dark:text-dark-6">
          <Link href="/employees" className="hover:text-primary-600 dark:hover:text-primary-400">Employees</Link>
          <span>/</span>
          <span className="text-dark dark:text-white">{employee.firstName} {employee.lastName}</span>
        </nav>
        {canManage && (isSelf || !employee.isOwner) && (
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowEdit(true)}
            className="rounded-lg border border-gray-3 bg-white px-4 py-2 text-sm font-medium text-dark hover:bg-gray-2 dark:border-dark-3 dark:bg-dark-2 dark:text-white"
          >
            Edit Profile
          </button>
          {(isSelf || canManageLogin) && (
          <div className="relative">
            <button
              onClick={() => setShowMenu((v) => !v)}
              className="rounded-lg border border-gray-3 bg-white px-4 py-2 text-sm font-medium text-dark hover:bg-gray-2 dark:border-dark-3 dark:bg-dark-2 dark:text-white"
            >
              &bull;&bull;&bull;
            </button>
            {showMenu && (
              <div className="absolute right-0 top-10 z-20 w-48 overflow-hidden rounded-xl border border-gray-3 bg-white shadow-floating dark:border-dark-3 dark:bg-dark-2" onMouseLeave={() => setShowMenu(false)}>
                {canManageLogin && (
                  <button
                    onClick={() => { setShowMenu(false); handleResetPassword(); }}
                    disabled={isPending}
                    className="block w-full px-4 py-2.5 text-left text-sm text-dark hover:bg-gray-2 dark:text-white dark:hover:bg-dark-3 disabled:opacity-50"
                  >
                    Reset Password
                  </button>
                )}
                {canManageLogin && (
                  <button
                    onClick={() => { setShowMenu(false); setActionError(null); setShowDeactivate(true); }}
                    disabled={isPending}
                    className="block w-full px-4 py-2.5 text-left text-sm text-rose-600 hover:bg-gray-2 dark:hover:bg-dark-3 disabled:opacity-50"
                  >
                    Deactivate Account
                  </button>
                )}
                {isSelf && (
                  <Link href="/profile" className="block px-4 py-2.5 text-sm text-dark hover:bg-gray-2 dark:text-white dark:hover:bg-dark-3">
                    Change my password
                  </Link>
                )}
              </div>
            )}
          </div>
          )}
        </div>
        )}
      </div>

      {actionError && (
        <p role="alert" className="rounded-lg bg-rose-50 px-4 py-2.5 text-sm text-rose-700 dark:bg-rose-900/20 dark:text-rose-300">{actionError}</p>
      )}

      <ProfileHeroCard employee={employee} />

      {offices && <StatutoryIdsCard employee={employee} />}

      <div className="rounded-xl bg-white shadow-card dark:bg-dark-2 dark:border dark:border-dark-3">
        <div className="flex gap-6 overflow-x-auto border-b border-gray-3 px-6 dark:border-dark-3">
          {TABS.filter((tab) => canSeeReviews || tab.key !== "performance").map(({ key, label }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={`shrink-0 border-b-2 py-3.5 text-sm font-medium transition-colors ${
                activeTab === key
                  ? "border-primary-600 text-primary-600 dark:border-primary-400 dark:text-primary-400"
                  : "border-transparent text-dark-5 hover:text-dark dark:text-dark-6 dark:hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="p-6">
          {activeTab === "overview" && (
            <OverviewTab employee={employee} salaryHistory={salaryHistory} onGoToPerformance={canSeeReviews ? () => setActiveTab("performance") : undefined} onGoToLeave={() => setActiveTab("leave")} />
          )}
          {activeTab === "performance" && <PerformanceTab reviews={reviews} />}
          {activeTab === "leave" && <LeaveTab leaveBalances={employee.leaveBalances} />}
          {activeTab === "documents" && <DocumentsTab />}
        </div>
      </div>

      {showEdit && (
        <EditProfileModal
          employee={employee} isSelf={isSelf} hasUpcomingSalary={salaryHistory?.items.some((r) => r.status === "UPCOMING") ?? false}
          departments={departments}
          offices={offices}
          onClose={() => setShowEdit(false)}
        />
      )}

      {showDeactivate && <DeactivateModal employee={employee} onClose={() => setShowDeactivate(false)} />}

      {credentials && (
        <TempPasswordModal
          title="Password Reset"
          email={credentials.email}
          password={credentials.password}
          onDone={() => setCredentials(null)}
        />
      )}
    </div>
  );
}
