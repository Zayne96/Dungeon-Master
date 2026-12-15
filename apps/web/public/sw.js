/*
 * D&D Digital service worker: turn reminders (Web Push) and offline play.
 * Pages are fetched from the network first and fall back to the last copy;
 * built assets have hashed names, so a cached copy is always the right one.
 */
const CACHE = "dd-v1";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/ws") return;
  const hashed = /\/assets\/.+-[A-Za-z0-9_-]{8,}\.\w+$/.test(url.pathname);
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE);
      if (hashed) {
        const hit = await cache.match(req);
        if (hit) return hit;
      }
      try {
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      } catch (err) {
        const hit = await cache.match(req, { ignoreSearch: true });
        if (hit) return hit;
        if (req.mode === "navigate") {
          const shell = await cache.match(new URL("./", self.registration.scope).href);
          if (shell) return shell;
        }
        throw err;
      }
    })(),
  );
});

self.addEventListener("push", (event) => {
  let msg = { title: "D&D Digital", body: "The table awaits.", url: "./", tag: "dd" };
  try {
    msg = { ...msg, ...event.data.json() };
  } catch {
    /* a bare push still gets the default nudge */
  }
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body,
      tag: msg.tag,
      renotify: true,
      icon: "./favicon.svg",
      badge: "./favicon.svg",
      data: { url: msg.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url ?? "./", self.registration.scope).href;
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const c of open)
        if (new URL(c.url).origin === self.location.origin) {
          await c.focus();
          return c.navigate(target);
        }
      return self.clients.openWindow(target);
    })(),
  );
});
