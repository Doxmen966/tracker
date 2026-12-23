// Hält die App-Hülle offline bereit und zeigt Erinnerungen an. Daten (/api) werden nie zwischengespeichert.
const CACHE = 'tracker-shell-1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

async function networkFirst(request, key) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) {
      await cache.put(key, res.clone());
      if (key === '/') await prune(cache, await res.clone().text());
    }
    return res;
  } catch (e) {
    const hit = await cache.match(key);
    if (hit) return hit;
    throw e;
  }
}

/** Nach einem Update alte Skripte und Stile entfernen, Schriften bleiben. */
async function prune(cache, html) {
  for (const req of await cache.keys()) {
    const { pathname } = new URL(req.url);
    if (/^\/assets\/.*\.(js|css)$/.test(pathname) && !html.includes(pathname)) await cache.delete(req);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') return event.respondWith(networkFirst(request, '/'));
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(caches.match(request).then((hit) => hit ?? networkFirst(request, request)));
  }
});

self.addEventListener('push', (event) => {
  const msg = event.data?.json() ?? { title: 'Tracker', body: 'Wie war dein Tag?' };
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      tag: 'reminder',
      renotify: true,
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clients) => {
      const open = clients[0];
      if (!open) return self.clients.openWindow('/#/heute');
      await open.focus();
      open.postMessage('open-today');
    }),
  );
});
