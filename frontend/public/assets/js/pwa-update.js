// The installed application checks its public frontend release without using the API.
// Keep this classic bootstrap independent of Firebase and page-owned controllers.
(() => {
  if (window.__zanottoPwaUpdate || !window.isSecureContext || !navigator.serviceWorker) return;
  const currentVersion = window.APP_CONFIG?.frontendVersion;
  if (!/^[a-f0-9]{64}$/.test(currentVersion || '')) return;
  const origin = location.origin, workers = navigator.serviceWorker;
  const schedule = globalThis.setTimeout.bind(globalThis), cancel = globalThis.clearTimeout.bind(globalThis);
  const query = document.querySelector.bind(document);
  const add = EventTarget.prototype.addEventListener, remove = EventTarget.prototype.removeEventListener;
  const request = globalThis.fetch.bind(globalThis), cacheStorage = globalThis.caches, digest = globalThis.crypto?.subtle;
  const CHECK_MS = 300000, MIN_CHECK_MS = 60000, APPLY_MS = 30000, MAX_BYTES = 10 * 1024 * 1024;
  const reloadKey = 'zanotto:pwa-update-reload';
  const listeners = [], dirty = new Set(), observedWorkers = new WeakSet(), seenControllers = new WeakSet();
  let registration = null, checkPending = null, warming = null, latest = null, target = null;
  let lastCheck = -Infinity, lastActivation = -Infinity, periodicTimer = null, applyTimer = null, observer = null;
  let destroyed = false, reloading = false, sequence = 0, phase = 'idle', metadataHealthy = false;
  const activeFetches = new Set();
  function deadline(operation) {
    let timeout;
    return Promise.race([Promise.resolve(operation), new Promise((_, reject) => { timeout = schedule(() => reject(Error('Frontend check timed out')), 10000); })]).finally(() => cancel(timeout));
  }
  function listen(object, type, callback, options) {
    add.call(object, type, callback, options); listeners.push(() => remove.call(object, type, callback, options));
  }
  function report(state, version = target?.version) {
    phase = state;
    window.dispatchEvent(new CustomEvent('zanotto:pwa-update-state', { detail: { state, ...(version ? { version } : {}) } }));
  }
  function changed(form) {
    if (!form?.isConnected) return false;
    if (!form.elements) return Boolean(form.textContent?.trim());
    return [...form.elements].some(field => {
      if (field.disabled || field.readOnly || ['hidden', 'submit', 'button', 'reset', 'image'].includes(field.type)) return false;
      if (field.type === 'file') return Boolean(field.files?.length || field.value);
      if (['checkbox', 'radio'].includes(field.type)) return field.checked !== field.defaultChecked;
      if (field.options) {
        const defaults = [...field.options].filter(option => option.defaultSelected);
        return [...field.options].some((option, index) => option.selected !== (defaults.length ? option.defaultSelected : index === 0));
      }
      return String(field.value || '') !== String(field.defaultValue || '');
    });
  }
  function operationallySafe() {
    const body = document.body;
    if (destroyed || !body || body.inert || body.classList.contains('is-loading') || body.classList.contains('is-navigating')
      || body.classList.contains('has-active-work')) return false;
    if (query('#active-work-surface:not([hidden]),dialog[open],.camera,[aria-busy="true"],#conteudo[inert],#pwa-intro,#session-recovery:not([hidden]),#startup-recovery:not([hidden]),.app-workspace[inert],#form-login[inert]')) return false;
    const login = query('#form-login');
    if (login && [...login.elements].some(field => !['submit', 'button', 'hidden'].includes(field.type) && Boolean(field.value))) return false;
    for (const form of dirty) { if (!changed(form)) dirty.delete(form); else return false; }
    return true;
  }
  const safeToReload = () => !document.hidden && navigator.onLine !== false && operationallySafe();
  const workInProgress = () => Boolean(document.body?.classList.contains('has-active-work') || query('.camera'));
  const canPrepare = () => !document.hidden && navigator.onLine !== false && !workInProgress()
    && !document.body?.classList.contains('is-loading') && !document.body?.classList.contains('is-navigating');
  const downloadConcurrency = window.matchMedia?.('(max-width: 960px)').matches ? 1 : 3;
  function pausePreparation() {
    if (!warming || warming.ready) return;
    warming.controller.abort(); warming = null; report('deferred');
  }
  function resumePreparation() {
    if (latest && target && !target.ready && !warming && canPrepare()) void prepare(latest);
  }
  function watchPending() {
    if (observer || typeof MutationObserver !== 'function' || !document.body) return;
    observer = new MutationObserver(() => {
      if (!canPrepare()) pausePreparation();
      resumePreparation();
      if (target?.ready && safeToReload()) scheduleApply(250);
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden', 'inert', 'open', 'aria-busy', 'disabled'] });
  }
  function scheduleApply(delay = 0) {
    if (destroyed || reloading || !target?.ready || applyTimer !== null) return;
    applyTimer = schedule(() => { applyTimer = null; void applyPending(); }, delay);
  }
  function validateRelease(value) {
    if (value?.schema !== 1 || !/^[a-f0-9]{64}$/.test(value.version || '') || !Array.isArray(value.assets) || !value.assets.length || value.assets.length > 400) throw Error('Invalid public release');
    const urls = new Set();
    const assets = value.assets.map(asset => {
      if (!/^[a-f0-9]{64}$/.test(asset?.sha256 || '') || typeof asset.url !== 'string' || asset.url.length > 500) throw Error('Invalid release asset');
      const url = new URL(asset.url, origin);
      if (url.origin !== origin || url.hash || !/^\/assets\/[A-Za-z0-9_./-]+\.(?:js|css|woff2?|png|webp|jpe?g|svg|mp3)$/i.test(url.pathname)
        || url.pathname.split('/').includes('..') || url.search !== '?v=' + asset.sha256.slice(0, 12) || urls.has(url.href)) throw Error('Invalid release asset URL');
      urls.add(url.href); return { url: url.href, sha256: asset.sha256 };
    });
    return { version: value.version, assets };
  }
  async function bytes(response, maximum) {
    if (!response.ok || Number(response.headers?.get('Content-Length') || 0) > maximum) throw Error('Incomplete frontend download');
    if (!response.body?.getReader) { const value = new Uint8Array(await response.arrayBuffer()); if (value.byteLength > maximum) throw Error('Frontend download too large'); return value; }
    const reader = response.body.getReader(), parts = []; let length = 0;
    try {
      for (;;) { const { done, value } = await reader.read(); if (done) break; length += value.byteLength; if (length > maximum) throw Error('Frontend download too large'); parts.push(value); }
    } catch (error) { try { await reader.cancel(); } catch {} throw error; }
    const result = new Uint8Array(length); let offset = 0;
    for (const part of parts) { result.set(part, offset); offset += part.byteLength; }
    return result;
  }
  async function fetchBytes(url, maximum, signal) {
    const controller = new AbortController(), abort = () => controller.abort(); activeFetches.add(controller);
    signal?.addEventListener('abort', abort, { once: true }); if (signal?.aborted) abort();
    const timeout = schedule(abort, 10000);
    try {
      const response = await request(url, { cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal });
      return { response, value: await bytes(response, maximum) };
    } finally { cancel(timeout); activeFetches.delete(controller); signal?.removeEventListener('abort', abort); }
  }
  const hash = async value => [...new Uint8Array(await digest.digest('SHA-256', value))].map(byte => byte.toString(16).padStart(2, '0')).join('');
  async function prepare(release) {
    if (!canPrepare()) {
      if (warming?.version === release.version && warming.ready) { target = { version: release.version, ready: true }; report('ready'); return true; }
      warming?.controller.abort(); warming = null;
      target = { version: release.version, ready: false }; watchPending(); report('deferred'); return false;
    }
    if (warming?.version === release.version && !warming.controller.signal.aborted) {
      target = { version: release.version, ready: warming.ready === true }; watchPending();
      if (target.ready) { report('ready'); scheduleApply(); }
      return warming.promise;
    }
    warming?.controller.abort();
    const entry = { version: release.version, generation: ++sequence, controller: new AbortController(), promise: null };
    warming = entry; target = { version: release.version, ready: false }; watchPending();
    report('downloading');
    entry.promise = (async () => {
      if (!cacheStorage || !digest) throw Error('Frontend cache unavailable');
      const cacheName = 'zanotto-release-' + release.version, cache = await cacheStorage.open(cacheName);
      const reusable = typeof cacheStorage.keys === 'function' ? (await cacheStorage.keys()).filter(name => name !== cacheName
        && /^(?:zanotto-release-[a-f0-9]{64}$|zanotto-static-|camareira-)/.test(name)).reverse() : [];
      let next = 0, total = 0;
      async function download() {
        while (next < release.assets.length) {
          const asset = release.assets[next++];
          if (entry.controller.signal.aborted || destroyed) throw Error('Frontend download superseded');
          let value, response, copied = false;
          for (const name of [cacheName, ...reusable]) {
            const source = name === cacheName ? cache : await cacheStorage.open(name);
            const cached = await source.match(asset.url) || (name !== cacheName ? await source.match(asset.url, { ignoreSearch: true }) : null);
            if (!cached) continue;
            try { value = await bytes(cached.clone(), MAX_BYTES); if (await hash(value) !== asset.sha256) value = null; } catch { value = null; }
            if (value) { response = cached; copied = name !== cacheName; break; }
            if (name === cacheName) await cache.delete(asset.url);
          }
          if (!value) {
            // Earlier installed workers ignore Request.cache. A unique network URL
            // avoids reusing a stale/partial candidate from those legacy caches.
            const networkUrl = new URL(asset.url);
            networkUrl.searchParams.set('__zanotto_update', Date.now().toString(36) + '-' + entry.generation);
            const fetched = await fetchBytes(networkUrl.href, MAX_BYTES, entry.controller.signal); value = fetched.value;
            if (await hash(value) !== asset.sha256) throw Error('Frontend integrity mismatch');
            response = fetched.response; copied = true;
          }
          if (copied) {
            const headers = new Headers(response.headers);
            for (const header of ['Content-Encoding', 'Content-Length', 'Transfer-Encoding', 'Vary']) headers.delete(header);
            await cache.put(asset.url, new Response(value, { status: 200, headers }));
          }
          total += value.byteLength; if (total > MAX_BYTES) throw Error('Frontend release too large');
        }
      }
      await Promise.all(Array.from({ length: Math.min(downloadConcurrency, release.assets.length) }, download));
      if (destroyed || warming !== entry || entry.controller.signal.aborted) return false;
      entry.ready = true; target.ready = true; report('ready'); scheduleApply(); return true;
    })().catch(() => {
      entry.controller.abort();
      if (!destroyed && warming === entry) { target.ready = false; warming = null; report('error'); }
      return false;
    });
    return entry.promise;
  }
  function watchWorker(worker) {
    if (!worker || observedWorkers.has(worker)) return;
    observedWorkers.add(worker);
    listen(worker, 'statechange', () => {
      if (worker.state === 'installed') schedule(() => { if (latest && registration?.waiting) void prepare(latest); else void check('worker'); scheduleApply(); }, 0);
      if (worker.state === 'activated' || worker.state === 'redundant') scheduleApply();
    });
  }
  function attach(value) {
    if (!value || registration === value || destroyed) return;
    registration = value; watchWorker(value.installing);
    listen(value, 'updatefound', () => watchWorker(value.installing));
    if (value.waiting && latest) void prepare(latest);
  }
  function nextCheck(delay = CHECK_MS) {
    cancel(periodicTimer); if (destroyed || document.hidden || navigator.onLine === false) { periodicTimer = null; return; }
    periodicTimer = schedule(() => { periodicTimer = null; void check('periodic'); }, delay);
  }
  function check(reason = 'manual') {
    if (destroyed || document.hidden || navigator.onLine === false) return Promise.resolve(false);
    if (checkPending) return checkPending;
    if (!['controller', 'worker'].includes(reason) && Date.now() - lastCheck < MIN_CHECK_MS) { nextCheck(MIN_CHECK_MS - (Date.now() - lastCheck)); scheduleApply(); return Promise.resolve(false); }
    lastCheck = Date.now(); report('checking');
    checkPending = (async () => {
      if (!registration) { try { attach(await deadline(workers.getRegistration?.('/'))); } catch {} }
      const update = registration?.update ? deadline(Promise.resolve().then(() => registration.update())).catch(() => {}) : Promise.resolve();
      const fetched = await fetchBytes(origin + '/app-version.json', 200000);
      const release = validateRelease(JSON.parse(new TextDecoder().decode(fetched.value))); latest = release; metadataHealthy = true;
      if (release.version !== currentVersion || registration?.waiting) await prepare(release);
      await update;
      if (release.version !== currentVersion || registration?.waiting) scheduleApply();
      else { target = null; observer?.disconnect(); observer = null; phase = 'idle'; }
      return true;
    })().catch(() => { metadataHealthy = false; if (!destroyed) report('error'); return false; }).finally(() => { checkPending = null; nextCheck(); });
    return checkPending;
  }
  async function applyPending() {
    if (destroyed || reloading || !metadataHealthy) return false;
    if (target && !target.ready && latest && !workInProgress() && safeToReload()) await prepare(latest);
    if (!target?.ready) return false;
    if (checkPending) { scheduleApply(250); return false; }
    if (!safeToReload()) { report('deferred'); return false; }
    if (registration?.waiting) {
      const remaining = APPLY_MS - (Date.now() - lastActivation);
      if (remaining > 0) { scheduleApply(remaining); return false; }
      lastActivation = Date.now(); report('ready');
      registration.waiting.postMessage({ type: 'ZANOTTO_ACTIVATE_UPDATE', version: target.version });
      scheduleApply(APPLY_MS); return true;
    }
    if (registration?.installing) { scheduleApply(APPLY_MS); return false; }
    if (target.version === currentVersion) { target = null; observer?.disconnect(); observer = null; return false; }
    let previous;
    try {
      previous = JSON.parse(sessionStorage.getItem(reloadKey) || 'null');
      if (previous?.version === target.version && Date.now() - previous.at < CHECK_MS) { report('deferred'); return false; }
      sessionStorage.setItem(reloadKey, JSON.stringify({ version: target.version, from: currentVersion, at: Date.now() }));
    } catch { report('deferred'); return false; }
    if (!safeToReload()) return false;
    reloading = true; report('applying'); location.reload(); return true;
  }
  function lifecycle() {
    if (!document.hidden && navigator.onLine !== false) { resumePreparation(); scheduleApply(); void check('resume'); }
    else { pausePreparation(); cancel(periodicTimer); periodicTimer = null; }
  }
  listen(window, 'zanotto:pwa-registration', event => { attach(event.detail); if (latest && registration?.waiting) void prepare(latest); });
  listen(workers, 'controllerchange', () => {
    const controller = workers.controller;
    if (controller && seenControllers.has(controller)) return;
    if (controller) seenControllers.add(controller);
    cancel(applyTimer); applyTimer = null;
    scheduleApply(); void check('controller');
  });
  listen(workers, 'message', event => {
    let source;
    try { source = new URL(event.source?.scriptURL); } catch { return; }
    if (source.origin !== origin || source.pathname !== '/sw.js') return;
    const data = event.data;
    if (data?.type === 'ZANOTTO_UPDATE_SAFETY' && typeof data.requestId === 'string' && data.requestId.length <= 128 && /^[a-f0-9]{64}$/.test(data.version || '')) {
      // A hidden idle client can release the worker; it reloads only after returning.
      event.source.postMessage({ type: 'ZANOTTO_UPDATE_SAFETY_REPLY', requestId: data.requestId, version: data.version, safe: operationallySafe() });
    } else if (data?.type === 'ZANOTTO_UPDATE_DEFERRED' && data.version === target?.version) { report('deferred'); scheduleApply(APPLY_MS); }
  });
  for (const name of ['focus', 'pageshow', 'online', 'zanotto:resume']) listen(window, name, lifecycle);
  listen(document, 'visibilitychange', lifecycle);
  listen(window, 'offline', lifecycle);
  listen(window, 'pagehide', () => { pausePreparation(); cancel(periodicTimer); periodicTimer = null; });
  for (const name of ['zanotto:operation-idle', 'zanotto:navigated']) listen(window, name, () => { resumePreparation(); scheduleApply(); });
  listen(document, 'close', () => scheduleApply(), true);
  for (const name of ['input', 'change']) listen(document, name, event => {
    const element = event.target, form = element?.closest?.('form') || (element?.isContentEditable ? element : null);
    if (form) dirty.add(form);
    if (target?.ready && safeToReload()) scheduleApply(250);
  }, true);
  listen(document, 'reset', event => { const form = event.target; schedule(() => { if (!event.defaultPrevented) dirty.delete(form); scheduleApply(); }, 0); }, true);
  function destroy() {
    if (destroyed) return; destroyed = true; warming?.controller.abort();
    for (const controller of activeFetches) controller.abort(); listeners.splice(0).forEach(stop => stop());
    cancel(periodicTimer); cancel(applyTimer); cancel(startupTimer); observer?.disconnect(); dirty.clear();
  }
  window.__zanottoPwaUpdate = { check: () => check('manual'), applyPending, destroy,
    get state() { return { phase, currentVersion, pendingVersion: target?.version || null, ready: target?.ready === true, reloading }; } };
  const startupTimer = schedule(() => { void check('startup'); }, 0);
})();
