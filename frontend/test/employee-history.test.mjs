import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source = await fs.readFile(new URL('../public/assets/js/employee-history.js', import.meta.url));
const { normalizeEmployeeHistory, filterEmployeeHistory, historyPeriod, historyDuration, historyPayment, historyDate } = await import('data:text/javascript;base64,' + source.toString('base64'));
const record = (id, extra = {}) => ({ id, camareiraId: 'me', status: 'concluida', servicoNome: 'Limpeza', quartoNumero: '101', solicitadoEm: '2026-11-29T03:30:00Z', iniciadoEm: '2026-11-29T13:00:00Z', concluidoEm: '2026-11-29T13:05:17Z', ...extra });

test('history contains only closed records owned by the logged employee, from both collections', () => {
  const records = normalizeEmployeeHistory([record('clean'), record('foreign', { camareiraId: 'another' }), record('open', { status: 'em_andamento' }), record('missing-owner', { camareiraId: null })], [record('area', { tipo: 'area' }), record('task', { tipo: 'avulsa' }), record('foreign-task', { camareiraId: 'another' })], 'me');
  assert.deepEqual(records.map(r => r.key).sort(), ['demanda:area', 'demanda:task', 'limpeza:clean']);
  assert.deepEqual(records.map(r => r.kind).sort(), ['area', 'avulsa', 'quarto']);
});
test('guest execution is counted once, while matching IDs in separate collections retain their identity', () => {
  const records = normalizeEmployeeHistory([record('same', { origem: 'hospede' }), record('same', { origem: 'hospede' })], [record('same', { tipo: 'avulsa' })], 'me');
  assert.equal(records.length, 2); assert.equal(records.find(r => r.source === 'limpeza').kind, 'pedido');
});
test('history filters request dates in Brasília and intersects type, status and normalized search', () => {
  const records = normalizeEmployeeHistory([record('one', { quartoNumero: 'Suíte Áurea' }), record('two', { solicitadoEm: '2026-11-29T02:59:00Z' }), record('three', { status: 'cancelada', canceladoEm: '2026-11-29T14:00:00Z' })], [], 'me');
  assert.equal(historyDate('2026-11-29T02:59:00Z'), '2026-11-28');
  assert.deepEqual(filterEmployeeHistory(records, { de: '2026-11-29', ate: '2026-11-29', kind: 'quarto', status: 'concluida', search: 'suite aurea' }).map(r => r.id), ['one']);
});
test('calendar periods use Brasília today and seven inclusive calendar days', () => {
  assert.deepEqual(historyPeriod('7', Date.parse('2026-12-01T01:00:00Z')), { de: '2026-11-24', ate: '2026-11-30' });
  assert.deepEqual(historyPeriod('month', Date.parse('2026-12-01T01:00:00Z')), { de: '2026-11-01', ate: '2026-11-30' });
  assert.deepEqual(historyPeriod('all'), { de: '', ate: '' });
});
test('duration uses recorded timestamps, never the device clock or a fabricated start', () => {
  assert.equal(historyDuration(record('one')), '5min 17s');
  assert.equal(historyDuration(record('two', { concluidoEm: '2026-11-29T14:02:00Z' })), '1h 02min');
  assert.equal(historyDuration(record('bad', { iniciadoEm: null })), '');
  assert.equal(historyDuration(record('reversed', { concluidoEm: '2026-11-29T12:00:00Z' })), '');
  assert.equal(historyDuration(record('legacy-cancel', { status: 'cancelada', canceladoEm: null, atualizadoEm: '2026-11-29T15:00:00Z' })), '');
});
test('payment details do not create a debt for zero-valued work or cancelled work', () => {
  assert.equal(historyPayment(record('cancel', { status: 'cancelada', valor: 10 })), null);
  assert.deepEqual(historyPayment(record('zero', { kind: 'avulsa', valor: 0 })), { amount: 0, label: 'Sem adicional', paid: false });
  assert.deepEqual(historyPayment(record('area', { kind: 'area', valor: 99 })), { amount: 0, label: 'Sem adicional', paid: false });
  assert.deepEqual(historyPayment(record('paid', { kind: 'quarto', valor: 9, pago: true })), { amount: 9, label: 'Recebido', paid: true });
  assert.deepEqual(historyPayment(record('legacy', { kind: 'quarto', valor: null })), { amount: null, label: 'Valor não informado' });
});
