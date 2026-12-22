/**
 * Our service worker: the part of the app that runs without a page. Two jobs:
 * 1. open the app without internet (the page then shows the last known score from localStorage)
 * 2. show a wicket alert while the app is closed
 * It never touches /api or /ws: scores, logins and chat always come from the server, never from a cache.
 *
 * vite.config.ts fills in the two constants at build time. New files give a new VERSION, so a browser installs the new worker.
 */
const VERSION = '__VERSION__';
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((cache) => cache.addAll(FILES)));
  self.skipWaiting(); // every file name has a hash, so an old page and a new worker cannot mix up files
});

self.addEventListener('activate', (event) => {
  const dropOld = async () => {
    for (const name of await caches.keys()) if (name !== VERSION) await caches.delete(name);
    await self.clients.claim();
  };
  event.waitUntil(dropOld());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || /^\/(api|ws)(\/|$)/.test(url.pathname)) return;
  // A page: always the newest one from the server, and the stored one only without internet.
  if (request.mode === 'navigate') event.respondWith(fetch(request).catch(() => caches.match('/')));
  // A file with a hash in its name never changes, so the stored copy is as good as the server's.
  else event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request)));
});

self.addEventListener('push', (event) => {
  const { title, body, url } = event.data.json();
  // The same tag: a new wicket replaces the old alert instead of piling up.
  event.waitUntil(self.registration.showNotification(title, { body, icon: '/icon-192.png', tag: 'wicket', renotify: true, data: { url } }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const open = async () => {
    const { url } = event.notification.data;
    const pages = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const page = pages.find((p) => new URL(p.url).pathname.startsWith(url));
    return page ? page.focus() : self.clients.openWindow(url);
  };
  event.waitUntil(open());
});
