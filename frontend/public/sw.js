// Public assets only. Pages, credentials, photos and API responses stay on the network.
const CACHE = 'zanotto-static-v51';
const RELEASE = '__ZANOTTO_RELEASE__';
const RELEASE_CACHE_PREFIX = 'zanotto-release-';
const PRECACHE = ['/manifest.webmanifest', '/assets/img/logo.webp', '/assets/img/pwa/zanotto-hub-192.png', '/assets/img/pwa/zanotto-hub-512.png', '/assets/img/pwa/zanotto-hub-maskable-512.png', '/assets/img/pwa/zanotto-hub-apple-touch.png', '/assets/audio/room-service-bell.mp3'];
const versionPattern = /^[a-f0-9]{64}$/;
let preparing = null;
const probes = new Map();

// No credentials or operational records are stored here: only the current
// device/account binding, so a shared phone cannot display another login's alerts.
const PUSH_CACHE = 'zanotto-push-state-v1', PUSH_BINDING = '/__zanotto_push_binding';
const pushPaths = new Set(['/demandas', '/servico-de-quarto']);
async function readPushBinding() {
  try { return await (await (await caches.open(PUSH_CACHE)).match(PUSH_BINDING))?.json() || null; } catch { return null; }
}
self.addEventListener('message', event => {
  if (!['ZANOTTO_PUSH_CAPABILITIES', 'ZANOTTO_PUSH_BINDING'].includes(event.data?.type)) return;
  try { if (new URL(event.source.url).origin !== self.location.origin) return; } catch { return; }
  event.waitUntil((async () => {
    try {
      if (event.data.type === 'ZANOTTO_PUSH_BINDING') {
        const { account, empresaId, enabled } = event.data;
        if (enabled !== false && (!/^[a-f0-9]{64}$/.test(account || '') || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId || ''))) throw Error('Invalid binding');
        const cache = await caches.open(PUSH_CACHE);
        if (enabled === false) {
          await cache.delete(PUSH_BINDING);
          for (const notification of await self.registration.getNotifications()) notification.close();
        } else await cache.put(PUSH_BINDING, new Response(JSON.stringify({ account, empresaId, enabled: true }), { headers: { 'Content-Type': 'application/json' } }));
      }
      event.ports?.[0]?.postMessage({ ok: true, account: (await readPushBinding())?.account || null });
    } catch { event.ports?.[0]?.postMessage({ ok: false }); }
  })());
});
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let data; try { data = event.data?.json(); } catch { return; }
    const binding = await readPushBinding();
    if (!binding?.enabled || data?.account !== binding.account || data.empresaId !== binding.empresaId || !pushPaths.has(data.path)) return;
    await self.registration.showNotification(String(data.title || 'Zanotto Hub').slice(0, 100), {
      body: String(data.body || 'Confira as novidades no aplicativo.').slice(0, 240),
      icon: '/assets/img/pwa/zanotto-hub-192.png', badge: '/assets/img/pwa/zanotto-hub-192.png',
      tag: /^zanotto-[a-f0-9]{24}$/.test(data.tag || '') ? data.tag : 'zanotto-operacao',
      data: { path: data.path, account: binding.account, empresaId: binding.empresaId },
    });
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const data = event.notification.data, binding = await readPushBinding();
    if (!binding?.enabled || data?.account !== binding.account || data.empresaId !== binding.empresaId || !pushPaths.has(data.path)) return;
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = windows.find(client => { try { return new URL(client.url).origin === self.location.origin; } catch { return false; } });
    if (client) { await client.focus(); client.postMessage({ type: 'ZANOTTO_PUSH_OPEN', ...data }); }
    else await self.clients.openWindow(new URL(data.path, self.location.origin).href);
  })());
});

async function releaseVersion() {
  if (versionPattern.test(RELEASE)) return RELEASE;
  try {
    const response = await fetch('/app-version.json', { cache: 'no-store', credentials: 'omit' });
    const data = response.ok ? await response.json() : null;
    return data?.schema === 1 && versionPattern.test(data.version) ? data.version : null;
  } catch { return null; }
}

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(PRECACHE.map(url => new Request(url, { cache: 'reload' })))));
  // Updates wait for safe pages. First installation activates normally.
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    const version = await releaseVersion();
    const releases = keys.filter(key => /^zanotto-release-[a-f0-9]{64}$/.test(key));
    const current = RELEASE_CACHE_PREFIX + version;
    const keepReleases = new Set(releases.includes(current)
      ? [current, ...releases.filter(key => key !== current).slice(-1)] : releases.slice(-2));
    const previous = keys.filter(key => key.startsWith('zanotto-static-') && key !== CACHE).at(-1);
    await Promise.all(keys.filter(key =>
      key.startsWith(RELEASE_CACHE_PREFIX) && !keepReleases.has(key)
      || key.startsWith('camareira-')
      || key.startsWith('zanotto-static-') && key !== CACHE && key !== previous
    ).map(key => caches.delete(key)));
    await self.clients.claim();
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) client.postMessage({ type: 'ZANOTTO_SW_ACTIVATED', version });
  })());
});

function finishProbe(id, safe) {
  const probe = probes.get(id);
  if (!probe) return;
  clearTimeout(probe.timer); probes.delete(id); probe.resolve(safe);
}

async function allPagesSafe(version) {
  const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true }))
    .filter(client => { try { return new URL(client.url).origin === self.location.origin; } catch { return false; } });
  if (!clients.length) return true;
  const requestId = self.crypto.randomUUID();
  return new Promise(resolve => {
    const probe = { version, remaining: new Set(clients.map(client => client.id)), resolve, timer: null };
    probe.timer = setTimeout(() => finishProbe(requestId, false), 2500);
    probes.set(requestId, probe);
    for (const client of clients) client.postMessage({ type: 'ZANOTTO_UPDATE_SAFETY', requestId, version });
  });
}

self.addEventListener('message', event => {
  const data = event.data, source = event.source;
  if (!data || !source?.id) return;
  try { if (new URL(source.url).origin !== self.location.origin) return; } catch { return; }
  if (data.type === 'ZANOTTO_UPDATE_SAFETY_REPLY') {
    const probe = probes.get(data.requestId);
    if (!probe || probe.version !== data.version || !probe.remaining.has(source.id)) return;
    if (data.safe !== true) { finishProbe(data.requestId, false); return; }
    probe.remaining.delete(source.id);
    if (!probe.remaining.size) finishProbe(data.requestId, true);
    return;
  }
  if (data.type !== 'ZANOTTO_ACTIVATE_UPDATE' || !versionPattern.test(data.version)) return;
  event.waitUntil((async () => {
    const version = await releaseVersion();
    if (version !== data.version) return;
    if (!preparing) preparing = allPagesSafe(version).then(async safe => {
      if (safe) await self.skipWaiting();
      return safe;
    }).finally(() => { preparing = null; });
    if (!await preparing) source.postMessage({ type: 'ZANOTTO_UPDATE_DEFERRED', version });
  })());
});

self.addEventListener('fetch', event => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || request.headers.has('Authorization')) return;
  if (request.cache === 'no-store' || request.cache === 'reload') return;
  if (request.headers.has('Range') || url.pathname.endsWith('.mp4')) return;
  if (!url.pathname.startsWith('/assets/')) return;
  event.respondWith((async () => {
    const hash = /^[a-f0-9]{12}$/.test(url.searchParams.get('v') || '') ? url.searchParams.get('v') : null;
    const keys = await caches.keys(), current = RELEASE_CACHE_PREFIX + RELEASE;
    const ordered = [...new Set([current, ...keys.filter(key => key.startsWith(RELEASE_CACHE_PREFIX)).reverse(), CACHE,
      ...keys.filter(key => key.startsWith('zanotto-static-') || key.startsWith('camareira-')).reverse()])].filter(key => keys.includes(key));
    let cached = null;
    async function matches(response) {
      if (!hash) return true;
      try {
        const digest = await self.crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer());
        return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('').startsWith(hash);
      } catch { return false; }
    }
    for (const name of ordered) {
      const cache = await caches.open(name), candidate = await cache.match(request);
      if (!candidate) continue;
      if (await matches(candidate)) { cached = candidate; break; }
      // A legacy worker may have stored an incomplete upload under a new URL.
      await cache.delete(request);
    }
    if (cached && hash) return cached;
    const refresh = fetch(request).then(async response => {
      if (response.status === 200 && response.type === 'basic' && !response.headers.get('Cache-Control')?.includes('no-store') && await matches(response)) {
        await (await caches.open(CACHE)).put(request, response.clone());
      }
      return response;
    });
    if (cached) { event.waitUntil(refresh.catch(() => undefined)); return cached; }
    return refresh;
  })());
});
