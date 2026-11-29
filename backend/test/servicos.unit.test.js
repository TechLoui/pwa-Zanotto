import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarServico, validarServicoId, validarValor, servicoSintetico, snapshotServico, normalizarServicoLimpeza } from '../src/services/servicos.validation.js';

const invalido = fn => assert.throws(fn, error => error.status === 400);

test('serviços validam nomes, campos monetários e boolean sem coerções perigosas', () => {
  assert.deepEqual(validarServico({ nome: '  Serviço extra  ', valorPadrao: '15.278' }), {
    nome: 'Serviço extra', descricao: '', valorPadrao: 15.28, valoresPorTipo: {}, tempoMinimoMin: 0, ativo: true, liberadoHospede: false,
  });
  for (const valor of [true, false, {}, [], '', Infinity, -1, 10_000_001]) invalido(() => validarValor(valor));
  for (const dados of [{}, { nome: '' }, { nome: 'a', ativo: 'false' }, { nome: 'a', valoresPorTipo: [] }, { nome: 'a', descricao: 'x'.repeat(501) }]) {
    invalido(() => validarServico(dados));
  }
});

test('edição parcial só inclui campos fornecidos e substitui categorias', () => {
  assert.deepEqual(validarServico({ liberadoHospede: true }, { parcial: true }), { liberadoHospede: true });
  invalido(() => validarServico({ liberadoHospede: 'true' }, { parcial: true }));
  assert.deepEqual(validarServico({ ativo: false }, { parcial: true }), { ativo: false });
  assert.deepEqual(validarServico({ valoresPorTipo: {} }, { parcial: true }), { valoresPorTipo: {} });
  invalido(() => validarServico({ id: 'ignorado' }, { parcial: true }));
  invalido(() => validarServico({ nome: 'a', valoresPorTipo: JSON.parse('{"__proto__": 10}') }));
});

test('IDs de serviço não aceitam travessia, caminhos ou outros tipos', () => {
  assert.equal(validarServicoId('arrumacao'), 'arrumacao');
  for (const id of ['../limpeza', 'a/b/c', '..', '', null, [], 'x'.repeat(129)]) invalido(() => validarServicoId(id));
});

test('defaults são projeções independentes: Limpeza herda legado, Arrumação inicia zerada', () => {
  const financeiro = { valorPadrao: 25, valoresPorTipo: { Suite: 40 } };
  assert.equal(servicoSintetico('limpeza', financeiro).valorPadrao, 25);
  assert.equal(servicoSintetico('limpeza', financeiro).valoresPorTipo.Suite, 40);
  assert.equal(servicoSintetico('arrumacao', financeiro).valorPadrao, 0);
  assert.deepEqual(servicoSintetico('arrumacao', financeiro).valoresPorTipo, {});
});

test('snapshot escolhe categoria inclusive valor zero e não muda com edições futuras', () => {
  const servico = { id: 'arrumacao', nome: 'Arrumação', valorPadrao: 15, valoresPorTipo: { Suite: 0 } };
  const snapshot = snapshotServico(servico, { tipo: 'Suite' });
  servico.nome = 'Outro nome'; servico.valoresPorTipo.Suite = 99;
  assert.deepEqual(snapshot, { servicoId: 'arrumacao', servicoNome: 'Arrumação', valorAplicado: 0 });
  assert.equal(snapshotServico(servico, { tipo: 'constructor' }).valorAplicado, 15);
});

test('histórico legado recebe identificação padrão sem regravar valor da execução', () => {
  assert.deepEqual(normalizarServicoLimpeza({ id: 'antiga', valor: 40 }), {
    id: 'antiga', valor: 40, servicoId: 'limpeza', servicoNome: 'Limpeza', valorAplicado: 40,
  });
  const snapshot = { servicoId: 'extra', servicoNome: 'Nome histórico', valorAplicado: 0, valor: 0 };
  assert.deepEqual(normalizarServicoLimpeza(snapshot), snapshot);
});
