import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const { roomCheckinInfo, roomCheckinMarkup, sortRoomsByWaiting, sortRoomsNumerically, roomObservedStatus, roomDisplayStatus, roomObservedMarkup } = await import('data:text/javascript;base64,' + Buffer.from(await fs.readFile(new URL('../public/assets/js/room-wait.js', import.meta.url))).toString('base64'));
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
test('a pre-reservation is labelled and prioritised by its real arrival date', () => {
  const today = dirty('possible', 'Bangalô Colonial', 8, '2026-11-30');
  today.proximoCheckin.preReserva = true;
  assert.match(roomCheckinMarkup(today, value => value, now), /Pré-reserva hoje/);
  assert.deepEqual(sortRoomsByWaiting([dirty('later', '23', 2, '2026-12-02'), today, dirty('confirmed-today', '03', 1, '2026-11-30')], now).map(room => room.id),
    ['confirmed-today', 'possible', 'later']);
});

test('room tab stays numeric across labels, statuses, service requests and next-arrival dates', () => {
  const rooms = [dirty('23', 'Suíte Gold Master (23)', 2, '2026-11-30'), dirty('8', '08', 1), dirty('10', '10', 5), { id: 'bungalow', numero: 'Bangalô Colonial' }];
  assert.deepEqual(sortRoomsNumerically(rooms).map(room => room.id), ['8', '10', '23', 'bungalow']);
});

test('a pending service on a clean room participates in arrival priority, while a running room never becomes waiting',()=>{
 const pending={...dirty('today-pending','23',1,'2026-11-30'),statusLimpeza:'limpo',esperaLimpeza:{aguardando:false},limpezaAtiva:{status:'pendente',camareiraId:'assigned'}};
 const running={...dirty('running','01',12,'2026-11-30'),statusLimpeza:'em_limpeza',limpezaAtiva:{status:'em_andamento'}};
 assert.deepEqual(sortRoomsByWaiting([dirty('tomorrow','02',8,'2026-12-01'),running,pending],now).map(room=>room.id),['today-pending','tomorrow','running']);
});

test('room display accepts only a current matching Artax marker and keeps task execution separate',()=>{
 const task={id:'live',status:'em_andamento',camareiraId:'maid'};
 const room={statusLimpeza:'limpo',limpezaAtivaId:'live',limpezaAtiva:task};
 const marker={limpezaId:'live',status:'dirty',observadoEm:'2026-12-01T12:00:00Z'};
 assert.equal(roomDisplayStatus(room),'em_limpeza','legacy stale clean snapshot cannot hide a running service');
 assert.equal(roomObservedStatus({...room,statusArtaxDuranteServico:marker}),'sujo');
 assert.equal(roomDisplayStatus({...room,statusArtaxDuranteServico:marker}),'sujo');
 assert.equal(roomDisplayStatus({...room,statusArtaxDuranteServico:{...marker,status:'clean'}}),'limpo');
 assert.match(roomObservedMarkup({...room,statusArtaxDuranteServico:marker}),/Quarto sujo/);
 assert.equal(roomObservedMarkup(room),'');
 for(const invalid of [{...marker,limpezaId:'previous'},{...marker,status:'unknown'},{...marker,observadoEm:'invalid'}]){
  assert.equal(roomObservedStatus({...room,statusArtaxDuranteServico:invalid}),null);assert.equal(roomDisplayStatus({...room,statusArtaxDuranteServico:invalid}),'em_limpeza');
 }
 assert.equal(roomObservedStatus({...room,limpezaAtivaId:null,statusArtaxDuranteServico:marker}),null);
 assert.equal(task.status,'em_andamento');assert.equal(task.camareiraId,'maid');
});
