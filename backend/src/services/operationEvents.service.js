/** Tenant-scoped invalidations only. Firebase documents and PMS data never leave this hub. */
import { createHash, randomBytes } from 'node:crypto';

export const OPERATION_COLLECTIONS = Object.freeze(['quartos', 'limpezas', 'demandas', 'pedidos_quarto', 'proximos_checkins']);
// Internal config observation maps to the existing public quartos invalidation.
export const OPERATION_WATCHES = Object.freeze([...OPERATION_COLLECTIONS, 'ocupacao_atual', 'cancelamentos_direcionados']);
const sharedWork = ['status', 'camareiraId', 'camareiraNome', 'servicoId', 'servicoNome', 'solicitadoEm', 'atribuidaEm', 'iniciadoEm',
  'conclusaoLiberadaEm', 'tempoMinimoMinAplicado', 'pedidoCancelamento'];
const fields = Object.freeze({
  quartos: ['numero', 'nome', 'tipo', 'ativo', 'statusLimpeza', 'limpezaAtivaId', 'limpezaRevisao', 'esperaLimpeza', 'statusArtaxDuranteServico', 'restricaoLimpeza'],
  limpezas: [...sharedWork, 'quartoId', 'quartoNumero', 'quartoTipo', 'origem', 'solicitadoPor', 'autorizadaDuranteHospedagem', 'pedidoQuartoId', 'solicitacaoHospedeId', 'observacao', 'orientacaoRevisao'],
  demandas: [...sharedWork, 'tipo', 'areaId', 'areaNome', 'titulo', 'descricao', 'local', 'destino', 'tipoFuncionarioId',
    'funcaoOperacional', 'criadoEm', 'tempoMinimoMin', 'valorAplicado'],
  pedidos_quarto: [...sharedWork, 'quartoId', 'quartoNumero', 'agendadoPara', 'expiraEm', 'aceitoEm', 'limpezaId', 'observacao'],
  // atualizadoEm establishes the 24-hour validity of the arrival map; attempt/read timestamps do not.
  proximos_checkins: ['completa', 'inicio', 'fim', 'quartos', 'atualizadoEm'],
  ocupacao_atual: ['completa', 'dia', 'quartos', 'unidades'],
  cancelamentos_direcionados: ['tipo', 'registroId', 'status', 'camareiraId', 'camareiraNome', 'motivo', 'criadoEm', 'novoRegistroId', 'novaCamareiraId'],
});
const validTenant = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
function canonical(value) {
  if (value === undefined) return null;
  if (value === null || typeof value !== 'object') return value;
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (Array.isArray(value)) return value.map(canonical);
  return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
}
function meaningfulDocument(collection, doc) {
  const data = doc.data(), result = { id: String(doc.id || '') };
  for (const key of fields[collection]) if (data?.[key] !== undefined) result[key] = canonical(data[key]);
  if (collection === 'limpezas' || collection === 'demandas') {
    result.fotos = (Array.isArray(data?.fotos) ? data.fotos : []).map(photo => String(photo?.id || '')).sort();
  }
  return result;
}
export function operationSnapshotFingerprint(collection, snapshot) {
  if (!OPERATION_WATCHES.includes(collection)) throw new TypeError('Coleção de operação inválida');
  const documents = Array.isArray(snapshot?.docs) ? snapshot.docs : snapshot?.exists ? [snapshot] : [];
  const picked = documents.map(doc => meaningfulDocument(collection, doc)).sort((left, right) => left.id.localeCompare(right.id));
  return createHash('sha256').update(JSON.stringify(picked)).digest('hex');
}

/** watch(tenant, collection, {onSnapshot,onError}) returns an unsubscribe function. */
export function createOperationEventHub({ watch, now = Date.now, setTimer = setTimeout, clearTimer = clearTimeout,
  debounceMs = 250, idleGraceMs = 10000, maxTenants = 100, onStart = () => {}, onStop = () => {}, revisionPrefix } = {}) {
  if (typeof watch !== 'function') throw new TypeError('Observador de operação obrigatório');
  const tenants = new Map(), prefix = revisionPrefix || randomBytes(6).toString('hex');
  let sequence = 0, presence = { onStart, onStop };
  const revision = () => `${prefix}-${Math.floor(now()).toString(36)}-${++sequence}`;
  const unavailable = () => Object.assign(new Error('Atualizações da operação indisponíveis.'), { code: 'OPERATION_STREAM_UNAVAILABLE' });
  const later = (callback, delay) => { const timer = setTimer(callback, delay); timer?.unref?.(); return timer; };
  function lifecycle(name, tenant) {
    try { const pending = presence[name]?.(tenant); pending?.catch?.(() => {}); } catch { /* Lifecycle owns its external error handling. */ }
  }
  function clearPending(entry) {
    if (entry.debounceTimer !== null) clearTimer(entry.debounceTimer);
    if (entry.idleTimer !== null) clearTimer(entry.idleTimer);
    entry.debounceTimer = entry.idleTimer = null;
    entry.changed.clear();
  }
  function closeEntry(entry) {
    if (entry.closed) return;
    entry.closed = true;
    clearPending(entry);
    tenants.delete(entry.tenant);
    if (entry.present) { entry.present = false; lifecycle('onStop', entry.tenant); }
    for (const stop of entry.stops.splice(0)) { try { stop(); } catch { /* Release every watcher. */ } }
    entry.subscribers.clear();
  }
  function callbackFailed(entry, subscriber) {
    if (entry.closed || !entry.subscribers.has(subscriber)) return;
    try { const pending = subscriber.onError?.(unavailable()); pending?.catch?.(() => {}); } catch { /* Broken client callbacks are isolated. */ }
    subscriber.unsubscribe();
  }
  function invoke(entry, subscriber, name, payload) {
    if (entry.closed || !entry.subscribers.has(subscriber)) return;
    try {
      const pending = subscriber[name]?.(payload);
      pending?.catch?.(() => callbackFailed(entry, subscriber));
    } catch { callbackFailed(entry, subscriber); }
  }
  function readySubscriber(entry, subscriber) {
    if (subscriber.ready || !entry.ready || entry.closed) return;
    subscriber.ready = true;
    invoke(entry, subscriber, 'onReady', Object.freeze({ revision: entry.revision }));
  }
  function fail(entry) {
    if (entry.closed) return;
    const subscribers = [...entry.subscribers];
    closeEntry(entry);
    for (const subscriber of subscribers) {
      try { const pending = subscriber.onError?.(unavailable()); pending?.catch?.(() => {}); } catch { /* Continue notifying other clients. */ }
    }
  }
  function flush(entry) {
    entry.debounceTimer = null;
    if (entry.closed || !entry.ready || !entry.changed.size) return;
    const collections = OPERATION_COLLECTIONS.filter(collection => entry.changed.has(collection));
    entry.changed.clear();
    const event = Object.freeze({ revision: entry.revision, collections: Object.freeze(collections) });
    for (const subscriber of [...entry.subscribers]) invoke(entry, subscriber, 'onEvent', event);
  }
  function snapshot(entry, collection, value) {
    if (entry.closed) return;
    let fingerprint;
    try { fingerprint = operationSnapshotFingerprint(collection, value); } catch { fail(entry); return; }
    const prior = entry.fingerprints.get(collection);
    entry.fingerprints.set(collection, fingerprint);
    if (prior !== undefined && prior !== fingerprint) {
      entry.revision = revision();
      if (collection === 'cancelamentos_direcionados') { entry.changed.add('limpezas'); entry.changed.add('demandas'); }
      else entry.changed.add(collection === 'ocupacao_atual' ? 'quartos' : collection);
      if (collection === 'proximos_checkins') entry.changed.add('quartos');
      if (entry.ready && entry.subscribers.size && entry.debounceTimer === null) entry.debounceTimer = later(() => flush(entry), debounceMs);
    }
    if (!entry.ready && entry.fingerprints.size === OPERATION_WATCHES.length) {
      entry.ready = true;
      entry.changed.clear(); // The ready barrier causes the initial authoritative reload.
      for (const subscriber of [...entry.subscribers]) readySubscriber(entry, subscriber);
    }
  }
  function startWatchers(entry) {
    for (const collection of OPERATION_WATCHES) {
      if (entry.closed) break;
      try {
        const stop = watch(entry.tenant, collection, { onSnapshot: value => snapshot(entry, collection, value), onError: () => fail(entry) });
        if (typeof stop !== 'function') throw new TypeError('Observador sem cancelamento');
        if (entry.closed) { try { stop(); } catch { /* Already closing. */ } }
        else entry.stops.push(stop);
      } catch { fail(entry); }
    }
  }
  function subscribe(tenant, { onEvent, onError, onReady } = {}) {
    if (!validTenant(tenant)) throw new TypeError('Propriedade inválida');
    if (typeof onEvent !== 'function' || onError !== undefined && typeof onError !== 'function'
      || onReady !== undefined && typeof onReady !== 'function') throw new TypeError('Assinante de operação inválido');
    let entry = tenants.get(tenant), created = false;
    if (!entry) {
      if (tenants.size >= maxTenants) throw new Error('Limite de propriedades observadas atingido');
      entry = { tenant, subscribers: new Set(), fingerprints: new Map(), stops: [], revision: revision(), changed: new Set(),
        debounceTimer: null, idleTimer: null, ready: false, present: false, closed: false };
      tenants.set(tenant, entry); created = true;
    }
    if (entry.idleTimer !== null) { clearTimer(entry.idleTimer); entry.idleTimer = null; }
    const subscriber = { onEvent, onError, onReady, ready: false, unsubscribe: null };
    let unsubscribed = false;
    subscriber.unsubscribe = () => {
      if (unsubscribed) return; unsubscribed = true;
      if (entry.closed || !entry.subscribers.delete(subscriber) || entry.subscribers.size) return;
      if (entry.present) { entry.present = false; lifecycle('onStop', tenant); }
      if (entry.debounceTimer !== null) { clearTimer(entry.debounceTimer); entry.debounceTimer = null; }
      entry.changed.clear();
      entry.idleTimer = later(() => closeEntry(entry), idleGraceMs);
    };
    entry.subscribers.add(subscriber);
    if (!entry.present) { entry.present = true; lifecycle('onStart', tenant); }
    if (created) startWatchers(entry);
    else if (entry.ready) queueMicrotask(() => readySubscriber(entry, subscriber));
    return subscriber.unsubscribe;
  }
  function configurePresence(handlers = {}) {
    if (!handlers || typeof handlers !== 'object' || handlers.onStart !== undefined && typeof handlers.onStart !== 'function'
      || handlers.onStop !== undefined && typeof handlers.onStop !== 'function') throw new TypeError('Presença de operação inválida');
    const active = [...tenants.values()].filter(entry => entry.present);
    for (const entry of active) lifecycle('onStop', entry.tenant);
    presence = { onStart: handlers.onStart || (() => {}), onStop: handlers.onStop || (() => {}) };
    for (const entry of active) lifecycle('onStart', entry.tenant);
  }
  return { subscribe, configurePresence,
    close() { for (const entry of [...tenants.values()]) fail(entry); },
    stats() { return { tenants: tenants.size, subscribers: [...tenants.values()].reduce((sum, entry) => sum + entry.subscribers.size, 0),
      watchers: [...tenants.values()].reduce((sum, entry) => sum + entry.stops.length, 0) }; },
  };
}

// Do not select() here: Firestore query field masks cannot be used with onSnapshot().
function watchFirestore(tenant, collection, { onSnapshot, onError }) {
  let active = true, stop = null;
  import('../config/firebase.js').then(({ tenantCollection }) => {
    if (!active) return;
    let query;
    if (collection === 'proximos_checkins' || collection === 'ocupacao_atual') query = tenantCollection(tenant, 'config').doc(collection);
    else {
      query = tenantCollection(tenant, collection);
      if (collection === 'cancelamentos_direcionados') query = query.where('status', '==', 'pendente');
      if (collection === 'limpezas' || collection === 'demandas') query = query.where('status', 'in', ['pendente', 'em_andamento']);
      if (collection === 'pedidos_quarto') query = query.where('status', 'in', ['aguardando_aceite', 'aceito', 'em_atendimento']);
    }
    const detach = query.onSnapshot(value => { if (active) onSnapshot(value); }, () => { if (active) onError(); });
    if (active) stop = detach;
    else detach();
  }).catch(() => { if (active) onError(); });
  return () => { if (!active) return; active = false; stop?.(); stop = null; };
}
const productionHub = createOperationEventHub({ watch: watchFirestore });
export const subscribeOperationEvents = (tenant, subscriber) => productionHub.subscribe(tenant, subscriber);
export const configureOperationPresence = handlers => productionHub.configurePresence(handlers);
export const closeOperationEvents = () => productionHub.close();
export const shutdownOperationEvents = closeOperationEvents;
