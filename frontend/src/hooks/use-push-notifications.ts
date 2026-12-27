"use client";

import { useEffect, useState } from "react";
import { pushNotificationService, type PushNotificationOptions } from "@/lib/services/push-notifications";

export interface UsePushNotificationsReturn {
  readonly isSupported: boolean;
  readonly permission: NotificationPermission;
  /** What this page last turned the switch to; null until it is changed here. */
  readonly isSubscribed: boolean | null;
  readonly requestPermission: () => Promise<boolean>;
  readonly subscribe: () => Promise<boolean>;
  readonly unsubscribe: () => Promise<boolean>;
  readonly sendNotification: (options: PushNotificationOptions) => Promise<void>;
}

/** Browser notifications: permission plus the Settings switch the service worker's sync honours. */
export function usePushNotifications(): UsePushNotificationsReturn {
  const [isSupported, setIsSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState<boolean | null>(null);

  useEffect(() => {
    const supported = pushNotificationService.isSupported();
    setIsSupported(supported);
    if (supported) {
      setPermission(Notification.permission);
      void pushNotificationService.init();
    }
  }, []);

  const requestPermission = async (): Promise<boolean> => {
    const granted = await pushNotificationService.requestPermission();
    setPermission(Notification.permission || "default");
    return granted;
  };

  const subscribe = async (): Promise<boolean> => {
    const ok = await pushNotificationService.enable();
    if (ok) setIsSubscribed(true);
    return ok;
  };

  const unsubscribe = async (): Promise<boolean> => {
    const ok = await pushNotificationService.disable();
    if (ok) setIsSubscribed(false);
    return ok;
  };

  const sendNotification = (options: PushNotificationOptions) => pushNotificationService.sendNotification(options);

  return { isSupported, permission, isSubscribed, requestPermission, subscribe, unsubscribe, sendNotification };
}
