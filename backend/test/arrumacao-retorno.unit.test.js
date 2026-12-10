import test from 'node:test';
import assert from 'node:assert/strict';
import { retornoArrumacao, idRetornoArrumacao, arrumacaoPendente, idAtendimentoPedido } from '../src/services/retornoArrumacao.js';
const user = { uid: 'fran', role: 'camareira' }, now = Date.parse('2026-12-10T15:00:00Z');
const base = { id: 'work', quartoId: '01', camareiraId: 'fran', servicoId: 'arrumacao', servicoNome: 'Arrumação', atribuicao: 'aceite' };
test('canceling ordinary tidying returns it to the pool; directed tidying remains a management review', () => {
  assert.equal(retornoArrumacao(base, user, null, now), 'fila');
  assert.equal(retornoArrumacao({ ...base, atribuicao: 'manual' }, user, null, now), null);
  assert.equal(retornoArrumacao({ ...base, servicoId: 'limpeza' }, user, null, now), null);
  assert.equal(retornoArrumacao(base, { uid: 'other', role: 'camareira' }, null, now), null);
  assert.equal(retornoArrumacao(base, { uid: 'fran', role: 'gestor' }, null, now), null);
});
test('guest requests return only with their matching execution/owner and a still-valid stay', () => {
  const record = { ...base, pedidoQuartoId: 'guest' }, pedido = { limpezaId: 'work', camareiraId: 'fran', status: 'em_atendimento', agendadoPara: new Date(now - 60000), expiraEm: new Date(now + 60000) };
  assert.equal(retornoArrumacao(record, user, pedido, now), 'pedido');
  for (const patch of [{ limpezaId: 'other' }, { camareiraId: 'other' }, { status: 'cancelado' }, { expiraEm: new Date(now) }, { agendadoPara: null }]) assert.equal(retornoArrumacao(record, user, { ...pedido, ...patch }, now), null);
});
test('a pending replacement preserves request details, never photos, money paid or execution timing', () => {
  const record = { ...base, observacao: 'Depois das 14h', solicitadoEm: 'original', solicitadoPor: 'recepcao', valorAplicado: 4.5,
    iniciadoEm: 'old', concluidoEm: 'old', conclusaoLiberadaEm: 'old', tempoMinimoMinAplicado: 1, execucaoRevisao: 7, fotos: [{ id: 'proof' }], valor: 4.5, pago: true, motivoCancelamento: 'fixture' };
  const result = arrumacaoPendente(record, { numero: '01', tipo: 'Gold Master' }, 'now');
  assert.equal(result.status, 'pendente'); assert.equal(result.camareiraId, null); assert.equal(result.observacao, record.observacao); assert.equal(result.solicitadoEm, 'original'); assert.equal(result.valorAplicado, 4.5);
  assert.equal(result.iniciadoEm, null); assert.equal(result.valor, null); assert.equal(result.pago, false); assert.deepEqual(result.fotos, []);
  for (const field of ['conclusaoLiberadaEm', 'tempoMinimoMinAplicado', 'execucaoRevisao', 'motivoCancelamento']) assert(!Object.hasOwn(result, field));
});
test('new guest attempts have stable distinct IDs without changing legacy first-attempt IDs', () => {
  assert.equal(idAtendimentoPedido('guest', {}), 'pedido_guest');
  const second = idAtendimentoPedido('guest', { tentativaAtendimento: 1 }); assert.equal(second, idAtendimentoPedido('guest', { tentativaAtendimento: 1 }));
  assert.notEqual(second, idAtendimentoPedido('guest', { tentativaAtendimento: 2 }));
  assert(second.length <= 128); assert.equal(idRetornoArrumacao('work'), idRetornoArrumacao('work')); assert.notEqual(idRetornoArrumacao('work'), idRetornoArrumacao('another'));
});
