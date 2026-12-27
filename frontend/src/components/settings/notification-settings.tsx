"use client";

import { useEffect, useState } from "react";
import { usePushNotifications } from "@/hooks/use-push-notifications";
import {
  getUserPreferences,
  updateUserPreferences,
  type UserPreferences,
} from "@/lib/actions/account";
import { runAction, SAVE_FAILED } from "@/lib/run-action";

type NotificationCategoryKey = keyof Omit<UserPreferences["notifications"], "pushEnabled" | "meetingReminders">;

const DEFAULT_NOTIF: UserPreferences["notifications"] = {
  pushEnabled: false,
  leaveApprovals: true,
  performanceReviews: true,
  taskAssignments: true,
  meetingReminders: true,
};

// Each switch decides what the bell shows (and, for leave, which emails you get). Nothing sends meeting reminders,
// so there is no switch for them; the stored meetingReminders key stays harmless. "Overdue tasks" keeps the old
// taskAssignments key.
const NOTIFICATION_OPTIONS: { id: NotificationCategoryKey; label: string; hint: string }[] = [
  { id: "leaveApprovals", label: "Leave", hint: "Requests waiting on you and decisions on yours, in the bell and by email" },
  { id: "performanceReviews", label: "Performance reviews", hint: "Reviews waiting for you, in the bell" },
  { id: "taskAssignments", label: "Overdue tasks", hint: "Your tasks past their due date, in the bell" },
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
    void getUserPreferences().then((p) => setLocalNotif(p.notifications)).catch(() => undefined);
  }, [notifications]);

  const current = notifications ?? localNotif;
  const active = isSubscribed ?? current.pushEnabled;

  async function handleTogglePush() {
    setIsLoading(true);
    try {
      if (active) {
        const success = await unsubscribe();
        setMessage(success ? { type: "success", text: "Notifications disabled" } : { type: "error", text: "Failed to disable notifications" });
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
    const outcome = await runAction(() => updateUserPreferences({ notifications: { [key]: checked } }), SAVE_FAILED);
    if (outcome.ok) {
      setLocalNotif(outcome.data.preferences.notifications);
      return;
    }
    setLocalNotif(prev);
    setMessage({ type: "error", text: outcome.message });
  }

  return (
    <div className="space-y-4">
      {!isSupported ? (
        <div className="rounded-lg border border-amber-2 bg-amber-50 p-4 dark:border-amber-900/30 dark:bg-amber-900/20">
          <p className="text-sm text-amber-800 dark:text-amber-200">
            Browser notifications are not supported in your browser.
          </p>
        </div>
      ) : (
        <div className="flex items-center justify-between rounded-lg border border-gray-3 bg-white p-4 dark:border-dark-3 dark:bg-dark-2">
          <div>
            <h3 className="font-medium text-dark dark:text-white">Browser notifications</h3>
            <p className="text-sm text-dark-5 dark:text-dark-6">
              Shows your unread bell items as notifications from this browser when it syncs. Nothing is sent while the
              browser is closed.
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
            <span>
              <span className="block text-sm font-medium text-dark dark:text-white">{option.label}</span>
              <span className="block text-xs text-dark-5 dark:text-dark-6">{option.hint}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
