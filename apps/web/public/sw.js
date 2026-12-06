/*
 * LOTUS service worker: a background script the browser runs beside the page, which lets the
 * patient app install like a phone app and open without a network.
 *  - The app shell (the pages, scripts, styles and icons needed to start the app) and the
 *    zero-knowledge circuit files are cached, so proving works offline.
 *  - Page navigations are network-first with a cached fallback.
 *  - API calls (sessions, documents, anonymous relay submissions) always go to the network.
 * Recall matching needs the decrypted secret, so it runs in the page (on open and every 30 s),
 * never in the worker; the worker only shows the notification.
 *
 * This file is a template. The build (vite.config.ts, offlineShell) replaces the placeholder in
 * PRECACHE below with the list of hashed bundle files, which change name on every release.
 */

// Changing this name makes every installed copy drop its old cache on the next visit.
const CACHE = "lotus-web-v4";
const PRECACHE = [
  "/",
  "/patient",
  "/verify",
  "/guardian",
  "/manifest.webmanifest",
  "/theme-init.js",
  "/favicon.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png",
  "/zk/lotus_membership.wasm",
  "/zk/lotus_final.zkey",
  ...__ASSET_LIST__,
];

self.addEventListener("install", (event) => {
  // Fill the cache, then take over straight away instead of waiting for old tabs to close.
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  // Delete caches left by earlier releases, then control the pages that are already open.
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))),
      )
      .then(() => self.clients.claim()),
  );
});

/** Pages: try the network for the freshest copy; offline, fall back to the cached patient app. */
function networkFirstPage(request) {
  return fetch(request).catch(() =>
    caches.match("/patient").then((cached) => cached || caches.match("/")),
  );
}

/**
 * Files: answer from the cache when possible. Otherwise fetch, and keep a copy of bundles and
 * circuit files so they are there next time, even offline.
 */
function cacheFirstFile(request, url) {
  return caches.match(request).then(
    (hit) =>
      hit ||
      fetch(request).then((response) => {
        if (
          response.ok &&
          (url.pathname.startsWith("/assets/") || url.pathname.startsWith("/zk/"))
        ) {
          // A response body can be read only once: one copy goes to the cache, one to the page.
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      }),
  );
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Returning without respondWith lets the browser handle the request normally.
  if (event.request.method !== "GET" || url.origin !== self.location.origin) return;
  // Sessions, protected documents, staff queries and anonymous submissions never enter caches.
  if (url.pathname.startsWith("/api/")) return;

  if (event.request.mode === "navigate") {
    event.respondWith(networkFirstPage(event.request));
    return;
  }
  event.respondWith(cacheFirstFile(event.request, url));
});

self.addEventListener("notificationclick", (event) => {
  // Tapping a recall notification brings an open LOTUS window forward, or opens the patient app.
  event.notification.close();
  event.waitUntil(
    self.clients
      .matchAll({ type: "window" })
      .then((windows) => (windows[0] ? windows[0].focus() : self.clients.openWindow("/patient"))),
  );
});
