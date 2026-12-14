import { test } from 'node:test';
import assert from 'node:assert/strict';
import { solicitanteLimitado, validarSolicitacaoDirecionada, catalogoSolicitacoes } from '../src/services/solicitacoes.validation.js';
import { validarTipoFuncionario } from '../src/services/tiposFuncionario.validation.js';

const user = { uid: 'requester', role: 'camareira', gestao: { ativa: true, abas: ['solicitacoes'] } };
test('autorização Solicitar serviços é independente das abas de gestão ampla', () => {
  assert.equal(solicitanteLimitado(user), true);
  assert.deepEqual(validarTipoFuncionario({ gestao: user.gestao }, { parcial: true }).gestao, user.gestao);
  for (const next of [{ ...user, role: 'gestor' }, { ...user, gestao: { ativa: true, abas: ['solicitacoes', 'quartos'] } },
    { ...user, gestao: { ativa: true, abas: ['solicitacoes', 'demandas'] } }, { ...user, gestao: { ativa: false, abas: ['solicitacoes'] } }]) {
    assert.equal(solicitanteLimitado(next), false);
  }
  assert.equal(solicitanteLimitado({ ...user, gestao: { ativa: true, abas: ['solicitacoes', 'financeiro'] } }), true);
});
test('solicitante limitado pode escolher qualquer camareira, incluindo a própria', () => {
  for (const servicoId of ['limpeza', 'arrumacao', undefined]) assert.doesNotThrow(() => validarSolicitacaoDirecionada(user, { origem: 'manual', servicoId, camareiraId: 'another-maid' }));
  for (const camareiraId of [null, undefined, '', ' ', 4, []]) assert.throws(() => validarSolicitacaoDirecionada(user, { origem: 'manual', servicoId: 'limpeza', camareiraId }), { status: 400 });
  for (const servicoId of ['limpeza', 'arrumacao']) assert.doesNotThrow(() => validarSolicitacaoDirecionada(user, { origem: 'manual', servicoId, camareiraId: user.uid }));
  for (const servicoId of ['other', 'Limpeza', '', null, {}]) assert.throws(() => validarSolicitacaoDirecionada(user, { origem: 'manual', servicoId, camareiraId: 'another-maid' }), { status: 403 });
  assert.throws(() => validarSolicitacaoDirecionada(user, { origem: 'artax', camareiraId: 'another-maid' }), { status: 403 });
  assert.doesNotThrow(() => validarSolicitacaoDirecionada({ ...user, gestao: { ativa: true, abas: ['quartos'] } }, { origem: 'manual', servicoId: 'other', camareiraId: user.uid }));
});
test('catálogo simplificado só mostra serviços ativos permitidos, sem valores', () => {
  const result = catalogoSolicitacoes([
    { id: 'limpeza', nome: 'Limpeza', descricao: 'Cuidar', ativo: true, valorPadrao: 6, valoresPorSuite: { gold: 9 }, tempoMinimoMin: 5 },
    { id: 'arrumacao', nome: 'Arrumação', ativo: false }, { id: 'outro', nome: 'Outro', ativo: true },
  ]);
  assert.deepEqual(result, [{ id: 'limpeza', nome: 'Limpeza', descricao: 'Cuidar', tempoMinimoMin: 5, ativo: true }]);
});
