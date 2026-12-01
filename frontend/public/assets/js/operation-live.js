// One authenticated invalidation stream per verified foreground app. No PMS calls.
export const OPERATION_COLLECTIONS = Object.freeze(['quartos', 'limpezas', 'demandas', 'pedidos_quarto', 'proximos_checkins']);
const knownCollections = new Set(OPERATION_COLLECTIONS);
const validRevision = value => typeof value === 'string' && value.length > 0 && value.length <= 256 && !/[\r\n]/.test(value);

export function createOperationLive({ apiUrl, usuarioId, empresaId, getToken, onChange = () => {},
  fetchImpl = globalThis.fetch, documentRef = document, windowRef = window, navigatorRef = navigator,
  setTimer = setTimeout, clearTimer = clearTimeout, debounceMs = 250, retryDelays = [1000, 3000, 10000, 30000] }) {
  if (!usuarioId || typeof getToken !== 'function' || typeof fetchImpl !== 'function' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId)) throw new TypeError('Contexto da operação inválido.');
  const endpoint = new URL(String(apiUrl).replace(/\/$/, '') + '/operacao/eventos');
  if (endpoint.search || endpoint.hash || endpoint.username || endpoint.password) throw new TypeError('Endereço da operação inválido.');
  let enabled = false, destroyed = false, generation = 0, current = null, retryTimer = null, publishTimer = null;
  let failures = 0, forceNextToken = false, revision = null, queuedRevision = null, missedChange = false;
  const queuedCollections = new Set(), events = new AbortController();
  const allowed = () => enabled && !destroyed && !documentRef.hidden && navigatorRef.onLine !== false;
  const live = ticket => allowed() && ticket === generation;
  function cancelTimer(name) {
    if (name === 'retry' && retryTimer !== null) { clearTimer(retryTimer); retryTimer = null; }
    if (name === 'publish' && publishTimer !== null) { clearTimer(publishTimer); publishTimer = null; }
  }
  function publish(ticket) {
    publishTimer = null;
    if (!live(ticket) || !queuedCollections.size) return;
    const change = { revision: queuedRevision, collections: [...queuedCollections] };
    queuedCollections.clear(); queuedRevision = null; missedChange = false;
    try { onChange(change); } catch { /* View listeners cannot terminate the stream. */ }
  }
  function queue(change, ticket) {
    queuedRevision = change.revision; change.collections.forEach(collection => queuedCollections.add(collection));
    if (publishTimer === null) publishTimer = setTimer(() => publish(ticket), debounceMs);
  }
  function receive(kind, raw, ticket) {
    if (!live(ticket) || raw.length > 32768) return;
    if (kind === 'unavailable' || kind === 'reconnect') throw new Error('Reconectando atualizações da operação.');
    let value; try { value = JSON.parse(raw); } catch { return; }
    if (!value || !validRevision(value.revision)) return;
    if (kind === 'ready') {
      failures = 0;
      // A first baseline can race the page's initial JSON reads. Re-read once;
      // subsequent reconnects invalidate only revisions missed while suspended.
      if (missedChange || revision === null || revision !== value.revision) queue({ revision: value.revision, collections: OPERATION_COLLECTIONS }, ticket);
      revision = value.revision; return;
    }
    if (kind !== 'operation' || !Array.isArray(value.collections) || !value.collections.length
      || value.collections.some(collection => !knownCollections.has(collection))) return;
    failures = 0;
    if (revision === value.revision) return;
    revision = value.revision; queue({ revision, collections: value.collections }, ticket);
  }
  async function consume(response, ticket) {
    if (!response.body?.getReader) throw new Error('Canal de atualização indisponível.');
    const reader = response.body.getReader(), decoder = new TextDecoder();
    let buffer = '', kind = 'message', data = [];
    try {
      while (live(ticket)) {
        const chunk = await reader.read(); if (chunk.done) break;
        if (!live(ticket)) break;
        buffer += decoder.decode(chunk.value, { stream: true });
        if (buffer.length > 65536) throw new Error('Atualização recebida acima do limite.');
        let end;
        while ((end = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, end).replace(/\r$/, ''); buffer = buffer.slice(end + 1);
          if (!line) { if (data.length) receive(kind, data.join('\n'), ticket); kind = 'message'; data = []; }
          else if (!line.startsWith(':')) {
            const split = line.indexOf(':'), field = split === -1 ? line : line.slice(0, split);
            const value = split === -1 ? '' : line.slice(split + 1).replace(/^ /, '');
            if (field === 'event') kind = value;
            else if (field === 'data') { data.push(value); if (data.join('\n').length > 32768) throw new Error('Atualização recebida acima do limite.'); }
          }
        }
      }
    } finally { try { await reader.cancel(); } catch {} }
  }
  function schedule(ticket) {
    if (!live(ticket) || retryTimer !== null) return;
    const delay = retryDelays[Math.min(Math.max(0, failures - 1), retryDelays.length - 1)];
    retryTimer = setTimer(() => { retryTimer = null; connect(); }, delay);
  }
  function connect() {
    if (!allowed() || current) return;
    cancelTimer('retry'); const ticket = generation, controller = new AbortController();
    const connection = { controller, ticket, promise: null }; current = connection;
    connection.promise = (async () => {
      try {
        const refresh = forceNextToken; forceNextToken = false;
        const token = await getToken(refresh); if (!live(ticket) || !token) return;
        const response = await fetchImpl(endpoint.href, { method: 'GET', cache: 'no-store', credentials: 'omit',
          headers: { Authorization: `Bearer ${token}`, 'X-Empresa-Id': empresaId, Accept: 'text/event-stream' }, signal: controller.signal });
        if (!live(ticket)) return;
        if (!response.ok) { if (response.status === 401) forceNextToken = true; throw new Error('Canal de atualização temporariamente indisponível.'); }
        if (!String(response.headers?.get('content-type') || '').toLowerCase().includes('text/event-stream')) throw new Error('Resposta de atualização inválida.');
        await consume(response, ticket);
      } catch { /* Authentication/profile recovery remains owned by the app, never this transport. */ }
      finally {
        if (current === connection) current = null;
        if (live(ticket)) { failures++; schedule(ticket); }
      }
    })();
  }
  function suspend() {
    if (queuedCollections.size) missedChange = true;
    enabled = false; generation++; cancelTimer('retry'); cancelTimer('publish'); queuedCollections.clear(); queuedRevision = null;
    const connection = current; current = null; connection?.controller.abort();
  }
  function resume() {
    if (destroyed) return;
    if (!enabled) { enabled = true; generation++; }
    connect();
  }
  const listen = (target, type, listener) => target.addEventListener(type, listener, { signal: events.signal });
  listen(documentRef, 'visibilitychange', () => { if (documentRef.hidden) suspend(); });
  listen(windowRef, 'pagehide', suspend); listen(windowRef, 'offline', suspend);
  function destroy() { if (destroyed) return; suspend(); destroyed = true; events.abort(); }
  return { resume, suspend, destroy };
}

/** Page-owned snapshot invalidation. Open work/camera/forms are never replaced. */
export function createOperationRefresh({ reload, blocked = () => false, collections = OPERATION_COLLECTIONS,
  documentRef = document, windowRef = window, debounceMs = 200, setTimer = setTimeout, clearTimer = clearTimeout,
  observe = true }) {
  if (typeof reload !== 'function') throw new TypeError('Atualização da tela inválida.');
  const selected = new Set(collections), events = new AbortController();
  let enabled = true, dirty = false, destroyed = false, pending = null, timer = null, failed = false;
  const safe = () => enabled && !destroyed && !documentRef.hidden && !blocked()
    && !documentRef.body?.classList.contains('has-active-work')
    && !documentRef.querySelector('dialog[open],.camera,#conteudo[inert]');
  function schedule() {
    if (!dirty || !safe() || failed || pending || timer !== null) return;
    timer = setTimer(() => { timer = null; void flush(); }, debounceMs);
  }
  async function flush() {
    if (!dirty || !safe() || pending) return;
    dirty = false;
    pending = Promise.resolve().then(() => safe() ? reload() : (dirty = true));
    try { await pending; failed = false; }
    catch { dirty = true; failed = true; }
    finally { pending = null; if (!failed) schedule(); }
  }
  function invalidate(event) {
    if (!event?.detail?.collections?.some(collection => selected.has(collection))) return;
    dirty = true; failed = false; schedule();
  }
  const listen = (target, type, listener, capture = false) => target.addEventListener(type, listener, { signal: events.signal, capture });
  listen(windowRef, 'zanotto:operation-change', invalidate);
  listen(windowRef, 'zanotto:suspend', () => { enabled = false; if (timer !== null) clearTimer(timer); timer = null; });
  listen(windowRef, 'zanotto:resume', event => { enabled = true; if (!event.detail?.initial) dirty = true; failed = false; schedule(); });
  listen(documentRef, 'close', schedule, true);
  listen(windowRef, 'zanotto:operation-idle', schedule);
  let observer;
  if (observe && typeof MutationObserver === 'function' && documentRef.body) {
    observer = new MutationObserver(schedule);
    observer.observe(documentRef.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open', 'class', 'inert', 'aria-busy'] });
  }
  function destroy() { if (destroyed) return; destroyed = true; events.abort(); observer?.disconnect(); if (timer !== null) clearTimer(timer); timer = null; }
  const controller = { flush, destroy };
  return windowRef.__zanottoOwnPageController?.(controller) ?? controller;
}
