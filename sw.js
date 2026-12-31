const CACHE = 'wardrobe-v17';
const FILES = ['./', './index.html', './style.css?v=17', './shirt.jpg', './board.js?v=17', './matte.js?v=17', './cutout.js?v=17', './app.js?v=17', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(
    keys.filter(key => key.startsWith('wardrobe-') && key !== CACHE).map(key => caches.delete(key))
  )));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).catch(() => caches.match('./')));
  } else if (FILES.some(file => new URL(file, self.registration.scope).href === url.href)) {
    event.respondWith(caches.match(event.request).then(response => response || fetch(event.request)));
  }
});
