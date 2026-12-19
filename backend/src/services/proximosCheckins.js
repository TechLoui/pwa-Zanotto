/** Minimal arrival metadata only. No guest identity or reservation ID is retained. */
import { BOOKING_STATUS } from './artax/adapter.js';
export const CHECKIN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const CHECKIN_REFRESH_MS = 15 * 60 * 1000;
export const CHECKIN_RETRY_MS = 3 * 60 * 1000;
const dayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
export const diaBrasilia = value => dayFormatter.format(new Date(value));
export function dataValida(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const maisDias = (day, days) => new Date(Date.parse(day + 'T12:00:00Z') + days * 86400000).toISOString().slice(0, 10);
const normalizar = value => String(value ?? '').normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');

export function compararNumeroQuarto(a, b) {
  const label = item => String(item?.numero || item?.nome || '').trim();
  const number = value => value.match(/^(\d+)[A-Za-z]?$/)?.[1] || value.match(/\(\s*(\d+)\s*\)\s*$/)?.[1] || null;
  const left = label(a), right = label(b), nLeft = number(left), nRight = number(right);
  if (Boolean(nLeft) !== Boolean(nRight)) return nLeft ? -1 : 1;
  return (nLeft && nRight ? nLeft.localeCompare(nRight, 'pt-BR', { numeric: true }) : 0)
    || left.localeCompare(right, 'pt-BR', { numeric: true }) || String(a?.id || '').localeCompare(String(b?.id || ''));
}

function indiceUnidades(rooms) {
  const byId = new Map(), names = new Map();
  for (const room of rooms) {
    if (!room?.id || room.ativo === false) continue;
    if (room.artaxId != null) byId.set(String(room.artaxId), room.id);
    for (const value of [room.numero, room.nome]) {
      const key = normalizar(value); if (!key) continue;
      if (!names.has(key)) names.set(key, new Set());
      names.get(key).add(room.id);
    }
  }
  const exact = value => { const ids = names.get(normalizar(value)); return ids?.size === 1 ? [...ids][0] : null; };
  return { byId, exact };
}

function quartosDaReserva(record, index) {
  if (Array.isArray(record.rooms) && record.rooms.length) {
    const ids = record.rooms.map(room => room && (index.byId.get(String(room.unit_id ?? '')) || index.exact(room.name)));
    return ids.every(Boolean) ? [...new Set(ids)] : null;
  }
  if (typeof record.units !== 'string' || !record.units.trim()) return null;
  const one = index.exact(record.units); if (one) return [one];
  // The verified Artax list joins multiple full unit names with a comma. Never
  // guess by room category, a contained number, or a partially matched segment.
  const parts = record.units.split(',').map(value => value.trim());
  if (parts.length < 2 || parts.some(value => !value)) return null;
  const ids = parts.map(index.exact);
  return ids.every(Boolean) ? [...new Set(ids)] : null;
}

export function projetarProximosCheckins(records, rooms, { now = Date.now(), dias = 7 } = {}) {
  const inicio = diaBrasilia(now), fim = maisDias(inicio, dias - 1), index = indiceUnidades(rooms), quartos = {};
  let candidatas = 0, naoMapeadas = 0;
  for (const record of records) {
    const status = Number(record?.status);
    if (![BOOKING_STATUS.CONFIRMADO, BOOKING_STATUS.PRE_RESERVA].includes(status)) continue;
    const preReserva = status === BOOKING_STATUS.PRE_RESERVA;
    if (!dataValida(record.checkin)) { naoMapeadas++; continue; }
    if (record.checkin < inicio || record.checkin > fim) continue;
    candidatas++;
    const ids = quartosDaReserva(record, index);
    if (!ids) { naoMapeadas++; continue; }
    for (const id of ids) {
      const anterior = quartos[id];
      if (!anterior || record.checkin < anterior.data || record.checkin === anterior.data && !preReserva && anterior.preReserva) {
        quartos[id] = { data: record.checkin, precisao: 'dia', origem: 'artax', ...(preReserva ? { preReserva: true } : {}) };
      }
    }
  }
  return { completa: naoMapeadas === 0, incluiPreReservas: true, inicio, fim, quartos, candidatas, naoMapeadas };
}

export function checkinDoSnapshot(snapshot, roomId, now = Date.now()) {
  if (snapshot?.completa !== true) return null;
  const updated = snapshot.atualizadoEm?.toMillis?.() ?? Date.parse(snapshot.atualizadoEm || '');
  const record = snapshot.quartos?.[roomId], today = diaBrasilia(now);
  if (!Number.isFinite(updated) || updated > now + 60000 || now - updated > CHECKIN_MAX_AGE_MS
    || !dataValida(record?.data) || record.data < today || record.data > maisDias(today, 6)) return null;
  return { data: record.data, precisao: 'dia', origem: 'artax', atualizadoEm: new Date(updated).toISOString(),
    ...(record.preReserva === true ? { preReserva: true } : {}) };
}

export function precisaAtualizarCheckins(snapshot, now, intervaloMs = CHECKIN_REFRESH_MS) {
  const updated = snapshot?.atualizadoEm?.toMillis?.() ?? Date.parse(snapshot?.atualizadoEm || '');
  return snapshot?.completa !== true || snapshot.incluiPreReservas !== true || !Number.isFinite(updated) || updated > now + 60000
    || now - updated >= intervaloMs || snapshot.inicio !== diaBrasilia(now);
}

/** Refresh only arrival metadata, never room/cleaning status. State/transport are injected. */
export function createUpcomingSnapshotRefresher({ integration, claim, save, failed, read,
  now = Date.now, refreshMs = CHECKIN_REFRESH_MS, retryMs = CHECKIN_RETRY_MS, maxAwaitMs = 5000, maxTenants = 100 } = {}) {
  const entries = new Map();
  const observed = snapshot => {
    const field = snapshot?.observadoEm || snapshot?.tentativaEm || snapshot?.atualizadoEm;
    return field?.toMillis?.() ?? Date.parse(field || '');
  };
  const latest = (incoming, cached) => Number.isFinite(observed(cached)) && (!Number.isFinite(observed(incoming)) || observed(cached) > observed(incoming)) ? cached : incoming;
  const wait = async (entry, fallback) => {
    const remaining = Math.max(0, maxAwaitMs - (now() - entry.started));
    if (!remaining) return fallback;
    let timer;
    try { return await Promise.race([entry.pending, new Promise(resolve => { timer = setTimeout(() => resolve(fallback), remaining); })]); }
    finally { clearTimeout(timer); }
  };
  return async function refresh(empresaId, rooms, snapshot) {
    const time = now();
    if (!precisaAtualizarCheckins(snapshot, time, refreshMs)) return snapshot;
    let configured;
    try { configured = await integration(empresaId); }
    catch { return snapshot; }
    if (!configured?.client) return snapshot;
    const identity = configured.client.budget || configured.client;
    let entry = entries.get(empresaId);
    if (entry?.identity === identity && entry.pending) return wait(entry, latest(snapshot, entry.snapshot));
    if (entry?.identity === identity && entry.day === diaBrasilia(time) && entry.until > time) return latest(snapshot, entry.snapshot);
    if (entries.size >= maxTenants && !entries.has(empresaId)) entries.delete(entries.keys().next().value);
    entry = { identity, day: diaBrasilia(time), started: time, until: 0, pending: null, snapshot }; entries.set(empresaId, entry);
    entry.pending = (async () => {
      let lease;
      try {
        lease = await claim(empresaId, { now: time, refreshMs, retryMs });
        if (!lease.claimed) { entry.until = lease.nextAt || time + retryMs; entry.snapshot = lease.snapshot || snapshot; return entry.snapshot; }
        const result = await read(empresaId, configured.client, rooms);
        if (entries.get(empresaId) !== entry) return snapshot;
        const saved = await save(empresaId, result, lease, now());
        entry.until = now() + (result?.completa === true ? refreshMs : retryMs);
        entry.snapshot = saved || snapshot;
        return entry.snapshot;
      } catch {
        entry.until = now() + retryMs;
        if (!lease?.claimed || entries.get(empresaId) !== entry) return snapshot;
        try { entry.snapshot = await failed(empresaId, lease, now(), retryMs) || snapshot; return entry.snapshot; }
        catch { return snapshot; }
      }
    })().finally(() => { entry.pending = null; });
    return wait(entry, snapshot);
  };
}

/** Reuses the bounded arrival scan for three minutes, scoped by credential. */
export function createUpcomingCheckinReader({ now = Date.now, ttlMs = 180000, maxPages = 3, maxTenants = 100 } = {}) {
  const cache = new Map();
  return async function read(empresaId, client, rooms) {
    const identity = client.budget || client, time = now(), key = `${empresaId}|${diaBrasilia(time)}`;
    let entry = cache.get(key);
    if (entry?.identity === identity && entry.pending) return entry.pending;
    if (entry?.identity === identity && entry.until > time) {
      if (entry.error) throw entry.error;
      return structuredClone(entry.result);
    }
    if (cache.size >= maxTenants) cache.delete(cache.keys().next().value);
    entry = { identity, until: 0 }; cache.set(key, entry);
    entry.pending = (async () => {
      const records = [];
      let paginas = 0;
      for (const status of [BOOKING_STATUS.CONFIRMADO, BOOKING_STATUS.PRE_RESERVA]) {
        let totalPages = 1;
        for (let page = 1; page <= totalPages; page++) {
          const data = await client.get('/bookings', { status, per_page: 100, page });
          const count = Number(data?.total_pages), current = Number(data?.current_page ?? page);
          if (!Array.isArray(data?.bookings) || !Number.isInteger(count) || count < 0 || count > maxPages
            || current !== page || data.bookings.length > 100 || (count === 0 && data.bookings.length)) {
            return { completa: false, motivo: 'Consulta de próximas entradas parcial ou acima do limite seguro.' };
          }
          if (page > 1 && count !== totalPages) return { completa: false, motivo: 'A paginação de próximas entradas mudou durante a consulta.' };
          totalPages = count;
          paginas++;
          records.push(...data.bookings);
        }
      }
      return { ...projetarProximosCheckins(records, rooms, { now: time }), paginas };
    })();
    try {
      const result = await entry.pending;
      entry.result = structuredClone(result); entry.until = time + ttlMs;
      return result;
    } catch (error) {
      entry.error = error; entry.until = now() + ttlMs;
      throw error;
    } finally { entry.pending = null; }
  };
}
