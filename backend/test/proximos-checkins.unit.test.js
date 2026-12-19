import { test } from 'node:test';
import assert from 'node:assert/strict';
import { projetarProximosCheckins, checkinDoSnapshot, createUpcomingCheckinReader, compararNumeroQuarto, diaBrasilia } from '../src/services/proximosCheckins.js';

const now = Date.parse('2026-11-30T13:00:00Z');
const rooms = [{ id: 'artax_1', artaxId: '1', numero: 'Suíte Gold (01)' }, { id: 'artax_2', artaxId: '2', numero: 'Suíte Gold (02)' }, { id: 'artax_3', artaxId: '3', numero: 'Bangalô Colonial' }];
const booking = (date, units, extra = {}) => ({ status: 2, checkin: date, units, holder_guest: { name: 'Private fixture name' }, booking_id: 123, ...extra });

test('confirmed arrivals map exact full unit names, comma-separated units and structured IDs without retaining guest data', () => {
  const result = projetarProximosCheckins([
    booking('2026-12-02', 'Suíte Gold (01)'), booking('2026-12-01', 'Suíte Gold (01), Suíte Gold (02)'),
    booking('2026-11-30', '', { rooms: [{ unit_id: '3' }] }),
  ], rooms, { now });
  assert.equal(result.completa, true);
  assert.deepEqual(Object.keys(result.quartos).sort(), ['artax_1', 'artax_2', 'artax_3']);
  assert.equal(result.quartos.artax_1.data, '2026-12-01');
  assert.equal(result.quartos.artax_3.data, '2026-11-30');
  assert.deepEqual(Object.keys(result.quartos.artax_1).sort(), ['data', 'origem', 'precisao']);
  assert.ok(!JSON.stringify(result).includes('Private fixture'));
  assert.ok(!JSON.stringify(result).includes('booking_id'));
});

test('cancelled, hosted, past and beyond-seven-day records never become a check-in priority', () => {
  const records = [3, 4, 5, 6].map(status => booking('2026-11-30', 'Suíte Gold (01)', { status }));
  records.push(booking('2026-11-29', 'Suíte Gold (02)'), booking('2026-12-07', 'Bangalô Colonial'));
  assert.deepEqual(projetarProximosCheckins(records, rooms, { now }).quartos, {});
});

test('a confirmed arrival on the same date wins over a pre-reservation, regardless of response order', () => {
  const confirmed = booking('2026-11-30', 'Bangalô Colonial');
  const tentative = { ...confirmed, status: 1 };
  for (const records of [[confirmed, tentative], [tentative, confirmed]]) {
    assert.deepEqual(projetarProximosCheckins(records, rooms, { now }).quartos.artax_3,
      { data: '2026-11-30', origem: 'artax', precisao: 'dia' });
  }
});

test('Brasília day boundaries keep the local previous date before 03:00 UTC', () => {
  assert.equal(diaBrasilia(Date.parse('2026-12-01T02:59:59Z')), '2026-11-30');
  assert.equal(diaBrasilia(Date.parse('2026-12-01T03:00:00Z')), '2026-12-01');
});

test('ambiguous or unmapped units and malformed dates mark the entire snapshot incomplete instead of inventing a mapping', () => {
  for (const record of [booking('2026-11-30', 'Gold'), booking('2026-11-30', 'Suíte Gold (01), unknown'), booking('2026-02-30', 'Suíte Gold (01)')]) {
    assert.equal(projetarProximosCheckins([record], rooms, { now }).completa, false);
  }
  const ambiguous = [...rooms, { id: 'duplicate', numero: 'Suíte Gold (01)' }];
  assert.equal(projetarProximosCheckins([booking('2026-11-30', 'Suíte Gold (01)')], ambiguous, { now }).completa, false);
});

test('snapshot projection rejects partial, stale, expired or malformed dates; date-only data stays date-only', () => {
  const base = { completa: true, atualizadoEm: new Date(now).toISOString(), quartos: { artax_1: { data: '2026-12-01', precisao: 'dia', origem: 'artax' } } };
  assert.deepEqual(checkinDoSnapshot(base, 'artax_1', now), { data: '2026-12-01', precisao: 'dia', origem: 'artax', atualizadoEm: new Date(now).toISOString() });
  assert.equal(checkinDoSnapshot({ ...base, completa: false }, 'artax_1', now), null);
  assert.equal(checkinDoSnapshot(base, 'artax_1', now + 86400001), null);
  assert.equal(checkinDoSnapshot({ ...base, quartos: { artax_1: { data: '2026-11-29' } } }, 'artax_1', now), null);
  assert.equal(checkinDoSnapshot(base, 'missing', now), null);
});

test('arrival reader scans a bounded list once, coalesces calls and caches three minutes without booking-detail requests', async () => {
  let time = now, calls = 0;
  const client = { async get(path, query) {
    calls++; assert.equal(path, '/bookings');
    if (query.status === 1) return { current_page: 1, total_pages: 1, bookings: [booking('2026-11-30', 'Bangalô Colonial', { status: 1 })] };
    assert.equal(query.status, 2);
    return { current_page: query.page, total_pages: 2, bookings: query.page === 1 ? [booking('2026-12-01', 'Suíte Gold (01)'), booking('2026-12-02', 'Bangalô Colonial')] : [] };
  } };
  const read = createUpcomingCheckinReader({ now: () => time });
  const [a, b] = await Promise.all([read('one', client, rooms), read('one', client, rooms)]);
  assert.deepEqual(a, b); assert.equal(calls, 3);
  assert.deepEqual(a.quartos.artax_3, { data: '2026-11-30', origem: 'artax', precisao: 'dia', preReserva: true });
  await read('one', client, rooms); assert.equal(calls, 3);
  await read('two', client, rooms); assert.equal(calls, 6);
  time += 180001; await read('one', client, rooms); assert.equal(calls, 9);
  await read('one', { ...client }, rooms); assert.equal(calls, 12);
});

test('arrival reader stops at an excessive first-page total and refuses pagination changes instead of clearing old data', async () => {
  let calls = 0;
  const excessive = { async get() { calls++; return { current_page: 1, total_pages: 4, bookings: [] }; } };
  assert.equal((await createUpcomingCheckinReader({ now: () => now })('one', excessive, rooms)).completa, false);
  assert.equal(calls, 1);
  const changed = { async get(_path, query) { return { current_page: query.page, total_pages: query.page === 1 ? 2 : 1, bookings: [] }; } };
  assert.equal((await createUpcomingCheckinReader({ now: () => now })('two', changed, rooms)).completa, false);
});

test('room number comparator extracts the final number and leaves named accommodation after numeric rooms', () => {
  assert.deepEqual([{ numero: 'Bangalô Colonial' }, { numero: 'Suíte Master (23)' }, { numero: '10' }, { numero: '02' }].sort(compararNumeroQuarto).map(room => room.numero), ['02', '10', 'Suíte Master (23)', 'Bangalô Colonial']);
});

test('a failed confirmed-list request is shared and does not retry again before the three-minute cooldown',async()=>{
 let time=now,calls=0;const client={async get(){calls++;throw Error('Simulated outage');}};
 const read=createUpcomingCheckinReader({now:()=>time});
 await assert.rejects(read('tenant',client,rooms));await assert.rejects(read('tenant',client,rooms));assert.equal(calls,1);
 time+=180001;await assert.rejects(read('tenant',client,rooms));assert.equal(calls,2);
});
