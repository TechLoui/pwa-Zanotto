import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomQueue, reconciliationAction, servicoDeLimpezaCompleta, servicoAlteraGovernanca, capturarEstadoAnteriorServico, estadoQuartoPreservado } from '../src/services/artax/reconciliation.js';
import { criarOrdem, listarCheckouts } from '../src/services/artax/adapter.js';

const room = { artaxId: '501', statusArtax: 'dirty', limpezaAtivaId: 'new' };
const cleaning = { id: 'new', status: 'pendente', artaxPendente: true, origem: 'checkout' };

test('conclusão antiga não limpa um quarto com nova limpeza ativa', () => {
  assert.equal(reconciliationAction({ ...cleaning, id: 'old', status: 'concluida' }, room), 'skip');
  assert.equal(reconciliationAction({ ...cleaning, id: 'old', status: 'cancelada' }, room), 'skip');
});

test('retentativa de conclusão sem tarefa nova fecha a ordem remota', () => {
  assert.equal(reconciliationAction({ ...cleaning, status: 'concluida' }, { ...room, limpezaAtivaId: null }), 'close');
  assert.equal(reconciliationAction({ ...cleaning, status: 'cancelada' }, { ...room, limpezaAtivaId: null, statusLimpeza: 'sujo' }), 'dirty');
});

test('Limpeza and Arrumação update housekeeping, but only full cleaning requires vacancy', () => {
  for (const servicoId of [undefined, null, 'limpeza', 'arrumacao']) { assert.equal(servicoAlteraGovernanca({ servicoId }), true); assert.equal(servicoDeLimpezaCompleta({ servicoId }), servicoId !== 'arrumacao'); }
  assert.equal(reconciliationAction({ ...cleaning, servicoId: 'arrumacao', status: 'concluida' }, { ...room, limpezaAtivaId: null }), 'close');
  for (const servicoId of ['outro', 'Limpeza', '']) {
    assert.equal(servicoAlteraGovernanca({ servicoId, servicoNome: 'Limpeza' }), false);
    for (const status of ['pendente', 'em_andamento', 'concluida', 'cancelada']) {
      assert.equal(reconciliationAction({ ...cleaning, servicoId, status }, { ...room, limpezaAtivaId: status === 'pendente' || status === 'em_andamento' ? 'new' : null }), 'skip');
    }
  }
});

test('non-cleaning terminal state preserves the newest matching remote observation, then its original snapshot', () => {
  const task = { id: 'task', servicoId: 'arrumacao', statusArtaxAntesServico: 'clean', statusQuartoAntesServico: 'limpo' };
  assert.equal(estadoQuartoPreservado({ statusArtax: 'dirty' }, task), 'sujo');
  assert.equal(estadoQuartoPreservado({ statusArtax: 'clean', statusArtaxDuranteServico: { limpezaId: 'task', status: 'dirty' } }, task), 'sujo');
  assert.equal(estadoQuartoPreservado({ statusArtax: 'clean', statusArtaxDuranteServico: { limpezaId: 'other', status: 'dirty' } }, task), 'limpo');
  assert.equal(estadoQuartoPreservado({ statusLimpeza: 'em_limpeza' }, task), 'limpo');
  assert.equal(estadoQuartoPreservado({ statusLimpeza: 'em_limpeza' }, { statusQuartoAntesServico: 'sujo' }), 'sujo');
  assert.equal(estadoQuartoPreservado({ statusLimpeza: 'em_limpeza' }, { id: 'legacy' }), 'sujo');
  assert.deepEqual(capturarEstadoAnteriorServico({ statusArtax: 'clean', statusLimpeza: 'limpo' }), { statusArtaxAntesServico: 'clean', statusQuartoAntesServico: 'limpo' });
  assert.deepEqual(capturarEstadoAnteriorServico({ statusArtax: 'dirty', statusLimpeza: 'em_limpeza' }, task), { statusArtaxAntesServico: 'clean', statusQuartoAntesServico: 'limpo' });
});

test('cancelamento direto mantém dirty e nunca conclui uma limpeza interrompida', () => {
  const cancelled = { ...cleaning, status: 'cancelada', cancelamentoDireto: true };
  assert.equal(reconciliationAction(cancelled, { ...room, limpezaAtivaId: null, statusLimpeza: 'sujo' }), 'dirty');
  assert.equal(reconciliationAction(cancelled, { ...room, limpezaAtivaId: null, statusLimpeza: 'limpo' }), 'skip');
  assert.equal(reconciliationAction(cancelled, { ...room, limpezaAtivaId: 'newer', statusLimpeza: 'em_limpeza' }), 'skip');
});

test('primeiro check-out evita PATCH redundante; retentativa garante dirty', () => {
  assert.equal(reconciliationAction(cleaning, room), 'create');
  assert.equal(reconciliationAction({ ...cleaning, artaxTentativas: 1 }, room), 'open');
  assert.equal(reconciliationAction(cleaning, { ...room, statusArtax: 'clean' }), 'open');
  assert.equal(reconciliationAction({ ...cleaning, origem: 'manual' }, room), 'open');
});

test('outbox já enviada e quarto desvinculado não fazem chamadas', () => {
  assert.equal(reconciliationAction({ ...cleaning, artaxPendente: false }, room), 'none');
  assert.equal(reconciliationAction(cleaning, null), 'skip');
  assert.equal(reconciliationAction({ ...cleaning, id: 'old' }, room), 'skip');
});

test('fila por quarto preserva ordem após falha e não bloqueia outro quarto', async () => {
  const run = createRoomQueue();
  const events = [];
  let finish;
  const first = run('a', () => new Promise(resolve => { finish = () => { events.push('a1'); resolve(); }; }));
  const second = run('a', () => { events.push('a2'); throw new Error('failed'); });
  const third = run('a', () => events.push('a3'));
  await run('b', () => events.push('b'));
  assert.deepEqual(events, ['b']);
  finish();
  await first;
  await assert.rejects(second);
  await third;
  assert.deepEqual(events, ['b', 'a1', 'a2', 'a3']);
});

test('criar ordem aceita somente erro conhecido de ordem pendente como duplicata', async () => {
  const duplicate = Object.assign(new Error('There is already a pending housekeeping task'), { artaxStatus: 422 });
  assert.equal((await criarOrdem({ post: async () => { throw duplicate; } }, '501')).jaExistia, true);
  const invalid = Object.assign(new Error('Invalid unit id'), { artaxStatus: 422 });
  await assert.rejects(criarOrdem({ post: async () => { throw invalid; } }, '501'), /Invalid unit id/);
});

test('listagem paginada de check-outs remove IDs repetidos', async () => {
  const client = { get: async (_path, query) => ({ total_pages: 2, bookings: query.page === 1
    ? [{ booking_id: 7 }, { booking_id: 8 }] : [{ booking_id: 8 }, { booking_id: 9 }] }) };
  assert.deepEqual(await listarCheckouts(client, '2026-11-28'), ['7', '8', '9']);
});

test('retentativa preserva a data original da ordem mesmo em outro dia', async () => {
  let body;
  const result = await criarOrdem({ post: async (_path, value) => { body = value; } }, '501', { startDate: '2026-11-27' });
  assert.equal(body.start_date, '2026-11-27');
  assert.equal(result.start_date, '2026-11-27');
});
