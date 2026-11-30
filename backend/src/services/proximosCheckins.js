/** Minimal arrival metadata only. No guest identity or reservation ID is retained. */
export const CHECKIN_MAX_AGE_MS = 24 * 60 * 60 * 1000;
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
    if (!record || Number(record.status) !== 2) continue;
    if (!dataValida(record.checkin)) { naoMapeadas++; continue; }
    if (record.checkin < inicio || record.checkin > fim) continue;
    candidatas++;
    const ids = quartosDaReserva(record, index);
    if (!ids) { naoMapeadas++; continue; }
    for (const id of ids) if (!quartos[id] || record.checkin < quartos[id].data) {
      quartos[id] = { data: record.checkin, precisao: 'dia', origem: 'artax' };
    }
  }
  return { completa: naoMapeadas === 0, inicio, fim, quartos, candidatas, naoMapeadas };
}

export function checkinDoSnapshot(snapshot, roomId, now = Date.now()) {
  if (snapshot?.completa !== true) return null;
  const updated = snapshot.atualizadoEm?.toMillis?.() ?? Date.parse(snapshot.atualizadoEm || '');
  const record = snapshot.quartos?.[roomId], today = diaBrasilia(now);
  if (!Number.isFinite(updated) || updated > now + 60000 || now - updated > CHECKIN_MAX_AGE_MS
    || !dataValida(record?.data) || record.data < today || record.data > maisDias(today, 6)) return null;
  return { data: record.data, precisao: 'dia', origem: 'artax', atualizadoEm: new Date(updated).toISOString() };
}

/** Reuses a complete confirmed-list scan for three minutes, scoped by credential. */
export function createUpcomingCheckinReader({ now = Date.now, ttlMs = 180000, maxPages = 3, maxTenants = 100 } = {}) {
  const cache = new Map();
  return async function read(empresaId, client, rooms) {
    const identity = client.budget || client, time = now(), key = `${empresaId}|${diaBrasilia(time)}`;
    let entry = cache.get(key);
    if (entry?.identity === identity && entry.pending) return entry.pending;
    if (entry?.identity === identity && entry.until > time) return structuredClone(entry.result);
    if (cache.size >= maxTenants) cache.delete(cache.keys().next().value);
    entry = { identity, until: 0 }; cache.set(key, entry);
    entry.pending = (async () => {
      const records = []; let totalPages = 1;
      for (let page = 1; page <= totalPages; page++) {
        const data = await client.get('/bookings', { status: 2, per_page: 100, page });
        const count = Number(data?.total_pages), current = Number(data?.current_page ?? page);
        if (!Array.isArray(data?.bookings) || !Number.isInteger(count) || count < 0 || count > maxPages
          || current !== page || data.bookings.length > 100 || (count === 0 && data.bookings.length)) {
          return { completa: false, motivo: 'Consulta de próximas entradas parcial ou acima do limite seguro.' };
        }
        if (page > 1 && count !== totalPages) return { completa: false, motivo: 'A paginação de próximas entradas mudou durante a consulta.' };
        totalPages = count;
        records.push(...data.bookings);
      }
      return { ...projetarProximosCheckins(records, rooms, { now: time }), paginas: Math.max(1, totalPages) };
    })();
    try {
      const result = await entry.pending;
      entry.result = structuredClone(result); entry.until = time + ttlMs;
      return result;
    } finally { entry.pending = null; }
  };
}
