/* G6 CB Connect Web Push service worker.
 * Shows only the fixed generic copy sent by the server and opens the
 * authenticated inbox. It never caches pages or data. */
"use strict";

const INBOX_URL = "/dashboard/notifications";
const FALLBACK = { title: "CB Connect", body: "You have a new notice in your inbox." };

function safeText(value, fallback, max) {
  return typeof value === "string" && value.length > 0 && value.length <= max ? value : fallback;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = safeText(data.title, FALLBACK.title, 80);
  const body = safeText(data.body, FALLBACK.body, 160);
  const inboxItemId =
    typeof data.inboxItemId === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(data.inboxItemId)
      ? data.inboxItemId
      : null;
  // Every push must show a notification (Safari revokes permission otherwise).
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/apple-icon",
      badge: "/icon.svg",
      tag: inboxItemId ? `cb-${inboxItemId}` : "cb-notice",
      data: { url: INBOX_URL },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) {
        const url = new URL(client.url);
        if (url.origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(INBOX_URL);
          return;
        }
      }
      await self.clients.openWindow(INBOX_URL);
    })(),
  );
});
