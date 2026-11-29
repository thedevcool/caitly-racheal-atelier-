/*
 * The Umi app's offline helper (a service worker for /admin/). It keeps the
 * app on her phone, like the ChatGPT or Claude apps:
 *
 * - The app's code, styles, fonts and icons are kept after the first visit
 *   (their names change with every release, so they never go stale).
 * - The Umi app's screen opens straight from the phone, and is refreshed
 *   quietly in the background for next time.
 * - Other admin pages and chats load fresh when online, and fall back to the
 *   last copy (or the Umi app) when there's no internet.
 * - Nothing she sends is ever stored here, and signing out clears the pages.
 */
const VERSION = "umi-v3";
const STATIC = `${VERSION}-static`;
const PAGES = `${VERSION}-pages`;
const APP = "/admin/chat";

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(STATIC);
      await cache.addAll(["/umi.webmanifest", "/umi/umi-192.png", "/umi/umi-512.png"]).catch(() => {});
      await keepPage(APP).catch(() => {});
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (!key.startsWith(VERSION)) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

/** A signed-in page worth keeping (not a sign-in redirect or an error) */
const keepable = (res) =>
  res && res.ok && res.type === "basic" && !new URL(res.url).pathname.startsWith("/admin/login");

async function keepPage(path) {
  const res = await fetch(path, { credentials: "same-origin" });
  if (keepable(res)) await (await caches.open(PAGES)).put(path, res.clone());
  return res;
}

const isStatic = (url) =>
  url.pathname.startsWith("/_next/static/") ||
  url.pathname.startsWith("/umi/") ||
  url.pathname === "/umi.webmanifest";

const offlinePage = () =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Umi</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#f6f1e8;color:#1a1715;font:16px system-ui;text-align:center;padding:24px"><div><p style="font-size:42px;margin:0">✦</p><p>You’re offline.</p><p style="opacity:.7">Umi will be right here when you’re back online.</p><p><a href="${APP}" style="color:#1a1715">Open Umi</a></p></div>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // messages to Umi always go to the server
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Code, styles, fonts, icons: from the phone, fetched once
  if (isStatic(url)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC);
        const hit = await cache.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      })(),
    );
    return;
  }

  if (!url.pathname.startsWith("/admin")) return;

  // Signing in or out: never kept, and the kept pages are cleared
  if (url.pathname.startsWith("/admin/login")) {
    event.waitUntil(caches.delete(PAGES));
    return;
  }

  // Screens of the app: pages, and the data Next.js fetches for in-app navigation
  const isPage = req.mode === "navigate";
  const isData = req.headers.get("RSC") === "1" || url.searchParams.has("_rsc");
  if (!isPage && !isData) return;
  const key = url.pathname + url.search;

  // The Umi app itself: the fresh screen when online (a saved one may belong to
  // an older version, whose files are gone), the saved copy when offline or if
  // the network is too slow to answer within 3 seconds
  if (isPage && url.pathname === APP && !url.search) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES);
        const fresh = fetch(req)
          .then(async (res) => {
            if (keepable(res)) await cache.put(APP, res.clone());
            else if (res.redirected) await caches.delete(PAGES); // signed out elsewhere
            return res;
          })
          .catch(() => null);
        const slow = new Promise((resolve) => setTimeout(() => resolve("slow"), 3000));
        const first = await Promise.race([fresh, slow]);
        if (first && first !== "slow") return first;
        const hit = await cache.match(APP);
        if (hit) {
          event.waitUntil(fresh);
          return hit;
        }
        return (await fresh) || offlinePage();
      })(),
    );
    return;
  }

  // Everything else: fresh when online (kept for later), the last copy when not
  event.respondWith(
    (async () => {
      const cache = await caches.open(PAGES);
      try {
        const res = await fetch(req);
        if (keepable(res)) cache.put(key, res.clone());
        return res;
      } catch {
        const hit = (await cache.match(key)) || (isPage && (await cache.match(APP)));
        if (hit) return hit;
        return isPage ? offlinePage() : Response.error();
      }
    })(),
  );
});

/* ---------- "Umi replied": a notification when she isn't looking ---------- */
self.addEventListener("push", (event) => {
  let n = {};
  try {
    n = event.data ? event.data.json() : {};
  } catch {}
  event.waitUntil(
    (async () => {
      // She's looking at the app already: the reply is right there, no notification
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      if (open.some((c) => c.visibilityState === "visible" && new URL(c.url).pathname.startsWith("/admin")))
        return;
      await self.registration.showNotification(n.title || "Umi", {
        body: n.body || "Your answer is ready.",
        icon: "/umi/umi-192.png",
        badge: "/umi/umi-192.png",
        tag: n.tag || "umi",
        renotify: true,
        data: { url: n.url || APP },
      });
    })(),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || APP, self.location.origin);
  event.waitUntil(
    (async () => {
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const app = open.find((c) => new URL(c.url).pathname.startsWith("/admin"));
      if (app) {
        await app.focus();
        return app.navigate(url.href).catch(() => self.clients.openWindow(url.href));
      }
      return self.clients.openWindow(url.href);
    })(),
  );
});
