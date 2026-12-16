// Service worker: funciona sin conexión (app y últimos datos) y recibe notificaciones push.
const VERSION = 'v2.1.0';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css', 'icons/icon-192.png', 'icons/icon-512.png',
  'js/main.js', 'js/engine.js', 'js/db.js', 'js/ui.js', 'js/charts.js', 'js/ocr.js', 'js/notify.js',
  'js/views/matches.js', 'js/views/reco.js', 'js/views/history.js', 'js/views/settings.js', 'js/views/combos.js', 'js/views/help.js',
  'shared/poisson.js', 'shared/markets.js', 'shared/odds.js', 'shared/model.js', 'shared/criteria.js', 'shared/stats.js', 'shared/teams.js', 'shared/blend.js', 'shared/combos.js', 'shared/counts.js',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Datos: primero la red; si no hay conexión, la caché.
  if (url.pathname.includes('/data/')) {
    e.respondWith(fetch(e.request, { cache: 'no-store' }).then(r => { const copy = r.clone(); caches.open(VERSION + '-data').then(c => c.put(url.pathname, copy)); return r; }).catch(() => caches.match(url.pathname, { ignoreSearch: true })));
    return;
  }
  // App: primero la red (para recibir actualizaciones), si falla, la caché.
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch { d = { title: 'Apuestas de valor', body: e.data?.text() || '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Apuestas de valor', { body: d.body, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png', tag: d.tag, data: { url: d.url || './' } }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const target = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const c of list) if ('focus' in c) { c.navigate(target); return c.focus(); }
    return clients.openWindow(target);
  }));
});
