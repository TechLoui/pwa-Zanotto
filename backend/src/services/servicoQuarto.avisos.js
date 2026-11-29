import { badRequest } from '../utils/httpError.js';

// A bounded, shared snapshot for management alerts; no PMS or guest identity lookup.
export function createRoomServiceNoticeReader({ collectionFor, now = Date.now, ttlMs = 60_000, maxTenants = 100 } = {}) {
  if (typeof collectionFor !== 'function') throw new TypeError('collectionFor is required');
  const cache = new Map(), limit = 100;
  const copy = value => ({ ...value, itens: value.itens.map(item => ({ ...item })) });
  return async function readNotices(empresaId) {
    if (typeof empresaId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(empresaId)) throw badRequest('Propriedade inválida');
    let entry = cache.get(empresaId);
    if (entry?.value && entry.expires > now()) return copy(entry.value);
    if (!entry?.pending) {
      entry = { pending: null, value: null, expires: 0 };
      cache.delete(empresaId); cache.set(empresaId, entry);
      while (cache.size > maxTenants) cache.delete(cache.keys().next().value);
      entry.pending = Promise.resolve().then(async () => {
        const snapshot = await collectionFor(empresaId).orderBy('solicitadoEm', 'desc').limit(limit + 1).get();
        const value = { itens: snapshot.docs.slice(0, limit).filter(doc => doc.data().status === 'aguardando_aceite').map(doc => ({ id: doc.id, status: 'aguardando_aceite' })), parcial: snapshot.size > limit, limite: limit };
        entry.value = value; entry.expires = now() + ttlMs; return value;
      }).catch(error => { if (cache.get(empresaId) === entry) cache.delete(empresaId); throw error; }).finally(() => { entry.pending = null; });
    }
    return copy(await entry.pending);
  };
}
