import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projetarOcupacao, ocupacaoDoSnapshot, ocupacaoUnidadeValida, ocupacaoParaQuarto, readOccupiedRooms, createSharedOccupancyMirror, OCUPACAO_MAX_AGE_MS } from '../src/services/ocupacaoQuartos.js';

const now = Date.parse('2026-12-01T12:00:00-03:00');
const rooms = [{ id: 'r17', artaxId: '17', numero: 'Suíte GOLD(17)', nome: 'Suíte GOLD(17)' }, { id: 'r24', artaxId: '24', numero: 'Suíte Gold Master(24)' }, { id: 'local', numero: 'Local sem PMS' }];
const booking = (values = {}) => ({ booking_id: 123, status: 3, checkin: '2026-11-30', checkout: '2026-12-02', units: 'Suíte GOLD(17)', ...values });
const snapshot = projection => ({ ...projection, observadoEm: new Date(now), atualizadoEm: new Date(now) });
const page = (bookings, values = {}) => ({ current_page: 1, total_pages: 1, total_bookings: bookings.length, bookings, ...values });

test('complete occupancy maps all imported rooms and strips guest/reservation data', () => {
  const projection = projetarOcupacao([booking({ holder_guest: { name: 'PRIVATE', email: 'private@example.org' } })], rooms, { now });
  assert.deepEqual(projection.quartos, { r17: { estado: 'ocupado', saidaPrevista: '2026-12-02' }, r24: { estado: 'livre', saidaPrevista: null } });
  assert.equal(/PRIVATE|private@example|booking_id|123/.test(JSON.stringify(projection)), false);
  assert.equal(ocupacaoDoSnapshot(snapshot(projection), 'r17', now).estado, 'ocupado');
  assert.equal(ocupacaoDoSnapshot(snapshot(projection), 'r24', now).estado, 'livre');
  assert.equal(ocupacaoDoSnapshot(snapshot(projection), 'local', now).estado, 'indisponivel');
  assert.equal(ocupacaoUnidadeValida(projection, rooms[0]), true);
  assert.equal(ocupacaoUnidadeValida(projection, { ...rooms[0], artaxId: 'changed' }), false);
});

test('status 3 remains occupied throughout checkout day and when a checkout is overdue', () => {
  for (const checkout of ['2026-12-01', '2026-11-30']) {
    const projection = projetarOcupacao([booking({ checkin: '2026-11-29', checkout })], rooms, { now });
    assert.equal(projection.quartos.r17.estado, 'ocupado');
  }
  assert.equal(projetarOcupacao([], rooms, { now }).quartos.r17.estado, 'livre', 'actual departure removes the stay from the checked-in source');
});

test('strict units support ID schema and exact legacy joined names without category/number guessing', () => {
  const byId = projetarOcupacao([booking({ units: undefined, rooms: [{ unit_id: 24 }] })], rooms, { now });
  assert.equal(byId.quartos.r24.estado, 'ocupado');
  const joined = projetarOcupacao([booking({ units: 'Suíte GOLD(17), Suíte Gold Master(24)' })], rooms, { now });
  assert.equal(joined.quartos.r17.estado, 'ocupado'); assert.equal(joined.quartos.r24.estado, 'ocupado');
  assert.equal(projetarOcupacao([booking({ units: 'Suíte Gold (17)' })], rooms, { now }).quartos.r17.estado, 'ocupado');
  for (const values of [{ units: '17' }, { units: 'Suíte GOLD' }, { units: 'Suíte GOLD(17), unknown' }, { rooms: [{ unit_id: 999, name: 'Suíte GOLD(17)' }] }, { checkin: '2026-12-02' }, { checkout: '2026-02-31' }, { status: 2 }]) assert.throws(() => projetarOcupacao([booking(values)], rooms, { now }));
  assert.throws(() => projetarOcupacao([booking()], [...rooms, { id: 'duplicate', artaxId: '17' }], { now }), /Ambiguous/);
  assert.throws(() => projetarOcupacao([booking()], [...rooms, { id: 'ambiguous', artaxId: '88', numero: 'Suíte GOLD(17)' }], { now }), /Unmapped/);
});

test('only positive later checkouts suppress historical status 3; current and checkout-day stays are protected', () => {
  const old = booking({ checkin: '2024-01-01', checkout: '2024-01-03' });
  const proof = booking({ status: 4, checkin: '2026-11-28', checkout: '2026-11-30' });
  assert.equal(projetarOcupacao([old], rooms, { now, checkoutProofs: [proof] }).quartos.r17.estado, 'livre');
  for (const bad of [{ ...proof, checkout: '2026-12-02' }, { ...proof, status: 2 }, { ...proof, units: 'unknown' }, { ...proof, checkin: '2024-01-01', checkout: '2024-01-02' }, { ...proof, checkin: '2026-11-30', checkout: '2026-11-30' }]) assert.equal(projetarOcupacao([old], rooms, { now, checkoutProofs: [bad] }).quartos.r17.estado, 'ocupado');
  for (const current of [booking(), booking({ checkout: '2026-12-01' })]) assert.equal(projetarOcupacao([old, current], rooms, { now, checkoutProofs: [proof] }).quartos.r17.estado, 'ocupado');
});

test('checkout proof scan is bounded, accepts only positive evidence from partial pages and stops once sufficient', async () => {
  const old = booking({ checkin: '2024-01-01', checkout: '2024-01-03' }), proof = booking({ status: 4, checkin: '2026-11-28', checkout: '2026-11-30' });
  let calls = [];
  const client = { async getFresh(_path, query) { calls.push(query); return query.status === 3 ? page([old]) : page([proof], { total_pages: 55, total_bookings: 5401 }); } };
  const result = await readOccupiedRooms(client, rooms, { now }); assert.equal(result.quartos.r17.estado, 'livre'); assert.equal(result.paginasSaidas, 1); assert.equal(calls.length, 2);
  calls = [];
  const unproved = await readOccupiedRooms({ async getFresh(_path, query) { calls.push(query); if (query.status === 3) return page([old]); return page([], { current_page: query.page, total_pages: 55, total_bookings: 5401 }); } }, rooms, { now });
  assert.equal(unproved.quartos.r17.estado, 'ocupado'); assert.equal(unproved.historicosSemConfirmacao, 1); assert.equal(calls.length, 4, 'one checked-in page plus at most three checkout pages');
  const failed = await readOccupiedRooms({ async getFresh(_path, query) { if (query.status === 3) return page([old]); throw Error('checkout unavailable'); } }, rooms, { now });
  assert.equal(failed.quartos.r17.estado, 'ocupado');
});

test('missing, stale, future, incomplete and day-old observations never advertise vacancy', () => {
  const valid = snapshot(projetarOcupacao([], rooms, { now }));
  for (const bad of [null, { ...valid, completa: false }, { ...valid, observadoEm: new Date(now - OCUPACAO_MAX_AGE_MS) }, { ...valid, observadoEm: new Date(now + 1) }, { ...valid, atualizadoEm: null }]) assert.equal(ocupacaoDoSnapshot(bad, 'r24', now).estado, 'indisponivel');
  const midnight = Date.parse('2026-12-02T00:00:01-03:00');
  assert.equal(ocupacaoDoSnapshot({ ...valid, observadoEm: new Date(midnight - 2000), atualizadoEm: new Date(midnight - 1000) }, 'r24', midnight).estado, 'indisponivel');
});

test('room DTO expires from observation start or midnight, hides IDs and rejects remapped units', () => {
  const complete = snapshot(projetarOcupacao([], rooms, { now }));
  const dto = ocupacaoParaQuarto(complete, rooms[0], now);
  assert.equal(dto.validaAte, new Date(now + 90000).toISOString()); assert.equal(dto.aplicavel, true);
  assert.equal(JSON.stringify(dto).includes('unidades'), false); assert.equal(JSON.stringify(dto).includes('artaxId'), false);
  assert.equal(ocupacaoParaQuarto(complete, { ...rooms[0], artaxId: 'changed' }, now).estado, 'indisponivel');
  assert.equal(ocupacaoParaQuarto(null, rooms[2], now).aplicavel, false);
  const late = Date.parse('2026-12-01T23:59:30-03:00'), end = { ...complete, observadoEm: new Date(late), atualizadoEm: new Date(late + 1000) };
  assert.equal(ocupacaoParaQuarto(end, rooms[0], late + 1000).validaAte, '2026-12-02T03:00:00.000Z');
});

test('bounded fresh list supports stable pages and rejects partial/changing/duplicate/oversized scans', async () => {
  const calls = [], client = { get() { throw Error('cache forbidden'); }, async getFresh(path, query) { calls.push([path, query]); return query.page === 1 ? page([booking()], { total_pages: 2, total_bookings: 2 }) : page([booking({ booking_id: 124, units: 'Suíte Gold Master(24)' })], { current_page: 2, total_pages: 2, total_bookings: 2 }); } };
  const result = await readOccupiedRooms(client, rooms, { now });
  assert.equal(result.completa, true); assert.equal(result.paginas, 2); assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], ['/bookings', { status: 3, per_page: 100, page: 1 }]);
  for (const payload of [page([], { total_bookings: 1 }), page([], { total_pages: 4 }), page([booking(), booking()]), page([booking()], { current_page: 2 }), page([], { total_bookings: '0' })]) await assert.rejects(readOccupiedRooms({ async getFresh() { return payload; } }, rooms, { now }));
  await assert.rejects(readOccupiedRooms({ async getFresh(_path, { page: p }) { return page([], { current_page: p, total_pages: p === 1 ? 2 : 1 }); } }, rooms, { now }));
  assert.equal((await readOccupiedRooms({ async getFresh() { return page([], { total_pages: 0 }); } }, rooms, { now })).quartos.r17.estado, 'livre');
});

test('all panels and daemon share one pending scan and failure backoff', async () => {
  let time = now, calls = 0, release, fail = false, claims = 0, saved;
  const client = { budget: {} }, mirror = createSharedOccupancyMirror({ now: () => time, maxAwaitMs: 100,
    integration: async () => ({ client }), claim: async () => { claims++; return { claimed: true, observadoEm: time }; }, capture: async () => rooms,
    read: async () => { calls++; if (fail) throw Error('source'); await new Promise(resolve => { release = resolve; }); return projetarOcupacao([booking()], rooms, { now: time }); },
    save: async (_id, projection) => { saved = snapshot(projection); return saved; }, failed: async () => { saved = { ...saved, completa: false }; return saved; },
  });
  const pending = [mirror('house'), mirror('house'), mirror('house', { awaitCompletion: true })];
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls, 1); release();
  const result = await Promise.all(pending); assert.deepEqual(result[0], result[2]); assert.equal(claims, 1);
  await mirror('house'); assert.equal(calls, 1);
  time += 30001; fail = true; assert.equal((await mirror('house')).completa, false);
  await mirror('house'); assert.equal(calls, 2); time += 180001; await mirror('house'); assert.equal(calls, 3);
});

test('web wait is bounded while daemon joins the full pending source', async () => {
  let release, calls = 0;
  const client = {}, mirror = createSharedOccupancyMirror({ maxAwaitMs: 10, integration: async () => ({ client }), claim: async () => ({ claimed: true, observadoEm: now }), capture: async () => rooms,
    read: async () => { calls++; await new Promise(resolve => { release = resolve; }); return { completa: true }; }, save: async (_id, data) => data, failed: async () => ({ completa: false }) });
  assert.equal(await mirror('house'), null); const full = mirror('house', { awaitCompletion: true }); release();
  assert.equal((await full).completa, true); assert.equal(calls, 1);
});
