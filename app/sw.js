// Offline-first: everything the app needs is cached on install, so it opens
// instantly with no signal. Installed apps update when this file changes, so
// VERSION is a hash of the app files: run `npm run bump` after any change.
const VERSION = 'qrit-c8869bc2d8';
const FILES = [
  './',
  'index.html',
  'theme.css',
  'styles.css',
  'app.js',
  'core.js',
  'scanner.js',
  'store.js',
  'glyphs.js',
  'passimage.js',
  'badge.js',
  'fonts/barlow-latin-400-normal.woff2',
  'fonts/barlow-latin-500-normal.woff2',
  'fonts/barlow-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-600-normal.woff2',
  'fonts/barlow-condensed-latin-700-normal.woff2',
  'manifest.webmanifest',
  'logo.svg',
  'vendor/qrcode.js',
  'vendor/jsQR.js',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/maskable-512.png',
  'icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  // cache: 'reload' skips the browser's own cache, so an update never picks up
  // files that are up to 10 minutes old (GitHub Pages sets max-age=600).
  const fresh = FILES.map((f) => new Request(f, { cache: 'reload' }));
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(fresh)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(VERSION);
    const key = req.mode === 'navigate' ? './' : req;
    const hit = await cache.match(key, { ignoreSearch: true });
    if (hit) return hit;
    try {
      return await fetch(req);
    } catch {
      return (await cache.match('./')) || Response.error();
    }
  })());
});
