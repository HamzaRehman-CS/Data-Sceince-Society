'use strict';
const CACHE_NAME = 'dss-offline-v1';
const PRECACHE = [
  '/offline.html',
  '/style.css',
  '/assets/tailwind.css',
  '/assets/dss-mark.svg',
  '/assets/fonts/inter-latin.woff2'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(
      keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))
    )).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate') {
    const pathname = new URL(event.request.url).pathname;
    if (pathname.startsWith('/auth/') || pathname === '/callback' || pathname.startsWith('/admin') || pathname.startsWith('/team') || pathname.startsWith('/api/')) return;
    event.respondWith(
      fetch(event.request).catch(async () => {
        const cache = await caches.open(CACHE_NAME);
        const cached = await cache.match('/offline.html');
        return cached || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } });
      })
    );
  }
});
