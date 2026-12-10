/* Keeps the Baraka admin usable without internet.
   - The app's own files: served from the network when online, from the cache when not.
   - Products and customers: last copy kept so the till can still search and sell offline.
   - Everything else (sales, reports, payments) always goes to the server; sales made
     offline are queued by the page itself (switch.js) and sent when back online. */
const VERSION = 'baraka-v26';
const SHELL = ['/', '/admin-frontend/index.html', '/admin-frontend/business.js', '/admin-frontend/sheet.js', '/admin-frontend/switch.js', '/admin-frontend/extras.js', '/admin-frontend/growth.js', '/admin-frontend/more.js', '/admin-frontend/tabs.js', '/admin-frontend/workshop.js', '/admin-frontend/website.js', '/admin-frontend/pack.js', '/admin-frontend/quotes.js', '/admin-frontend/plus.js', '/admin-frontend/phone.js', '/admin-frontend/sturdy.js', '/admin-frontend/till.js', '/admin-frontend/bigpack.js', '/admin-frontend/catalogue.js', '/admin-frontend/counter.js', '/admin-frontend/paybuttons.js', '/admin-frontend/menu.js', '/admin-frontend/care.js',
  '/admin-frontend/manifest.webmanifest', '/admin-frontend/icon-192.png'];
const DATA_CACHE = 'baraka-data';
const READ_CACHE = [/^\/api\/products$/, /^\/api\/customers$/];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== DATA_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'clear-data') caches.delete(DATA_CACHE);
});

async function networkFirst(request, cacheName, fallbackKey) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) cache.put(fallbackKey || request, response.clone());
    return response;
  } catch (err) {
    const cached = await cache.match(fallbackKey || request);
    if (cached) return cached;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, VERSION, '/'));
    return;
  }
  if (url.pathname.startsWith('/admin-frontend/')) {
    event.respondWith(networkFirst(request, VERSION));
    return;
  }
  if (READ_CACHE.some((re) => re.test(url.pathname)) && !url.search) {
    event.respondWith(networkFirst(request, DATA_CACHE, url.pathname));
  }
});

// Owner alerts (big sale, big discount, goods taken back, sale undone, drawer short).
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch (_) { data = { title: 'Baraka', body: event.data ? event.data.text() : '' }; }
  event.waitUntil(self.registration.showNotification(data.title || 'Baraka West Mini Hardware', {
    body: data.body || '', icon: '/admin-frontend/icon-192.png', badge: '/admin-frontend/icon-192.png', data: { url: data.url || '/' }, tag: data.title || 'baraka',
  }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) { if ('focus' in c) { c.navigate(url).catch(() => {}); return c.focus(); } }
    return self.clients.openWindow(url);
  }));
});
