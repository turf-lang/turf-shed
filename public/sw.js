self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  const { title, body, navigate, tag } = event.data.json().notification;
  event.waitUntil(self.registration.showNotification(title, { body, tag, icon: "/icon-192.png", data: { navigate } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(open(event.notification.data.navigate));
});

/** Uses the page that was used last, so that every notification does not leave another tab. */
async function open(address) {
  const [page] = await self.clients.matchAll({ type: "window" });
  if (!page) return self.clients.openWindow(address);
  await page.focus();
  if (page.url !== address) await page.navigate(address);
}
