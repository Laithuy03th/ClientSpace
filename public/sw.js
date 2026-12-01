// Push only. There is no fetch handler on purpose: private media and money are never cached offline.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch { /* keep the generic text */ }
  e.waitUntil(self.registration.showNotification(d.title || 'ClientSpace', { body: d.body || '', icon: '/icon-192.png', tag: 'cs', data: { url: d.url || '/account/notifications' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => { const c = cs.find((x) => new URL(x.url).pathname === url.pathname); return c ? c.focus() : self.clients.openWindow(url.href); }));
});
