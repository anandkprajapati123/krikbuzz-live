// The Vite build injects the public shell list and content hash into this template.
const cacheName = 'krikbuzz-shell-' + __VERSION__;
const shell = __ASSETS__;
self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(shell.map((path) => new Request(path, { cache: 'reload' })));
      await self.skipWaiting();
    })()
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter(
        (k) => k.startsWith('krikbuzz-shell-') && k !== cacheName
      );
      await Promise.all(old.map((k) => caches.delete(k)));
      await self.clients.claim();
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!shell.includes(path)) return;
  // No auth, chat, API, or cross-origin response can enter the shell cache.
  event.respondWith(
    caches.open(cacheName).then(async (cache) => (await cache.match(path)) || fetch(request))
  );
});
self.addEventListener('push', (event) => {
  let msg;
  try {
    msg = event.data?.json();
  } catch {
    return;
  }
  if (msg?.type !== 'wicket' || !Number.isSafeInteger(msg.seq) || typeof msg.body !== 'string')
    return;
  event.waitUntil(
    self.registration.showNotification('Wicket · Krikbuzz Live', {
      body: msg.body,
      icon: '/icon-192.png',
      tag: 'krikbuzz-wicket-' + msg.seq,
      timestamp: msg.time,
      silent: true,
    })
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const tab = tabs.find((t) => new URL(t.url).origin === self.location.origin);
      if (tab) return tab.focus();
      return self.clients.openWindow('/');
    })()
  );
});
