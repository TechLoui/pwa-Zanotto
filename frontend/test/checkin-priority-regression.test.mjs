import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

const roomSource = await fs.readFile(new URL('../public/assets/js/room-wait.js', import.meta.url), 'utf8');
const roomModuleUrl = 'data:text/javascript;base64,' + Buffer.from(roomSource).toString('base64');
const roomHelpers = await import(roomModuleUrl);
const taskSource = await fs.readFile(new URL('../public/assets/js/employee-tasks.js', import.meta.url), 'utf8');
const helpers = Object.keys(roomHelpers).join(',');
const { employeeTaskEntries } = await import('data:text/javascript;base64,' + Buffer.from(`const {${helpers}}=await import(${JSON.stringify(roomModuleUrl)});\n` + taskSource.slice(taskSource.indexOf('const OPEN ='))).toString('base64'));
const now = Date.parse('2026-12-01T12:00:00Z');
const usuarioId = 'maid-review', policy = { quartos: true, servicoQuarto: true };
const arrival = data => ({ data, precisao: 'dia', origem: 'artax', atualizadoEm: new Date(now).toISOString() });
const room = (id, numero, day, extra = {}) => ({ id, numero, statusLimpeza: 'sujo', ocupacao: { aplicavel: false, estado: 'indisponivel' }, ...(day ? { proximoCheckin: arrival(day) } : {}), ...extra });
const permutations = records => records.length < 2 ? [records] : records.flatMap((record, index) => permutations(records.filter((_, i) => i !== index)).map(rest => [record, ...rest]));

test('room check-in priority remains a total stable order across input permutations and personal tasks', () => {
  const rooms = [
    room('unknown-owned', '01', null, { limpezaAtiva: { id: 'own', status: 'pendente', camareiraId: usuarioId } }),
    room('tomorrow-owned', '02', '2026-12-02', { limpezaAtiva: { id: 'own-tomorrow', status: 'pendente', camareiraId: usuarioId } }),
    room('unknown-shared', '03'),
    room('today-shared', '23', '2026-12-01'),
  ];
  const before = structuredClone(rooms);
  const demands = [{ id: 'area', status: 'pendente', camareiraId: usuarioId, tipo: 'area', areaNome: 'Recepção' }];
  const requests = [{ id: 'guest', servicoId: 'arrumacao', status: 'aguardando_aceite', podeAceitar: true }];
  for (const records of permutations(rooms)) {
    const entries = employeeTaskEntries({ rooms: records, demands, requests, usuarioId, policy, now });
    assert.deepEqual(entries.map(entry => entry.id), ['guest', 'today-shared', 'tomorrow-owned', 'unknown-owned', 'area', 'unknown-shared']);
  }
  assert.deepEqual(rooms, before);
});

test('a pending tidy request without a dirty/waiting flag precedes cleaning independently of arrival', () => {
  const pending = room('tidy', '25', null, { statusLimpeza: 'limpo', esperaLimpeza: { aguardando: false }, limpezaAtiva: { id: 'tidy-job', status: 'pendente', camareiraId: usuarioId, servicoId: 'arrumacao', servicoNome: 'Arrumação' } });
  const tomorrow = room('checkout', '02', '2026-12-02', { esperaLimpeza: { aguardando: true, desde: '2026-11-30T03:00:00Z' } });
  const entries = employeeTaskEntries({ rooms: [tomorrow, pending], usuarioId, policy, now });
  assert.deepEqual(entries.map(entry => entry.id), ['tidy', 'checkout']);
  assert.equal(entries[0].title, 'Arrumação');
});

test('Brasília midnight changes tomorrow to today using the server time and never retains yesterday as future', () => {
  const metadata = { ...arrival('2026-12-01'), atualizadoEm: '2026-12-01T02:50:00Z' };
  const entry = { id: 'r', numero: '08', proximoCheckin: metadata };
  assert.equal(roomHelpers.roomCheckinInfo(entry, Date.parse('2026-12-01T02:59:00Z')).label, 'Check-in amanhã');
  assert.equal(roomHelpers.roomCheckinInfo(entry, Date.parse('2026-12-01T03:01:00Z')).label, 'Check-in hoje');
  assert.equal(roomHelpers.roomCheckinInfo({ ...entry, proximoCheckin: { ...metadata, data: '2026-11-30' } }, Date.parse('2026-12-01T03:01:00Z')), null);
  assert.equal(roomHelpers.roomCheckinInfo({ ...entry, servidorAgora: '2026-12-01T03:01:00Z' }).label, 'Check-in hoje');
});

test('expired arrival metadata supplies no false priority and administrative room order stays numeric', () => {
  const stale = room('stale', '23', '2026-12-01'); stale.proximoCheckin.atualizadoEm = '2026-11-29T12:00:00Z';
  const fresh = room('fresh', '25', '2026-12-02');
  assert.equal(roomHelpers.roomCheckinInfo(stale, now), null);
  assert.deepEqual(roomHelpers.sortRoomsByWaiting([stale, fresh], now).map(item => item.id), ['fresh', 'stale']);
  assert.deepEqual(roomHelpers.sortRoomsNumerically([fresh, stale]).map(item => item.id), ['stale', 'fresh']);
});

test('own running service and guest records remain present and deduplicated after priority sorting', () => {
  const own = { id: 'running', quartoId: 'own-room', camareiraId: usuarioId, status: 'em_andamento', servicoNome: 'Limpeza' };
  const entries = employeeTaskEntries({ usuarioId, policy, now, jobs: [own], rooms: [room('own-room', '08', '2026-12-01', { statusLimpeza: 'em_limpeza', limpezaAtiva: own }), room('available', '23', '2026-12-01'), room('guest-room', '25', '2026-12-01')], requests: [{ id: 'guest', quartoId: 'guest-room', servicoId: 'arrumacao', status: 'aceito', camareiraId: usuarioId }] });
  assert.equal(entries[0].id, 'guest');
  assert.equal(entries.filter(entry => entry.record?.id === own.id).length, 1);
  assert.equal(entries.find(entry => entry.record?.id === own.id).record.status, 'em_andamento');
  assert.equal(entries.some(entry => entry.id === 'guest-room'), false);
});
