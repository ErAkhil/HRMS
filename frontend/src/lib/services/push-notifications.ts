/**
 * Browser notifications through the service worker's background sync.
 * The server sends no Web Push, so there is no push subscription: turning notifications on stores
 * pushEnabled and asks the browser to sync, and the service worker then shows unread bell items.
 */

export interface PushNotificationOptions {
  readonly title: string;
  readonly body?: string;
  readonly icon?: string;
  readonly badge?: string;
  readonly tag?: string;
  readonly requireInteraction?: boolean;
  readonly data?: Record<string, unknown>;
}

const SYNC_TAG = "sync-notifications";

type SyncCapableRegistration = ServiceWorkerRegistration & {
  readonly sync?: { register(tag: string): Promise<void> };
};

class PushNotificationService {
  private registration: SyncCapableRegistration | null = null;

  isSupported(): boolean {
    return typeof window !== "undefined" && "serviceWorker" in navigator && "Notification" in window;
  }

  async init(): Promise<boolean> {
    if (!this.isSupported()) return false;
    try {
      this.registration = await navigator.serviceWorker.register("/sw.js");
      return true;
    } catch {
      return false;
    }
  }

  async requestPermission(): Promise<boolean> {
    if (!("Notification" in window)) return false;
    if (Notification.permission === "granted") return true;
    if (Notification.permission !== "denied") {
      return (await Notification.requestPermission()) === "granted";
    }
    return false;
  }

  /** Turns the Settings switch on and asks the browser to replay unread items when it syncs. */
  async enable(): Promise<boolean> {
    if (!this.registration) await this.init();
    if (!this.registration) return false;
    const res = await fetch("/api/notifications/subscribe", { method: "POST" });
    if (!res.ok) return false;
    // Background Sync is not in every browser; without it the switch is stored but nothing is replayed.
    await this.registration.sync?.register(SYNC_TAG).catch(() => undefined);
    return true;
  }

  async disable(): Promise<boolean> {
    const res = await fetch("/api/notifications/unsubscribe", { method: "POST" });
    return res.ok;
  }

  /** A notification from this page, no server involved. */
  async sendNotification(options: Readonly<PushNotificationOptions>): Promise<void> {
    if (!this.registration) await this.init();
    if (Notification.permission === "granted" && this.registration) {
      await this.registration.showNotification(options.title, {
        body: options.body,
        icon: options.icon || "/images/logo/logo-icon.svg",
        badge: options.badge || "/images/logo/logo-icon.svg",
        tag: options.tag,
        requireInteraction: options.requireInteraction ?? false,
        data: options.data,
      });
    }
  }
}

export const pushNotificationService = new PushNotificationService();
