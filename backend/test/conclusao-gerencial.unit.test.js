import test from 'node:test';
import assert from 'node:assert/strict';
import { pedidoDirecionadoPelaGestao, validarConclusaoGerencial } from '../src/services/conclusaoGerencial.js';

test('management completion requires an assigned canonical service and fences a changed recipient', () => {
  const record = { camareiraId: 'ana', atribuicao: 'manual', origem: 'checkout', servicoId: 'limpeza' };
  assert(pedidoDirecionadoPelaGestao(record));
  assert(pedidoDirecionadoPelaGestao({ ...record, servicoId: 'arrumacao' }));
  assert(pedidoDirecionadoPelaGestao({ camareiraId: 'ana', origem: 'manual' }));
  validarConclusaoGerencial(record, 'ana');
  for (const origem of ['manual', 'checkout', 'artax']) {
    const accepted = { ...record, origem, atribuicao: 'aceite' };
    assert(pedidoDirecionadoPelaGestao(accepted));
    validarConclusaoGerencial(accepted, 'ana');
  }
  assert.throws(() => validarConclusaoGerencial(record, 'bia'), error => error.status === 409);
  for (const patch of [{ camareiraId: null }, { servicoId: 'toalhas' },
    { origem: 'hospede' }, { pedidoQuartoId: 'guest' }, { solicitacaoHospedeId: 'guest' }]) {
    assert.equal(pedidoDirecionadoPelaGestao({ ...record, ...patch }), false);
    assert.throws(() => validarConclusaoGerencial({ ...record, ...patch }, 'ana'), error => error.status === 400);
  }
});
