import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const moduleURL = 'data:text/javascript;base64,' + Buffer.from(await fs.readFile(new URL('../public/assets/js/room-wait.js', import.meta.url))).toString('base64');
const { roomWaitInfo, formatRoomWait, sortRoomsByWaiting, roomWaitMarkup, roomWaitServerNow } = await import(moduleURL);
const now = Date.parse('2026-11-29T15:00:00Z');
test('work signals distinguish service, assignment and execution without inventing an owner', async () => {
  const { roomWorkState, roomWorkClasses, roomWorkMarkup } = await import(moduleURL);
  const esc = value => String(value).replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  for (const status of ['concluida', 'cancelada', undefined]) {
    assert.equal(roomWorkState({ status }), null); assert.equal(roomWorkMarkup({ status }, esc), '');
  }
  const tidy = { status: 'pendente', servicoId: 'arrumacao', servicoNome: 'Arrumação', camareiraId: 'maid', camareiraNome: '<Francinete>' };
  assert.match(roomWorkClasses(tidy), /work-tidy work-assigned/);
  assert.match(roomWorkMarkup(tidy, esc), /Aguardando início/);
  assert.match(roomWorkMarkup(tidy, esc), /&lt;Francinete&gt;/);
  const active = { ...tidy, status: 'em_andamento' };
  assert.match(roomWorkClasses(active), /work-tidy work-running/);
  assert.match(roomWorkMarkup(active, esc), /Em execução/);
  assert.doesNotMatch(roomWorkMarkup(active, esc, { showService: false }), /room-work-service/);
  const open = { status: 'pendente', servicoId: 'limpeza' };
  assert.match(roomWorkClasses(open), /work-cleaning work-open/);
  assert.match(roomWorkMarkup(open, esc), /Disponível para a equipe/);
  assert.doesNotMatch(roomWorkMarkup(open, esc), /room-work-owner/);
});
const dirty = (id, numero, hours, origin = 'artax') => ({ id, numero, statusLimpeza: 'sujo', esperaLimpeza: { aguardando: true, desde: new Date(now - hours * 3600000).toISOString(), origem: origin, referencia: 'deteccao' } });

test('longest waiting rooms come first; owned pending keeps its queue age', () => {
  const rooms = [dirty('new', '01', 1), { ...dirty('owned', '20', 8, 'checkout'), limpezaAtiva: { status: 'pendente', camareiraId: 'maid' } }, dirty('old', '25', 12), { id: 'unknown', numero: '02', statusLimpeza: 'sujo' }, { id: 'running', numero: '03', statusLimpeza: 'em_limpeza', esperaLimpeza: { aguardando: false } }, { id: 'clean', numero: '04', statusLimpeza: 'limpo' }];
  assert.deepEqual(sortRoomsByWaiting(rooms, now).map(room => room.id), ['old', 'owned', 'new', 'unknown', 'running', 'clean']);
  assert.equal(rooms[0].id, 'new');
});
test('dirty alone is never classified as post-checkout or given an invented start', () => {
  assert.deepEqual(roomWaitInfo({ statusLimpeza: 'sujo', sincronizadoEm: '2026-11-29T13:00:00Z' }, now), { waiting: true, checkout: false, since: null, elapsed: null, reference: null });
  assert.equal(roomWaitInfo(dirty('checkout', '10', 3, 'checkout'), now).checkout, true);
});
test('date-only, malformed or future marks stay unknown and an active execution is not waiting', () => {
  for (const value of ['2026-11-29', 'invalid', '2026-11-29T16:00:00Z', null]) assert.equal(roomWaitInfo({ ...dirty('x', '1', 1), esperaLimpeza: { aguardando: true, desde: value } }, now).since, null);
  assert.equal(roomWaitInfo({ statusLimpeza: 'sujo', limpezaAtiva: { status: 'em_andamento' } }, now).waiting, false);
  assert.equal(roomWaitInfo({ ...dirty('x', '1', 1), esperaLimpeza: { aguardando: false } }, now).waiting, false);
});
test('ties and unknown marks have a stable numeric room order', () => {
  const rooms = [dirty('b', '10', 2), dirty('a', '2', 2), { id: 'd', numero: '13', statusLimpeza: 'sujo' }, { id: 'c', numero: '3', statusLimpeza: 'sujo' }];
  assert.deepEqual(sortRoomsByWaiting(rooms, now).map(room => room.numero), ['2', '10', '3', '13']);
});
test('human duration covers minutes, hours and days without a second counter', () => {
  assert.equal(formatRoomWait(59000), 'Menos de 1 min'); assert.equal(formatRoomWait(65 * 60000), '1h 5min'); assert.equal(formatRoomWait(1500 * 60000), '1d 1h'); assert.equal(formatRoomWait(null), 'Sem horário registrado');
});
test('markup names the registered reference and escapes room IDs', () => {
  const esc = value => String(value).replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const markup = roomWaitMarkup(dirty('<unsafe>', '1', 3, 'checkout'), esc, now);
  assert.match(markup, /Pós-checkout/); assert.match(markup, /Desde a identificação/); assert.match(markup, />3h</); assert.ok(!markup.includes('<unsafe>'));
  assert.match(roomWaitMarkup(dirty('a', '1', 3), esc), /Conferindo tempo/);
  assert.equal(roomWaitMarkup({ statusLimpeza: 'limpo' }, esc, now), '');
});
test('display clock uses the server anchor rather than the device wall clock', () => {
  const anchor = { serverEpochMs: now, performanceMs: performance.now() - 60000 }, original = Date.now;
  try { Date.now = () => 0; const observed = roomWaitServerNow(anchor); assert.ok(observed >= now + 60000 && observed < now + 61000); } finally { Date.now = original; }
});
