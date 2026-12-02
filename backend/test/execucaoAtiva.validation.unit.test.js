import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarTrabalhoSelecionado } from '../src/services/execucaoAtiva.validation.js';

test('return-to-home accepts only an explicit supported work identity', () => {
  for (const value of [undefined, null, [], {}, { tipo: 'toString', id: 'a' }, { tipo: 'limpeza', id: '../other' },
    { tipo: 'demanda', id: '' }, { tipo: 'limpeza', id: 'a/b' }, { tipo: 'limpeza', id: 'a'.repeat(129) }]) {
    assert.throws(() => normalizarTrabalhoSelecionado(value), error => error.status === 400);
  }
  assert.deepEqual(normalizarTrabalhoSelecionado({ tipo: 'limpeza', id: 'pedido_job-123', status: 'em_andamento' }), { tipo: 'limpeza', id: 'pedido_job-123' });
  assert.deepEqual(normalizarTrabalhoSelecionado({ tipo: 'demanda', id: 'area_123' }), { tipo: 'demanda', id: 'area_123' });
});
