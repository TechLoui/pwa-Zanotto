// Service worker básico: cache dos assets estáticos.
// Chamadas à API e páginas sempre vão para a rede (dados mudam o tempo todo).
const CACHE = 'zanotto-static-v50';
const PRECACHE = ['/manifest.webmanifest', '/assets/img/logo.webp', '/assets/img/pwa/zanotto-hub-192.png', '/assets/img/pwa/zanotto-hub-512.png', '/assets/img/pwa/zanotto-hub-maskable-512.png', '/assets/img/pwa/zanotto-hub-apple-touch.png', '/assets/audio/room-service-bell.mp3'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)));
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => (k.startsWith('camareira-') || k.startsWith('zanotto-static-')) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('Authorization')) return;
  // Let the browser stream/cache video and partial media responses over HTTP.
  // Cache.put cannot store a 206 response as a complete asset.
  if (request.headers.has('Range') || url.pathname.endsWith('.mp4')) return;

  // Assets: cache primeiro, atualiza em segundo plano
  if (url.pathname.startsWith('/assets/')) {
    const update = caches.open(CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        const network = fetch(request).then((res) => {
          if (res.status === 200 && res.type === 'basic' && !res.headers.get('Cache-Control')?.includes('no-store')) cache.put(request, res.clone());
          return res;
        });
        // Always handle a failed background refresh, even if a cached asset exists.
        if (cached) { event.waitUntil(network.catch(() => undefined)); return cached; }
        return network;
      });
    event.respondWith(update);
  }
});
