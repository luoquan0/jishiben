const cacheName = 'shiye-' + BUILD_ID
const resources = ['/', '/app.js', '/app.css', '/mark.svg', '/lake.webp', '/app.webmanifest', '/icon-192.png', '/icon-512.png']
self.addEventListener('install', e => {
  e.waitUntil(caches.open(cacheName).then(cache => cache.addAll(resources)))
})
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(names => Promise.all(
    names.filter(n => n.startsWith('shiye-') && n !== cacheName).map(n => caches.delete(n)),
  )).then(() => self.clients.claim()))
})
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET' || url.origin !== location.origin || !resources.includes(url.pathname)) return
  e.respondWith(caches.open(cacheName).then(async cache => (await cache.match(url.pathname)) || fetch(e.request)))
})
