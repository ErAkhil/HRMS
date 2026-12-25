"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useToast } from "@/hooks/use-toast";
import { Toast } from "@/components/ui/toast";
import { NotificationSettings } from "@/components/settings/notification-settings";
import { updateUserPreferences, type UserPreferences } from "@/lib/actions/account";
import type { UserRole } from "@/types/domain";
import { runAction } from "@/lib/run-action";

// No email digest is sent and the app shows no online status, so neither is offered; the stored emailDigest and
// showOnlineStatus keys stay harmless. HR always sees performance reviews, so there is no toggle for that either.
const PRIVACY_OPTIONS: { key: keyof UserPreferences["privacy"]; label: string; hint?: string }[] = [
  {
    key: "showInDirectory",
    label: "Show my profile in company directory",
    hint: "When off, colleagues won't find you in the directory, search or org chart. HR and your manager still see you.",
  },
];

interface Props {
  initialPreferences: UserPreferences;
  userRole: UserRole;
}

export function SettingsClient({ initialPreferences, userRole }: Readonly<Props>) {
  const [prefs, setPrefs] = useState<UserPreferences>(initialPreferences);
  const [isPending, startTransition] = useTransition();
  const { toast, setToast } = useToast();

  function savePatch(
    nextPrefs: UserPreferences,
    patch: Parameters<typeof updateUserPreferences>[0],
    successMsg: string,
  ) {
    const previous = prefs;
    setPrefs(nextPrefs);
    startTransition(async () => {
      const res = await runAction(() => updateUserPreferences(patch));
      if (res.ok) {
        setPrefs(res.data.preferences);
        setToast(successMsg);
      } else {
        setPrefs(previous);
        setToast(res.message);
      }
    });
  }

  function handleToggleCategory(
    key: keyof Omit<UserPreferences["notifications"], "pushEnabled">,
    checked: boolean,
  ) {
    const nextNotifications = { ...prefs.notifications, [key]: checked };
    savePatch(
      { ...prefs, notifications: nextNotifications },
      { notifications: { [key]: checked } },
      "Notification preference saved",
    );
  }

  function handlePrivacyToggle(key: keyof UserPreferences["privacy"], checked: boolean) {
    const nextPrivacy = { ...prefs.privacy, [key]: checked };
    savePatch(
      { ...prefs, privacy: nextPrivacy },
      { privacy: { [key]: checked } },
      "Privacy preference saved",
    );
  }

  const securityHref = userRole === "SUPER_ADMIN" ? "/admin/security" : "/profile";
  const securityLabel = userRole === "SUPER_ADMIN" ? "Security Overview" : "Password & Security";

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <div className="space-y-6 lg:col-span-2">
        <div className="rounded-lg border border-gray-3 bg-white p-6 dark:border-dark-3 dark:bg-dark-2">
          <h2 className="mb-4 text-lg font-semibold text-dark dark:text-white">Notifications</h2>
          <NotificationSettings
            notifications={prefs.notifications}
            saving={isPending}
            onToggleCategory={handleToggleCategory}
          />
        </div>

        <div className="rounded-lg border border-gray-3 bg-white p-6 dark:border-dark-3 dark:bg-dark-2">
          <h2 className="mb-4 text-lg font-semibold text-dark dark:text-white">Privacy</h2>
          <div className="space-y-3">
            {PRIVACY_OPTIONS.map((opt) => (
              <label key={opt.key} className="flex cursor-pointer items-start gap-3">
                <input
                  type="checkbox"
                  className="rounded"
                  disabled={isPending}
                  checked={prefs.privacy[opt.key]}
                  onChange={(e) => handlePrivacyToggle(opt.key, e.target.checked)}
                />
                <span className="text-sm text-dark dark:text-white">
                  {opt.label}
                  {opt.hint && <span className="mt-0.5 block text-xs text-dark-5 dark:text-dark-6">{opt.hint}</span>}
                </span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="space-y-4">
        <div className="rounded-lg border border-gray-3 bg-white p-4 dark:border-dark-3 dark:bg-dark-2">
          <h3 className="font-medium text-dark dark:text-white">Profile Linked</h3>
          <p className="mt-2 text-sm text-dark-5 dark:text-dark-6">
            Your account is synced with your organization&apos;s directory.
          </p>
          <Link
            href="/profile"
            className="mt-4 block w-full rounded-lg border border-gray-3 bg-white px-3 py-2 text-center text-sm font-medium text-dark hover:bg-gray-1 dark:border-dark-3 dark:bg-dark-2 dark:text-white dark:hover:bg-dark-3"
          >
            View Profile
          </Link>
        </div>

        <div className="rounded-lg border border-gray-3 bg-white p-4 dark:border-dark-3 dark:bg-dark-2">
          <h3 className="font-medium text-dark dark:text-white">Security &amp; Access</h3>
          <p className="mt-2 text-sm text-dark-5 dark:text-dark-6">
            Review security settings, change your password, or manage active sessions.
          </p>
          <Link
            href={securityHref}
            className="mt-4 block w-full rounded-lg border border-rose-2 bg-rose-50 px-3 py-2 text-center text-sm font-medium text-rose-600 hover:bg-rose-100 dark:border-rose-900/30 dark:bg-rose-900/20 dark:text-rose-400 dark:hover:bg-rose-900/30"
          >
            {securityLabel}
          </Link>
        </div>
      </div>

      <Toast message={toast} />
    </div>
  );
}
