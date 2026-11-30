import test from 'node:test';
import assert from 'node:assert/strict';
import { tipoLegado, validarTipoFuncionario, validarTipoFuncionarioId, tipoIdDoUsuario, comTipoFuncionario, isOperational, ABAS_GESTAO, normalizarGestao } from '../src/services/tiposFuncionario.validation.js';
test('funcionário legado é Camareira sem novo papel Firebase', () => {
  assert.equal(isOperational({ role: 'camareira' }), true); assert.equal(isOperational({ role: 'gestor' }), false);
  assert.equal(tipoIdDoUsuario({ role: 'camareira' }), 'camareira');
  const user = comTipoFuncionario({ uid: 'ana', role: 'camareira' }, tipoLegado());
  assert.equal(user.tipoFuncionarioNome, 'Camareira'); assert.deepEqual(user.permissoesOperacionais, { quartos: true, servicoQuarto: true });
  assert.equal(comTipoFuncionario({ role: 'gestor' }, null).tipoFuncionarioId, null);
});
test('tipo novo tem permissões explícitas sem coerção e sem cópia compartilhada', () => {
  assert.deepEqual(validarTipoFuncionario({ nome: ' Jardineiro ' }), { nome: 'Jardineiro', ativo: true, funcaoOperacional: 'geral', gestao: { ativa: false, abas: [] }, permissoes: { quartos: false, servicoQuarto: false } });
  for (const value of [null, [], {}, { nome: '' }, { nome: 'x', ativo: 'true' }, { nome: 'x', permissoes: { quartos: 'true' } }, { nome: 'x', permissoes: { financeiro: true } }]) assert.throws(() => validarTipoFuncionario(value));
  assert.deepEqual(validarTipoFuncionario({ ativo: false }, { parcial: true }), { ativo: false });
  const a = tipoLegado(), b = tipoLegado(); a.permissoes.quartos = false; assert.equal(b.permissoes.quartos, true);
});
test('gestão do tipo exige seleção explícita e rejeita abas fora da propriedade', () => {
  for (const gestao of [true, [], {}, { ativa: 'true', abas: ['demandas'] }, { ativa: true, abas: [] }, { ativa: true, abas: ['empresas'] }, { ativa: true, abas: ['__proto__'] }, { ativa: true, abas: ['demandas'], super_admin: true }]) {
    assert.throws(() => validarTipoFuncionario({ nome: 'Governanta', gestao }), e => e.status === 400);
  }
  assert.equal(ABAS_GESTAO.length, 13);
  const result = validarTipoFuncionario({ nome: 'Governanta', funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['relatorios', 'demandas', 'demandas'] } });
  assert.deepEqual(result.gestao, { ativa: true, abas: ['demandas', 'relatorios'] });
  assert.deepEqual(result.permissoes, { quartos: true, servicoQuarto: true });
  assert.deepEqual(validarTipoFuncionario({ gestao: { ativa: false, abas: ['demandas'] } }, { parcial: true }).gestao, { ativa: false, abas: [] });
});
test('perfil não concede gestão por flag individual e custom tipo Camareira mantém a operação', () => {
  const profile = { uid: 'ana', ativo: true, role: 'camareira', tipoFuncionarioId: 'governanta', camareiraAdmin: true, gestao: { ativa: true, abas: [...ABAS_GESTAO] } };
  const type = { id: 'governanta', nome: 'Governanta', ativo: true, funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['quartos', 'demandas'] } };
  const user = comTipoFuncionario(profile, type);
  assert.deepEqual(user.gestao, { ativa: true, abas: ['quartos', 'demandas'] });
  assert.deepEqual(user.permissoesOperacionais, { quartos: true, servicoQuarto: true });
  assert.equal(user.camareiraAdmin, true);
  for (const next of [{ ...type, gestao: undefined }, { ...type, ativo: false }, null]) {
    const denied = comTipoFuncionario(profile, next); assert.deepEqual(denied.gestao, { ativa: false, abas: [] }); assert.equal(denied.camareiraAdmin, false);
  }
  assert.equal(comTipoFuncionario(profile, { ...type, funcaoOperacional: 'geral' }).camareiraAdmin, false);
  assert.deepEqual(normalizarGestao({ ativa: true, abas: ['demandas', 'empresas'] }), { ativa: false, abas: [] });
});
test('tipo de sistema mantém identidade e disponibilidade dos legados', () => {
  for (const value of [{ nome: 'Novo' }, { ativo: false }]) assert.throws(() => validarTipoFuncionario(value, { parcial: true, sistema: true }));
  for (const id of ['', null, [], {}, '../x', 'x/y']) assert.throws(() => validarTipoFuncionarioId(id));
});
test('vínculo desconhecido ou inativo não ganha permissões do fallback', () => {
  const profile = { role: 'camareira', tipoFuncionarioId: 'jardim', tipoFuncionarioNome: 'Jardineiro' };
  for (const type of [null, tipoLegado(), { id: 'jardim', nome: 'Jardineiro', ativo: false, permissoes: { quartos: true } }]) {
    assert.deepEqual(comTipoFuncionario(profile, type).permissoesOperacionais, { quartos: false, servicoQuarto: false });
  }
});
