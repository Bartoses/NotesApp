// Offline support: the app shell and static assets are cached so SB opens
// with no connection. Notes themselves live in IndexedDB on the device.
const CACHE = "sb-v3";
const SHELL = ["/", "/manifest.webmanifest", "/icon.svg?v=2", "/pwa-icon/192?v=2", "/pwa-icon/180?v=2"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

// The 7am brief.
self.addEventListener("push", (e) => {
  const m = e.data ? e.data.json() : { title: "SB", body: "" };
  e.waitUntil(self.registration.showNotification(m.title, { body: m.body, icon: "/pwa-icon/192?v=2", tag: "brief" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((w) => (w[0] ? w[0].focus() : self.clients.openWindow("/"))),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return;

  // Pages: network first so updates arrive, fall back to cached shell offline.
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          // Only the app itself is the offline copy, not other pages.
          if (res.ok && url.pathname === "/") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put("/", copy));
          }
          return res;
        })
        .catch(() => caches.match("/")),
    );
    return;
  }
  // Static assets: cache first (Next.js asset names are content-hashed).
  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});
