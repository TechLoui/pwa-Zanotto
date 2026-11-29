import { createHmac, timingSafeEqual } from 'node:crypto';
import { HttpError } from '../utils/httpError.js';

const DAY_MS = 86_400_000;
const MESSAGE = 'Não foi possível confirmar a hospedagem. Confira o dado informado ou procure a recepção.';
const unavailable = () => Object.assign(new HttpError(503, MESSAGE), { code: 'SERVICO_QUARTO_IDENTIDADE_INDISPONIVEL' });
const denied = () => Object.assign(new HttpError(403, MESSAGE), { code: 'SERVICO_QUARTO_IDENTIDADE_NAO_CONFIRMADA' });
const invalid = () => Object.assign(new HttpError(400, MESSAGE), { code: 'SERVICO_QUARTO_IDENTIDADE_INVALIDA' });
const tenantId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function dayAt(time) {
  const parts = Object.fromEntries(dayFormatter.formatToParts(new Date(time)).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function validDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00.000Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
function bookingId(value) {
  if (typeof value === 'number') return Number.isSafeInteger(value) && value > 0 ? String(value) : null;
  if (typeof value !== 'string' || !/^\d{1,20}$/.test(value) || BigInt(value) <= 0n) return null;
  return BigInt(value).toString();
}
function unitId(value) {
  if (typeof value !== 'string' && !(typeof value === 'number' && Number.isSafeInteger(value))) return null;
  const text = String(value);
  return text && text.length <= 128 && text.trim() === text && !/[\u0000-\u001f\u007f]/.test(text) ? text : null;
}
function email(value) {
  if (typeof value !== 'string' || value.length > 254) return null;
  const text = value.trim().toLowerCase();
  return /^[^\s@\u0000-\u001f\u007f]+@[^\s@\u0000-\u001f\u007f]+\.[^\s@\u0000-\u001f\u007f]+$/.test(text) ? text : null;
}
function phones(value) {
  if (typeof value !== 'string' || value.length > 64 || !/^[+\d\s().-]+$/.test(value)) return [];
  const compact = value.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return [];
  let digits = compact.replace(/^\+/, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (!/^[1-9]\d{7,14}$/.test(digits)) return [];
  const result = new Set([digits]);
  // Exact full-number comparison is always supported. Only Brazil's explicit
  // country prefix is equivalent to a complete domestic DDD+subscriber number.
  if (!compact.startsWith('+') && !compact.startsWith('00') && [10, 11].includes(digits.length)) result.add('55' + digits);
  if (digits.startsWith('55') && [12, 13].includes(digits.length)) result.add(digits.slice(2));
  return [...result];
}
function same(a, b) {
  if (!opaque(a) || !opaque(b)) return false;
  return timingSafeEqual(Buffer.from(a, 'base64url'), Buffer.from(b, 'base64url'));
}
const hmac = (secret, purpose, values) => createHmac('sha256', secret).update(JSON.stringify(['servico-quarto', 1, purpose, ...values])).digest('base64url');
const activeDay = (record, today) => record.status === 3 && record.checkin <= today && today <= record.checkout;

/**
 * Restricted process cache: at most 30s for the occupied list and details.
 * Only HMAC contact verifiers and the minimum booking/unit metadata are retained;
 * guest names, documents, raw identifiers and PMS error bodies are never retained.
 * Together with the existing client's 10s GET cache, changes are not instant:
 * allow up to 40s of cached observation, rather than claiming live occupancy.
 */
export function createServicoQuartoIdentity({
  obterArtax = async empresaId => (await import('./integracao.service.js')).obterArtax(empresaId),
  now = Date.now, getSecret = () => process.env.ENCRYPTION_KEY,
  listTtlMs = 30_000, detailTtlMs = 30_000, maxTenants = 50, maxDetails = 100, maxPages = 10, maxBookings = 1000, maxCandidates = 5,
} = {}) {
  if (typeof obterArtax !== 'function' || typeof now !== 'function' || typeof getSecret !== 'function'
    || ![listTtlMs, detailTtlMs].every(value => Number.isInteger(value) && value >= 1 && value <= 30_000)
    || ![maxTenants, maxDetails, maxPages, maxBookings, maxCandidates].every(value => Number.isInteger(value) && value > 0)
    || maxTenants > 100 || maxDetails > 250 || maxPages > 10 || maxBookings > 1000 || maxCandidates > 5) throw new TypeError('Configuração de identificação inválida');
  const tenants = new Map();
  const failureTtl = Math.min(10_000, listTtlMs, detailTtlMs);
  const time = () => { const value = now(); if (typeof value !== 'number' || !Number.isFinite(value)) throw unavailable(); return value; };

  function contactHashes(holder, context) {
    if (!holder || typeof holder !== 'object' || Array.isArray(holder)) throw unavailable();
    if (holder.phones != null && (!Array.isArray(holder.phones) || holder.phones.length > 10)) throw unavailable();
    const mail = email(holder.email);
    const phoneHashes = [...new Set((holder.phones || []).flatMap(phones).map(value => hmac(context.secret, 'contact', [context.empresaId, 'telefone', value])))].sort();
    const emails = mail ? [hmac(context.secret, 'contact', [context.empresaId, 'email', mail])] : [];
    const name = typeof holder.name === 'string' ? holder.name.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ').slice(0, 512) : '';
    return { email: emails, telefone: phoneHashes, stamp: hmac(context.secret, 'holder', [context.empresaId, hmac(context.secret, 'name', [name]), emails, phoneHashes]) };
  }
  function project(raw, context, detail = false) {
    if (!raw || typeof raw !== 'object' || !bookingId(raw.booking_id) || typeof raw.status !== 'number'
      || !Number.isInteger(raw.status) || !validDay(raw.checkin) || !validDay(raw.checkout) || raw.checkin > raw.checkout) throw unavailable();
    if (detail && !Array.isArray(raw.rooms)) throw unavailable();
    return {
      id: bookingId(raw.booking_id), status: raw.status, checkin: raw.checkin, checkout: raw.checkout,
      contacts: contactHashes(raw.holder_guest, context),
      ...(detail ? { units: [...new Set(raw.rooms.map(room => unitId(room?.unit_id)).filter(Boolean))] } : {}),
    };
  }
  async function contextFor(empresaId, quarto) {
    if (!tenantId(empresaId) || !quarto || quarto.ativo === false || !unitId(quarto.artaxId)
      || (quarto.empresaId !== undefined && quarto.empresaId !== empresaId)) throw denied();
    const secret = getSecret();
    if (!(typeof secret === 'string' || Buffer.isBuffer(secret)) || !secret.length || secret.length > 4096) throw unavailable();
    // obterArtax checks the active company and active/configured integration on
    // EVERY verification, even when the PMS response cache is still valid.
    const integration = await obterArtax(empresaId);
    if (!integration?.client || typeof integration.client.get !== 'function' || integration.config?.ativo !== true) throw unavailable();
    const config = integration.config;
    const updated = config.atualizadoEm?.toMillis?.() ?? (typeof config.atualizadoEm === 'string' ? config.atualizadoEm : null);
    const signature = hmac(secret, 'integration', [empresaId, integration.authMode || config.authMode || '', config.clientIdEnc || '', config.clientSecretEnc || '', config.apiKeyEnc || '', updated]);
    const at = time();
    for (const [id, cached] of tenants) if (!cached.list.pending && ![...cached.details.values()].some(entry => entry.pending) && (at < cached.lastUse || at - cached.lastUse > 30_000)) tenants.delete(id);
    let cache = tenants.get(empresaId);
    if (!cache || cache.signature !== signature) cache = { signature, lastUse: at, list: {}, details: new Map() };
    tenants.delete(empresaId);
    while (tenants.size >= maxTenants) tenants.delete(tenants.keys().next().value);
    cache.lastUse = at; tenants.set(empresaId, cache);
    return { empresaId, secret, client: integration.client, cache, room: String(quarto.id || ''), unit: String(quarto.artaxId) };
  }
  function cached(entry, ttl, load) {
    const at = time();
    if (entry.pending) return entry.pending;
    if (entry.data && at >= entry.loadedAt && at < entry.expiresAt) return Promise.resolve(entry.data);
    if (entry.failedAt !== undefined && at >= entry.failedAt && at < entry.failedAt + failureTtl) return Promise.reject(unavailable());
    entry.data = null;
    const pending = Promise.resolve().then(load).then(data => {
      entry.loadedAt = at; entry.expiresAt = at + ttl; entry.data = data; entry.failedAt = undefined; entry.pending = null; return data;
    }, () => { entry.failedAt = time(); entry.pending = null; throw unavailable(); });
    entry.pending = pending;
    return pending;
  }
  function occupied(context) {
    return cached(context.cache.list, listTtlMs, async () => {
      const records = new Map(), observed = new Set(); let pages = 1, expectedTotal;
      for (let page = 1; page <= pages; page++) {
        const data = await context.client.get('/bookings', { status: 3, per_page: 100, page });
        if (!data || !Array.isArray(data.bookings) || !Number.isInteger(data.current_page) || data.current_page !== page
          || !Number.isInteger(data.total_pages) || data.total_pages < 1 || data.total_pages > maxPages
          || !Number.isInteger(data.total_bookings) || data.total_bookings < 0 || data.total_bookings > maxBookings
          || data.bookings.length > 100 || (page > 1 && (data.total_pages !== pages || data.total_bookings !== expectedTotal))) throw unavailable();
        pages = data.total_pages;
        expectedTotal = data.total_bookings;
        for (const raw of data.bookings) {
          const record = project(raw, context);
          if (observed.has(record.id)) throw unavailable();
          observed.add(record.id);
          if (!activeDay(record, dayAt(time()))) continue;
          records.set(record.id, record);
          if (records.size > maxBookings) throw unavailable();
        }
      }
      // A partial or changing pagination is not proof that a stay disappeared.
      if (observed.size !== expectedTotal) throw unavailable();
      return [...records.values()];
    });
  }
  function detail(context, id) {
    let entry = context.cache.details.get(id);
    context.cache.details.delete(id);
    if (!entry) entry = {};
    while (context.cache.details.size >= maxDetails) context.cache.details.delete(context.cache.details.keys().next().value);
    context.cache.details.set(id, entry);
    return cached(entry, detailTtlMs, async () => {
      const record = project(await context.client.get('/booking/' + id), context, true);
      if (record.id !== id) throw unavailable();
      return record;
    });
  }
  function result(context, record) {
    const values = [context.empresaId, context.room, context.unit, record.id, record.checkin, record.checkout];
    return {
      hospedagemId: hmac(context.secret, 'stay', values),
      // Date-only PMS fields do not establish an actual checkout time. Status 3
      // remains authoritative on checkout day; this is its technical end-of-day
      // limit in SP, NOT an invented hotel checkout hour.
      checkoutEm: new Date(Date.parse(record.checkout + 'T00:00:00.000-03:00') + DAY_MS).toISOString(),
      ocupacaoVersao: hmac(context.secret, 'occupancy', [...values, record.contacts.stamp]),
    };
  }
  function validDetail(context, candidate, record) {
    return activeDay(record, dayAt(time())) && record.checkin === candidate.checkin && record.checkout === candidate.checkout && record.units.includes(context.unit);
  }

  async function verificarHospedagem({ empresaId, quarto, identificador, modo } = {}) {
    if (!['telefone', 'email'].includes(modo)) throw invalid();
    const values = modo === 'email' ? [email(identificador)].filter(Boolean) : phones(identificador);
    if (!values.length) throw invalid();
    try {
      const context = await contextFor(empresaId, quarto);
      const verifiers = values.map(value => hmac(context.secret, 'contact', [empresaId, modo, value]));
      const matches = record => record.contacts[modo].some(saved => verifiers.some(value => same(saved, value)));
      const candidates = (await occupied(context)).filter(record => activeDay(record, dayAt(time())) && matches(record));
      if (!candidates.length || candidates.length > maxCandidates) throw denied();
      const confirmed = [];
      for (const candidate of candidates) {
        const record = await detail(context, candidate.id);
        if (validDetail(context, candidate, record) && matches(record)) confirmed.push(result(context, record));
      }
      if (confirmed.length !== 1) throw denied();
      return confirmed[0];
    } catch (error) {
      if (error?.code === 'SERVICO_QUARTO_IDENTIDADE_NAO_CONFIRMADA') throw denied();
      throw unavailable();
    }
  }

  async function verificarVinculo({ empresaId, quarto, hospedagemId, ocupacaoVersao } = {}) {
    if (!opaque(hospedagemId) || !opaque(ocupacaoVersao)) return false;
    try {
      const context = await contextFor(empresaId, quarto);
      const candidates = (await occupied(context)).filter(record => activeDay(record, dayAt(time())) && same(result(context, record).hospedagemId, hospedagemId));
      if (candidates.length !== 1) return false;
      const record = await detail(context, candidates[0].id);
      if (!validDetail(context, candidates[0], record)) return false;
      const current = result(context, record);
      return same(current.hospedagemId, hospedagemId) && same(current.ocupacaoVersao, ocupacaoVersao);
    } catch (error) {
      if (error?.code === 'SERVICO_QUARTO_IDENTIDADE_NAO_CONFIRMADA') return false;
      throw unavailable();
    }
  }

  return { verificarHospedagem, verificarVinculo };
}

const identity = createServicoQuartoIdentity();
export const verificarHospedagem = identity.verificarHospedagem;
export const verificarVinculo = identity.verificarVinculo;
