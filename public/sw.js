// Shows the bill. It says "you closed the tab" only after checking that you did.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("push", (event) => {
  const { run, level, server } = event.data.json();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((pages) => {
      const open = pages.some((page) => new URL(page.url).pathname === `/run/${run}`);
      return self.registration.showNotification(`${level} charged you $49.99`, {
        body: open ? "Time ran out. Pretend money." : "You closed the tab. We charged you anyway. Pretend money.",
        icon: "/icon-192.png",
        tag: run,
        data: `/run/${run}`,
      });
    }).then(() =>
      // Tell the server it was shown. Nothing depends on this arriving.
      fetch(`${server}/api/mutation`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path: "bells:shown", args: { run }, format: "json" }),
      }).catch(() => {}),
    ),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((pages) => {
      const page = pages.find((p) => new URL(p.url).pathname === event.notification.data);
      return page ? page.focus() : self.clients.openWindow(event.notification.data);
    }),
  );
});
