// Offline support, so the pages still open with no signal out on the road.
// Map tiles aren't cached here; the map itself needs a connection.
// 'rd2-' on purpose: the original app clears every cache starting 'ride-dash-'.
const CACHE = 'rd2-v5';
const SHELL = [
  './', 'index.html', 'map.html', 'manifest.webmanifest',
  'css/base.css', 'css/dash.css', 'css/map.css',
  'js/theme.js', 'js/util.js', 'js/store.js', 'js/track.js', 'js/recorder.js',
  'js/weather.js', 'js/art.js', 'js/faces.js', 'css/faces.css', 'js/sync.js', 'js/swipe.js', 'nav.html', 'css/nav.css', 'js/route.js', 'js/nav.js', 'js/dash.js', 'js/gpx.js', 'js/chart.js', 'js/sample.js', 'js/map.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
];
const LIBRARY = [
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
  'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.css',
  'https://unpkg.com/maplibre-gl@5.24.0/dist/maplibre-gl.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' })));
    // The speedometer works without the map library, so don't fail over it.
    await cache.addAll(LIBRARY.map((url) => new Request(url, { mode: 'cors' }))).catch(() => {});
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Other sites on this domain have their own caches; only clear ours.
    const names = await caches.keys();
    await Promise.all(names.filter((n) => n.startsWith('rd2-') && n !== CACHE).map((n) => caches.delete(n)));
    await self.clients.claim();
  })());
});

// Fresh copy when the network answers quickly, saved copy when it doesn't.
async function freshThenSaved(request) {
  const cache = await caches.open(CACHE);
  const network = fetch(request).then((response) => {
    if (response.ok) {
      const url = new URL(request.url);
      cache.put(url.origin + url.pathname, response.clone());
    }
    return response;
  });
  const saved = await cache.match(request, { ignoreSearch: true });
  if (!saved) return network;
  const timeout = new Promise((resolve) => setTimeout(() => resolve(saved), 2500));
  return Promise.race([network.then((r) => (r.ok ? r : saved), () => saved), timeout]);
}

async function savedThenFresh(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.url);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) cache.put(request.url, response.clone());
  return response;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  if (LIBRARY.includes(request.url)) event.respondWith(savedThenFresh(request));
  else if (request.url.startsWith(self.registration.scope)) event.respondWith(freshThenSaved(request));
});
