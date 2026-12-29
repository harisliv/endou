// Shows a page of our own when endou is opened without a connection: an installed app has no browser bar, so the
// browser's error page would leave no way to try again. Nothing else is cached, and never any Strava data.
// Registered in production only (src/app/pwa.ts). Change CACHE when offline.html or the logo changes.

const CACHE = 'offline-1';
const PAGE = '/offline.html';
const LOGO = '/logo.svg';

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll([PAGE, LOGO].map((url) => new Request(url, { cache: 'reload' })))),
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const saved =
    request.mode === 'navigate' ? PAGE : request.url === new URL(LOGO, self.location.origin).href ? LOGO : null;
  if (!saved) return;
  event.respondWith(fetch(request).catch(async () => (await caches.match(saved)) ?? Response.error()));
});
