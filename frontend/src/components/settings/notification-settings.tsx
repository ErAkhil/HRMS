"use client";

import { useEffect, useState } from "react";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import {
  getUserPreferences,
  updateUserPreferences,
  type UserPreferences,
} from "@/lib/actions/account";

type NotificationCategoryKey = keyof Omit<UserPreferences["notifications"], "pushEnabled">;

const DEFAULT_NOTIF: UserPreferences["notifications"] = {
  pushEnabled: false,
  leaveApprovals: true,
  performanceReviews: true,
  taskAssignments: true,
  meetingReminders: true,
};

const NOTIFICATION_OPTIONS: { id: NotificationCategoryKey; label: string }[] = [
  { id: "leaveApprovals", label: "Leave Approvals" },
  { id: "performanceReviews", label: "Performance Reviews" },
  { id: "taskAssignments", label: "Task Assignments" },
  { id: "meetingReminders", label: "Meeting Reminders" },
];

async function enableNotifications(
  permission: NotificationPermission,
  requestPermission: () => Promise<boolean>,
  subscribe: () => Promise<boolean>,
) {
  const hasPermission = permission === "granted" ? true : await requestPermission();
  if (!hasPermission) return { type: "error" as const, text: "Notification permission denied" };

  const success = await subscribe();
  return success
    ? { type: "success" as const, text: "Notifications enabled" }
    : { type: "error" as const, text: "Failed to enable notifications" };
}

interface Props {
  notifications?: UserPreferences["notifications"];
  saving?: boolean;
  onToggleCategory?: (key: NotificationCategoryKey, checked: boolean) => void;
}

export function NotificationSettings({ notifications, saving, onToggleCategory }: Readonly<Props>) {
  const { isSupported, permission, isSubscribed, requestPermission, subscribe, unsubscribe } =
    usePushNotifications();
  const [localNotif, setLocalNotif] = useState<UserPreferences["notifications"]>(
    notifications ?? DEFAULT_NOTIF,
  );
  const [isLoading, setIsLoading] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string }>();

  useEffect(() => {
    if (notifications) {
      setLocalNotif(notifications);
      return;
    }
    void getUserPreferences().then((p) => setLocalNotif(p.notifications));
  }, [notifications]);

  const current = notifications ?? localNotif;
  const active = isSubscribed || current.pushEnabled;

  async function handleTogglePush() {
    setIsLoading(true);
    try {
      if (active) {
        const success = await unsubscribe();
        if (success) setMessage({ type: "success", text: "Notifications disabled" });
      } else {
        setMessage(await enableNotifications(permission, requestPermission, subscribe));
      }
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Something went wrong",
      });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCategoryChange(key: NotificationCategoryKey, checked: boolean) {
    if (onToggleCategory) {
      onToggleCategory(key, checked);
      return;
    }
    const prev = localNotif;
    setLocalNotif({ ...prev, [key]: checked });
    const res = await updateUserPreferences({ notifications: { [key]: checked } });
    if (res.ok) setLocalNotif(res.preferences.notifications);
    else setLocalNotif(prev);
  }

  return (
    <div className="space-y-4">
      {!isSupported ? (
        <div className="rounded-lg border border-amber-2 bg-amber-50 p-4 dark:border-amber-900/30 dark:bg-amber-900/20">
          <p className="text-sm text-amber-800 dark:text-amber-200">
            Push notifications are not supported in your browser.
          </p>
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-gray-3 bg-white p-4 dark:border-dark-3 dark:bg-dark-2">
          <div>
            <h3 className="font-medium text-dark dark:text-white">Push Notifications</h3>
            <p className="text-sm text-dark-5 dark:text-dark-6">
              Get alerts for approvals, task assignments, and updates
            </p>
          </div>
          <button
            type="button"
            onClick={handleTogglePush}
            disabled={isLoading}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ${
              active
                ? "bg-rose-600 text-white hover:bg-rose-700"
                : "bg-primary-600 text-white hover:bg-primary-700"
            }`}
          >
            {isLoading ? "..." : active ? "Disable" : "Enable"}
          </button>
        </div>
      )}

      {message && (
        <div
          className={`rounded-lg p-3 text-sm ${
            message.type === "success"
              ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/20 dark:text-emerald-200"
              : "bg-rose-50 text-rose-700 dark:bg-rose-900/20 dark:text-rose-200"
          }`}
        >
          {message.text}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {NOTIFICATION_OPTIONS.map((option) => (
          <label
            key={option.id}
            htmlFor={`notify-${option.id}`}
            className="flex cursor-pointer items-center gap-3 rounded-lg border border-gray-3 p-3 dark:border-dark-3"
          >
            <input
              id={`notify-${option.id}`}
              type="checkbox"
              className="rounded"
              disabled={saving}
              checked={current[option.id]}
              onChange={(e) => void handleCategoryChange(option.id, e.target.checked)}
            />
            <span className="text-sm font-medium text-dark dark:text-white">{option.label}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
