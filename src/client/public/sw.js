// Service worker disabled — self-unregister from any clients that installed the old one.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) { await caches.delete(name); }
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ includeUncontrolled: true });
    for (const client of clients) client.navigate(client.url);
  })());
});
