import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const { roomCheckinInfo, roomCheckinMarkup, sortRoomsByWaiting, sortRoomsNumerically } = await import('data:text/javascript;base64,' + Buffer.from(await fs.readFile(new URL('../public/assets/js/room-wait.js', import.meta.url))).toString('base64'));
const now = Date.parse('2026-11-30T13:00:00Z');
const dirty = (id, number, hours, day = null) => ({ id, numero: number, statusLimpeza: 'sujo', esperaLimpeza: { aguardando: true, desde: new Date(now - hours * 3600000).toISOString() }, ...(day ? { proximoCheckin: { data: day, precisao: 'dia', origem: 'artax', atualizadoEm: new Date(now).toISOString() } } : {}) });

test('governance prioritizes nearest confirmed arrival before longest wait, with waiting age and number as ties', () => {
  const rooms = [dirty('old', '1', 12), dirty('tomorrow', '2', 5, '2026-12-01'), dirty('today-new', '03', 1, '2026-11-30'), dirty('today-old', '20', 3, '2026-11-30')];
  assert.deepEqual(sortRoomsByWaiting(rooms, now).map(room => room.id), ['today-old', 'today-new', 'tomorrow', 'old']);
  assert.equal(rooms[0].id, 'old');
});
test('unknown, expired and partial check-ins do not invent priority or a time', () => {
  assert.equal(roomCheckinInfo(dirty('unknown', '1', 1), now), null);
  assert.equal(roomCheckinInfo(dirty('past', '1', 1, '2026-11-29'), now), null);
  const stale = dirty('stale', '1', 1, '2026-12-01'); stale.proximoCheckin.atualizadoEm = '2026-11-28T12:00:00Z';
  assert.equal(roomCheckinInfo(stale, now), null);
  const markup = roomCheckinMarkup(dirty('x', '1', 1, '2026-11-30'), value => value, now);
  assert.match(markup, /Check-in hoje/); assert.ok(!markup.includes('14:00')); assert.match(markup, /sem horário/);
});
test('room tab stays numeric across labels, statuses, service requests and next-arrival dates', () => {
  const rooms = [dirty('23', 'Suíte Gold Master (23)', 2, '2026-11-30'), dirty('8', '08', 1), dirty('10', '10', 5), { id: 'bungalow', numero: 'Bangalô Colonial' }];
  assert.deepEqual(sortRoomsNumerically(rooms).map(room => room.id), ['8', '10', '23', 'bungalow']);
});
