/**
 * Service worker for browser notifications.
 * The server sends no Web Push, so there is no "push" listener: notifications come only from the
 * background sync below, which replays unread bell items from /api/notifications/pending
 * (that route returns nothing while the Settings switch is off).
 */

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  const url = data.url || "/";

  if (event.action === "close") {
    return;
  }

  event.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url === url && "focus" in client) {
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(url);
        }
      }),
  );
});

self.addEventListener("sync", (event) => {
  if (event.tag === "sync-notifications") {
    event.waitUntil(
      fetch("/api/notifications/pending")
        .then((res) => res.json())
        .then((notifications) => {
          notifications.forEach((notif) => {
            self.registration.showNotification(notif.title, {
              body: notif.body,
              icon: notif.icon || "/images/logo/logo-icon.svg",
              badge: notif.badge || "/images/logo/logo-icon.svg",
              tag: notif.tag,
              data: notif.data,
            });
          });
        })
        .catch(() => {
          // Offline, retry later
          self.registration.sync.register("sync-notifications");
        }),
    );
  }
});
