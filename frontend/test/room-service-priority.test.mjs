import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source = await fs.readFile(new URL('../public/assets/js/room-service-priority.js', import.meta.url));
const { createRoomServiceIndex, roomServiceRequest, prioritizeRoomServices, roomServiceMarkup } = await import('data:text/javascript;base64,' + source.toString('base64'));
const request = (quartoId, extra = {}) => ({ id: `pedido-${quartoId}`, quartoId, status: 'aguardando_aceite', servicoNome: 'Arrumação', agendadoParaISO: '2026-11-29T15:00:00Z', solicitadoEm: '2026-11-29T13:00:00Z', ...extra });
const esc = value => String(value).replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

test('only active requests with the exact room ID are indexed; room number never links another room', () => {
  const index = createRoomServiceIndex([request('room-a'), request('room-b', { status: 'concluido' }), { ...request(''), quartoNumero: '23' }, request('room-c', { status: 'cancelado' }), null]);
  assert.equal(index.size, 1);
  assert.equal(roomServiceRequest({ id: 'room-a' }, index).id, 'pedido-room-a');
  assert.equal(roomServiceRequest({ id: 'other-property-room', numero: '23' }, index), null);
  assert.equal(roomServiceRequest({ id: 'room-b' }, index), null);
});

test('scheduled, released, accepted and running requests retain the room highlight until terminal status', () => {
  for (const status of ['agendado', 'aguardando_aceite', 'aceito', 'em_atendimento']) assert.equal(roomServiceRequest({ id: 'room' }, createRoomServiceIndex([request('room', { status })])).status, status);
  for (const status of ['concluido', 'concluida', 'cancelado', 'cancelada', 'expirado', undefined]) assert.equal(roomServiceRequest({ id: 'room' }, createRoomServiceIndex([request('room', { status })])), null);
});

test('the earliest live scheduled request is shown per room, with request time as a tie breaker', () => {
  const late = request('same', { id: 'late', agendadoParaISO: '2026-11-29T17:00:00Z' });
  const first = request('same', { id: 'first', solicitadoEm: '2026-11-29T12:00:00Z' });
  const unscheduled = request('same', { id: 'invalid', agendadoParaISO: 'invalid' });
  const index = createRoomServiceIndex([late, request('same'), first, unscheduled]);
  assert.equal(index.get('same').id, 'first');
  assert.equal(late.id, 'late');
});

test('room requests rise first by schedule while unrelated rooms keep their existing waiting order', () => {
  const rooms = [{ id: 'dirty-oldest' }, { id: 'late-service' }, { id: 'dirty-newer' }, { id: 'early-service' }, { id: 'clean' }];
  const before = rooms.map(room => room.id);
  const index = createRoomServiceIndex([request('late-service', { agendadoParaISO: '2026-11-29T18:00:00Z' }), request('early-service')]);
  assert.deepEqual(prioritizeRoomServices(rooms, index).map(room => room.id), ['early-service', 'late-service', 'dirty-oldest', 'dirty-newer', 'clean']);
  assert.deepEqual(rooms.map(room => room.id), before);
});

test('equal or missing schedule keeps the prior room order; malformed input does not invent a priority', () => {
  const rooms = [{ id: 'second' }, { id: 'first' }, { id: 'ordinary' }];
  assert.deepEqual(prioritizeRoomServices(rooms, createRoomServiceIndex([request('first'), request('second')])).map(room => room.id), ['second', 'first', 'ordinary']);
  assert.deepEqual(prioritizeRoomServices(rooms, createRoomServiceIndex([request('first', { agendadoParaISO: null, solicitadoEm: null }), request('second', { agendadoParaISO: 'invalid', solicitadoEm: null })])).map(room => room.id), ['second', 'first', 'ordinary']);
  assert.deepEqual(prioritizeRoomServices(null), []);
  assert.equal(createRoomServiceIndex({ itens: [request('first')] }).size, 0);
});

test('fallback requires an explicit guest request marker and a live room execution', () => {
  assert.equal(roomServiceRequest({ id: 'room', limpezaAtiva: { id: 'clean', status: 'pendente', servicoNome: 'Limpeza' } }), null);
  for (const marker of [{ origem: 'hospede' }, { pedidoQuartoId: 'guest-id' }, { solicitacaoHospedeId: 'guest-id' }]) {
    const pending = { id: 'room', limpezaAtiva: { id: 'clean', status: 'pendente', servicoNome: 'Limpeza', ...marker } };
    assert.equal(roomServiceRequest(pending).status, 'aceito');
    assert.equal(roomServiceRequest({ ...pending, limpezaAtiva: { ...pending.limpezaAtiva, status: 'em_andamento' } }).status, 'em_atendimento');
    assert.equal(roomServiceRequest({ ...pending, limpezaAtiva: { ...pending.limpezaAtiva, status: 'concluida' } }), null);
  }
});

test('request summaries escape the service and observation and format the scheduled time in Brasília', () => {
  const index = createRoomServiceIndex([request('room', { servicoNome: '<img onerror="alert(1)">', observacao: '<script>alert(1)</script> & toalhas' })]);
  const markup = roomServiceMarkup({ id: 'room' }, index, esc);
  assert.match(markup, /room-service-signal/);
  assert.match(markup, /icons-modern\/room-service\.webp/);
  assert.match(markup, /Serviço de quarto/);
  assert.match(markup, /&lt;img onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(markup, /&lt;script&gt;alert\(1\)&lt;\/script&gt; &amp; toalhas/);
  assert.match(markup, /12:00/);
  assert.doesNotMatch(markup, /<script>|<img onerror/);
});

test('missing schedule and observation omit empty metadata instead of showing unknown waiting blocks', () => {
  const index = createRoomServiceIndex([request('room', { agendadoParaISO: 'not-a-date', observacao: null, servicoNome: '' })]);
  const markup = roomServiceMarkup({ id: 'room' }, index, esc);
  assert.match(markup, /Serviço solicitado/);
  assert.doesNotMatch(markup, /<time|<p>|Sem horário|Aguardando limpeza/);
  assert.equal(roomServiceMarkup({ id: 'ordinary' }, index, esc), '');
});
