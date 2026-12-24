// BookVerse service worker — minimal and hand-written (no bundler plugin
// like Workbox). Two jobs:
//   1. Makes the app installable ("Add to Home Screen" / desktop install)
//      on browsers that require an active service worker for that.
//   2. Runtime-caches same-origin requests so pages you've already opened
//      still load if you lose connection, and shows the reading-reminder
//      notifications (see src/lib/reading-reminder.ts).
//
// It deliberately does NOT try to precache the app's hashed JS/CSS
// bundles — those filenames change on every deploy, and reliably
// precaching them without a build-time tool (Workbox's Vite/webpack
// plugins) is fragile. Offline support here is "best effort for pages
// you've already visited," not full offline-first.

const CACHE_NAME = "bookverse-v3";
const SHARE_CACHE = "bookverse-share";
const STATIC_ASSETS = ["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .catch(() => {}),
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME && k !== SHARE_CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

// "Compartilhar → BookVerse" (manifest share_target): keep the shared
// files for the page, then open the import screen that picks them up.
async function receiveShare(request) {
  try {
    const form = await request.formData();
    const cache = await caches.open(SHARE_CACHE);
    let n = 0;
    for (const file of form.getAll("files")) {
      if (typeof file === "string") continue;
      await cache.put(
        `/__shared/${Date.now()}-${n++}`,
        new Response(file, {
          headers: {
            "content-type": file.type || "application/octet-stream",
            "x-file-name": encodeURIComponent(file.name || "livro"),
          },
        }),
      );
    }
    const link = form.get("url") || form.get("text");
    const target =
      n > 0 || !link ? "/adicionar?compartilhado=1" : `/adicionar?link=${encodeURIComponent(link)}`;
    return Response.redirect(target, 303);
  } catch {
    return Response.redirect("/adicionar", 303);
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const shareUrl = new URL(request.url);
  if (
    request.method === "POST" &&
    shareUrl.origin === self.location.origin &&
    shareUrl.pathname === "/compartilhar"
  ) {
    event.respondWith(receiveShare(request));
    return;
  }
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  // Never intercept cross-origin calls (Firebase, Google Books, Open
  // Library, Gutenberg, etc.) — those already have their own retry/
  // fallback logic in the app, doubling up here would only confuse it.
  if (url.origin !== self.location.origin) return;
  // Google sign-in pages (/__/auth/…) carry one-time codes in their
  // address: they always go to the network and never into the cache.
  if (url.pathname.startsWith("/__/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((res) => {
          const copy = res.clone();
          caches
            .open(CACHE_NAME)
            .then((cache) => cache.put(request, copy))
            .catch(() => {});
          return res;
        })
        .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then(
      (cached) =>
        cached ||
        fetch(request)
          .then((res) => {
            if (res.ok) {
              const copy = res.clone();
              caches
                .open(CACHE_NAME)
                .then((cache) => cache.put(request, copy))
                .catch(() => {});
            }
            return res;
          })
          .catch(() => cached),
    ),
  );
});

// Lumi's daily reminder arrives here as a push (Firebase Cloud Messaging,
// sent by the `sendReadingReminders` Cloud Function), even with the app
// closed. Messages are data-only: this worker always shows them itself,
// which iOS requires for every push.
self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { data: { body: event.data ? event.data.text() : "" } };
  }
  const data = payload.data || {};
  const note = payload.notification || {};
  const title = data.title || note.title || "Lumi 🦉";
  const body = data.body || note.body || "Um capítulo te espera. Que tal 10 minutinhos agora?";
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      // Comments on an indicação get their own tag, so they don't replace
      // the daily reminder (and one conversation stays one notification).
      tag: data.tag || "bookverse-reading-reminder",
      renotify: !!data.tag,
      data: { url: data.url || "/" },
    }),
  );
});

// Reminder notifications (push, or the in-app nudge in
// src/lib/reading-reminder.ts): a tap focuses an open BookVerse tab on the
// right screen, or opens one.
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientsArr) => {
      const existing = clientsArr.find((c) => "focus" in c);
      if (existing) {
        return existing
          .focus()
          .then((c) => (c && c.url !== url && "navigate" in c ? c.navigate(url) : c));
      }
      return self.clients.openWindow(url);
    }),
  );
});
