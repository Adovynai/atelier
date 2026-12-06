// Bump CACHE whenever app files change so installed copies update (scripts/check-release.py checks this).
const CACHE = 'atelier-v55';
const PREFIX = 'atelier-'; // only our own caches: the origin (adovynai.github.io) is shared with other pages
importScripts('js/assets.js');
const ASSETS = self.APP_ASSETS;

// A release is installed whole or not at all: every file fetched fresh from the server
// (never from the browser's HTTP cache) into a cache of its own. If one file fails,
// the install fails and the running version stays as it is.
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))));
  // No skipWaiting here: a new version waits until the page says it is a safe moment
  // (or until the app is closed and opened again).
});

self.addEventListener('message', (e) => {
  if (e.data?.type === 'activate-now') self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache first, from this release only: the page and all its modules always come from
// the same version, online or not. Anything not in the release goes to the network.
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true })
      || (req.mode === 'navigate' ? await cache.match('index.html') : null);
    return hit || fetch(req);
  })());
});
