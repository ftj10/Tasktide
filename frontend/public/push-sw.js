// INPUT: app shell requests, push payloads, and notification clicks from the browser service worker
// OUTPUT: cached offline shell, displayed system notifications, and window focus behavior
// EFFECT: Delivers offline app startup and backend Web Push alerts for desktop browsers and installed mobile web apps
const CACHE_NAME = "tasktide-app-shell-v4";
const APP_SHELL_URLS = [
  "/",
  "/index.html",
  "/look.js",
  "/manifest.webmanifest",
  "/tasktide.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      await cache.addAll(APP_SHELL_URLS);
      const index = await cache.match("/index.html");
      const html = await index.text();
      const assets = new Set();
      const styles = new Set();
      for (const [tag, kind] of html.matchAll(/<(script|link)\b[^>]*>/gi)) {
        if (kind.toLowerCase() === "link" && !/\srel=["'](?:modulepreload|stylesheet)["']/i.test(tag)) continue;
        const url = tag.match(/\s(?:src|href)=["']([^"']+)["']/i)?.[1];
        if (!url || APP_SHELL_URLS.includes(url)) continue;
        assets.add(url);
        if (/\srel=["']stylesheet["']/i.test(tag)) styles.add(url);
      }
      const fonts = new Set();
      await Promise.allSettled([...assets].map(async url => {
        await cache.add(url);
        if (!styles.has(url)) return;
        const sheet = await cache.match(url);
        const base = new URL(url, self.location.origin);
        for (const [face] of (await sheet.text()).matchAll(/@font-face\s*\{[^}]*\}/gi)) {
          for (const [, path] of face.matchAll(/url\(\s*["']?([^"')]+?)["']?\s*\)/gi)) {
            const font = new URL(path, base);
            if (font.origin === self.location.origin) fonts.add(font.href);
          }
        }
      }));
      await Promise.allSettled([...fonts].map(url => cache.add(url)));
    })
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) =>
      Promise.all(cacheNames.filter((name) => name !== CACHE_NAME).map((name) => caches.delete(name)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.pathname.startsWith("/help-walkthroughs/")) return;
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put("/", copy));
          return response;
        })
        .catch(() => caches.match("/") || caches.match("/index.html"))
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) return cachedResponse;
      return fetch(request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        return response;
      });
    })
  );
});

self.addEventListener("push", (event) => {
  const payload = event.data ? event.data.json() : {};
  const title = payload.title || "TaskTide";
  const options = {
    body: payload.body || "",
    icon: "/tasktide.svg",
    badge: "/tasktide.svg",
    tag: payload.tag || "tasktide",
    data: {
      url: payload.url || "/",
    },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      const nextUrl = event.notification.data?.url || "/";
      const matchedClient = clients.find((client) => "focus" in client);

      if (matchedClient) {
        matchedClient.focus();
        if ("navigate" in matchedClient) {
          return matchedClient.navigate(nextUrl);
        }
        return undefined;
      }

      return self.clients.openWindow(nextUrl);
    })
  );
});
