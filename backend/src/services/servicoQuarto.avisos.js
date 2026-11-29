import { badRequest } from '../utils/httpError.js';

const liveStatuses = new Set(['aguardando_aceite', 'aceito', 'em_atendimento']);
const text = (value, max) => typeof value === 'string' ? value.slice(0, max) : null;
function epoch(value) {
  if (value == null) return NaN;
  const milliseconds = typeof value.toMillis === 'function' ? value.toMillis()
    : typeof value.toDate === 'function' ? value.toDate().getTime()
      : value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN;
  return Number.isFinite(milliseconds) ? milliseconds : NaN;
}
function notice(doc, at) {
  const value = doc.data(), expires = epoch(value.expiraEm);
  if (!liveStatuses.has(value.status) || Number.isFinite(expires) && expires <= at) return null;
  const scheduled = epoch(value.agendadoPara);
  // Explicit projection: room context, never reservation/session/contact fields.
  return {
    id: doc.id, status: value.status,
    quartoId: text(value.quartoId, 128),
    quartoNumero: typeof value.quartoNumero === 'number' && Number.isFinite(value.quartoNumero) ? String(value.quartoNumero) : text(value.quartoNumero, 160),
    servicoId: text(value.servicoId, 128), servicoNome: text(value.servicoNome, 160),
    observacao: text(value.observacao, 500),
    agendadoParaISO: Number.isFinite(scheduled) ? new Date(scheduled).toISOString() : null,
    camareiraId: text(value.camareiraId, 128),
  };
}

// The existing bounded snapshot serves sound and room cards without another read or PMS call.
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
        const at = now();
        const value = { itens: snapshot.docs.slice(0, limit).map(doc => notice(doc, at)).filter(Boolean), parcial: snapshot.size > limit, limite: limit };
        entry.value = value; entry.expires = now() + ttlMs; return value;
      }).catch(error => { if (cache.get(empresaId) === entry) cache.delete(empresaId); throw error; }).finally(() => { entry.pending = null; });
    }
    return copy(await entry.pending);
  };
}
