// OneSignal push notifications (Flash info)
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
// LE MARTEAU – service worker: makes the site installable and readable offline.
const V = 'lemarteau-v2';
const SHELL = ['/', '/index.html', '/logo.jpg', '/favicon.svg', '/favicon.png', '/icons/icon-192.png', '/manifest.webmanifest'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  // Pages and editions: network first (always the latest news), cache as offline fallback.
  if (r.mode === 'navigate' || u.pathname.startsWith('/editions/') || u.pathname.startsWith('/opinions/')) {
    e.respondWith(fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); return res; })
      .catch(() => caches.match(r).then(m => m || caches.match('/index.html'))));
    return;
  }
  // Images and other files: cache first.
  e.respondWith(caches.match(r).then(m => m || fetch(r).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(r, c)); return res; })));
});
