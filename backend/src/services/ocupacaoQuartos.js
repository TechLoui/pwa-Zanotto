/** Authoritative occupancy metadata only: no guest identity or reservation IDs are retained. */
import { diaBrasilia, dataValida } from './proximosCheckins.js';

export const OCUPACAO_REFRESH_MS = 30_000;
export const OCUPACAO_RETRY_MS = 180_000;
export const OCUPACAO_MAX_AGE_MS = 90_000;
const epoch = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));
const normalized = value => typeof value === 'string' ? value.normalize('NFKC').trim().replace(/\s+/g, ' ').replace(/\s*\(\s*(\d+)\s*\)$/, '($1)').toLocaleLowerCase('pt-BR') : '';
const identifier = value => (typeof value === 'string' || typeof value === 'number' && Number.isSafeInteger(value))
  && String(value).trim() === String(value) && String(value).length > 0 && String(value).length <= 128
  && !/[\u0000-\u001f\u007f]/.test(String(value)) ? String(value) : null;
const unavailable = () => ({ estado: 'indisponivel', atualizadoEm: null, saidaPrevista: null });

export const ocupacaoUnidadeValida = (snapshot, quarto) => Boolean(quarto?.id && quarto.artaxId != null
  && snapshot?.unidades?.[quarto.id] === String(quarto.artaxId));

export function ocupacaoDoSnapshot(snapshot, quartoId, now = Date.now()) {
  const observed = epoch(snapshot?.observadoEm), updated = epoch(snapshot?.atualizadoEm), record = snapshot?.quartos?.[quartoId];
  if (snapshot?.completa !== true || !Number.isFinite(now) || !Number.isFinite(observed) || !Number.isFinite(updated)
    || observed > now || updated > now + 1000 || updated < observed || now - observed >= OCUPACAO_MAX_AGE_MS
    || diaBrasilia(observed) !== diaBrasilia(now) || !['ocupado', 'livre'].includes(record?.estado)
    || record.estado === 'ocupado' && !dataValida(record.saidaPrevista)) return unavailable();
  return { estado: record.estado, atualizadoEm: new Date(updated).toISOString(), saidaPrevista: record.estado === 'ocupado' ? record.saidaPrevista : null };
}

/** Public room DTO: binds the observed PMS unit without exposing the unit ID. */
export function ocupacaoParaQuarto(snapshot, room, now = Date.now()) {
  const ocupacao = ocupacaoDoSnapshot(ocupacaoUnidadeValida(snapshot, room) ? snapshot : null, room?.id, now);
  const observed = epoch(snapshot?.observadoEm);
  const tomorrow = Number.isFinite(observed) ? Date.parse(diaBrasilia(observed) + 'T00:00:00-03:00') + 86400000 : NaN;
  return { ...ocupacao, aplicavel: room?.artaxId != null,
    validaAte: ocupacao.estado !== 'indisponivel' ? new Date(Math.min(observed + OCUPACAO_MAX_AGE_MS, tomorrow)).toISOString() : null };
}

function unitIndex(rooms) {
  const byId = new Map(), byName = new Map(), imported = [], unidades = {};
  for (const room of rooms) {
    if (!room?.id || room.ativo === false || room.artaxId == null) continue;
    const id = identifier(room.artaxId); if (!id || byId.has(id)) throw Error('Ambiguous occupancy unit');
    byId.set(id, room.id); imported.push(room.id); unidades[room.id] = id;
    for (const value of [room.numero, room.nome]) {
      const key = normalized(value); if (!key) continue;
      if (!byName.has(key)) byName.set(key, new Set());
      byName.get(key).add(room.id);
    }
  }
  const exact = value => { const matches = byName.get(normalized(value)); return matches?.size === 1 ? [...matches][0] : null; };
  return { byId, exact, imported, unidades };
}
function bookingRooms(record, index) {
  if (Array.isArray(record.rooms) && record.rooms.length) {
    const ids = record.rooms.map(unit => {
      // A provided ID is authoritative. A conflicting/unknown ID never falls back to a name.
      if (unit?.unit_id != null) return index.byId.get(identifier(unit.unit_id));
      return index.exact(unit?.name);
    });
    return ids.every(Boolean) ? [...new Set(ids)] : null;
  }
  if (typeof record.units !== 'string' || !record.units.trim()) return null;
  const one = index.exact(record.units); if (one) return [one];
  const parts = record.units.split(',').map(value => value.trim());
  if (parts.length < 2 || parts.some(value => !value)) return null;
  const ids = parts.map(index.exact); return ids.every(Boolean) ? [...new Set(ids)] : null;
}

const validStay = record => record && dataValida(record.checkin) && dataValida(record.checkout) && record.checkin < record.checkout;

export function projetarOcupacao(records, rooms, { now = Date.now(), checkoutProofs = [] } = {}) {
  const dia = diaBrasilia(now), index = unitIndex(rooms), quartos = Object.fromEntries(index.imported.map(id => [id, { estado: 'livre', saidaPrevista: null }]));
  const departures = new Map(); let historicosSemConfirmacao = 0;
  // A bounded partial checkout list is useful ONLY as positive evidence. Missing
  // bookings never establish vacancy. No checkout/booking identifiers survive projection.
  for (const proof of checkoutProofs) {
    if (proof?.status !== 4 || !validStay(proof) || proof.checkout > dia) continue;
    const ids = bookingRooms(proof, index); if (!ids) continue;
    for (const id of ids) {
      if (!departures.has(id)) departures.set(id, []);
      departures.get(id).push({ entrada: proof.checkin, saida: proof.checkout });
    }
  }
  for (const record of records) {
    if (record?.status !== 3 || !validStay(record)) throw Error('Invalid occupied booking');
    // Status 3, including an overdue checkout, remains authoritative until the
    // PMS records the actual departure. Never infer vacancy from a planned date.
    if (record.checkin > dia) throw Error('Inconsistent occupied booking dates');
    const ids = bookingRooms(record, index); if (!ids) throw Error('Unmapped occupied booking');
    for (const id of ids) {
      if (record.checkout < dia && departures.get(id)?.some(proof => proof.entrada >= record.checkout)) continue;
      if (record.checkout < dia) historicosSemConfirmacao++;
      const prior = quartos[id];
      quartos[id] = { estado: 'ocupado', saidaPrevista: prior.estado === 'ocupado' && prior.saidaPrevista > record.checkout ? prior.saidaPrevista : record.checkout };
    }
  }
  return { completa: true, dia, quartos, unidades: index.unidades, historicosSemConfirmacao };
}

/** One bounded list scan, shared across all rooms. Partial/changing pages are never vacancy proof. */
export async function readOccupiedRooms(client, rooms, { now = Date.now(), maxPages = 3 } = {}) {
  const records = [], seen = new Set(); let pages = 1, expectedTotal;
  for (let page = 1; page <= Math.max(1, pages); page++) {
    const data = await (typeof client.getFresh === 'function' ? client.getFresh('/bookings', { status: 3, per_page: 100, page }) : client.get('/bookings', { status: 3, per_page: 100, page }));
    if (!data || !Array.isArray(data.bookings) || !Number.isInteger(data.current_page) || data.current_page !== page
      || !Number.isInteger(data.total_pages) || data.total_pages < 0 || data.total_pages > maxPages
      || !Number.isInteger(data.total_bookings) || data.total_bookings < 0 || data.total_bookings > maxPages * 100
      || data.bookings.length > 100 || data.total_pages === 0 && (data.total_bookings || data.bookings.length)
      || page > 1 && (data.total_pages !== pages || data.total_bookings !== expectedTotal)) throw Error('Invalid occupancy pagination');
    pages = data.total_pages; expectedTotal = data.total_bookings;
    for (const record of data.bookings) {
      const id = identifier(record?.booking_id); if (!id || seen.has(id)) throw Error('Invalid occupancy booking');
      seen.add(id); records.push(record);
    }
  }
  if (seen.size !== expectedTotal) throw Error('Incomplete occupancy pagination');
  const checkoutProofs = []; let projected = projetarOcupacao(records, rooms, { now }), checkoutPages = 0, totalCheckoutPages = 1, totalCheckouts;
  if (projected.historicosSemConfirmacao) {
    for (let page = 1; page <= Math.min(totalCheckoutPages, maxPages); page++) {
      try {
        const data = await (typeof client.getFresh === 'function' ? client.getFresh('/bookings', { status: 4, per_page: 100, page }) : client.get('/bookings', { status: 4, per_page: 100, page }));
        if (!data || !Array.isArray(data.bookings) || data.bookings.length > 100 || data.current_page !== page
          || !Number.isInteger(data.total_pages) || data.total_pages < 0 || data.total_pages > 10000
          || !Number.isInteger(data.total_bookings) || data.total_bookings < 0 || data.total_bookings > 1000000
          || data.total_pages === 0 && (data.total_bookings || data.bookings.length)
          || page > 1 && (data.total_pages !== totalCheckoutPages || data.total_bookings !== totalCheckouts)) break;
        totalCheckoutPages = data.total_pages; totalCheckouts = data.total_bookings; checkoutPages++;
        checkoutProofs.push(...data.bookings);
        projected = projetarOcupacao(records, rooms, { now, checkoutProofs });
        if (!projected.historicosSemConfirmacao) break;
      } catch { break; } // Unproved overdue stays remain blocked; partial checkout data cannot advertise vacancy.
    }
  }
  return { ...projected, paginas: Math.max(1, pages), paginasSaidas: checkoutPages };
}

/** Single flight + persisted claim. HTTP waits are bounded; the daemon awaits the entire scan. */
export function createSharedOccupancyMirror({ integration, claim, capture, read = readOccupiedRooms, save, failed, unavailable: invalidate = async () => null,
  now = Date.now, refreshMs = OCUPACAO_REFRESH_MS, retryMs = OCUPACAO_RETRY_MS, maxAwaitMs = 5000, maxTenants = 100 } = {}) {
  const entries = new Map();
  async function wait(entry, awaitCompletion) {
    if (awaitCompletion) return entry.pending;
    const remaining = Math.max(0, maxAwaitMs - (now() - entry.started)); if (!remaining) return null;
    let timer;
    try { return await Promise.race([entry.pending, new Promise(resolve => { timer = setTimeout(() => resolve(null), remaining); })]); }
    finally { clearTimeout(timer); }
  }
  return async function refresh(empresaId, { awaitCompletion = false } = {}) {
    let configured;
    try { configured = await integration(empresaId); } catch { try { return await invalidate(empresaId); } catch { return null; } }
    if (!configured?.client) { try { return await invalidate(empresaId); } catch { return null; } }
    const identity = configured.client.budget || configured.client, version = epoch(configured.config?.atualizadoEm), time = now();
    let entry = entries.get(empresaId);
    if (entry?.identity === identity && Object.is(entry.version, version)) {
      if (entry.pending) return wait(entry, awaitCompletion);
      if (entry.until > time) return entry.snapshot;
    }
    if (entries.size >= maxTenants && !entries.has(empresaId)) entries.delete(entries.keys().next().value);
    entry = { identity, version, started: time, until: 0, snapshot: null, pending: null }; entries.set(empresaId, entry);
    entry.pending = (async () => {
      let lease;
      try {
        lease = await claim(empresaId, { now: time, refreshMs, retryMs, integration: configured });
        if (!lease.claimed) { entry.until = lease.nextAt || time + refreshMs; entry.snapshot = lease.snapshot || null; return entry.snapshot; }
        const rooms = await capture(empresaId), result = await read(configured.client, rooms, { now: lease.observadoEm });
        if (entries.get(empresaId) !== entry) return null;
        entry.snapshot = await save(empresaId, result, lease, now(), refreshMs);
        entry.until = now() + (entry.snapshot?.completa === true ? refreshMs : retryMs);
        return entry.snapshot;
      } catch {
        entry.until = now() + retryMs;
        if (lease?.claimed && entries.get(empresaId) === entry) {
          try { entry.snapshot = await failed(empresaId, lease, now(), retryMs); } catch { entry.snapshot = null; }
        }
        return entry.snapshot;
      }
    })().finally(() => { entry.pending = null; });
    return wait(entry, awaitCompletion);
  };
}
