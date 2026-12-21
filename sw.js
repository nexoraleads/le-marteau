// OneSignal push notifications (Flash info)
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");

// LE MARTEAU – offline access to the journal.
const V = 'lemarteau-v3';
const SHELL = ['/', '/logo.jpg', '/favicon.svg', '/favicon.png', '/icons/icon-192.png', '/manifest.webmanifest',
  '/site-assets/styles.css', '/site-assets/app.mjs', '/site-assets/journal.mjs'];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(V).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== V).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});

async function fetchAndCache(request) {
  const response = await fetch(request);
  if (response.status === 200 && !response.redirected) {
    const cache = await caches.open(V);
    await cache.put(request, response.clone()).catch(() => {});
  }
  return response;
}

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  if (['/sitemap.xml', '/news-sitemap.xml', '/robots.txt'].includes(url.pathname)) return;

  const page = request.mode === 'navigate';
  const updated = page || url.pathname.endsWith('.json') ||
    (url.pathname.startsWith('/site-assets/') && !url.pathname.startsWith('/site-assets/images/'));
  if (updated) {
    event.respondWith(fetchAndCache(request).catch(async () => {
      const cached = await caches.match(request);
      if (cached) return cached;
      if (page && url.pathname === '/') return (await caches.match('/')) || Response.error();
      return Response.error();
    }));
  } else {
    event.respondWith(caches.match(request).then(cached => cached || fetchAndCache(request)));
  }
});
