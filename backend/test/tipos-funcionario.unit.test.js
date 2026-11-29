import test from 'node:test';
import assert from 'node:assert/strict';
import { tipoLegado, validarTipoFuncionario, validarTipoFuncionarioId, tipoIdDoUsuario, comTipoFuncionario, isOperational } from '../src/services/tiposFuncionario.validation.js';
test('funcionário legado é Camareira sem novo papel Firebase', () => {
  assert.equal(isOperational({ role: 'camareira' }), true); assert.equal(isOperational({ role: 'gestor' }), false);
  assert.equal(tipoIdDoUsuario({ role: 'camareira' }), 'camareira');
  const user = comTipoFuncionario({ uid: 'ana', role: 'camareira' }, tipoLegado());
  assert.equal(user.tipoFuncionarioNome, 'Camareira'); assert.deepEqual(user.permissoesOperacionais, { quartos: true, servicoQuarto: true });
  assert.equal(comTipoFuncionario({ role: 'gestor' }, null).tipoFuncionarioId, null);
});
test('tipo novo tem permissões explícitas sem coerção e sem cópia compartilhada', () => {
  assert.deepEqual(validarTipoFuncionario({ nome: ' Jardineiro ' }), { nome: 'Jardineiro', ativo: true, permissoes: { quartos: false, servicoQuarto: false } });
  for (const value of [null, [], {}, { nome: '' }, { nome: 'x', ativo: 'true' }, { nome: 'x', permissoes: { quartos: 'true' } }, { nome: 'x', permissoes: { financeiro: true } }]) assert.throws(() => validarTipoFuncionario(value));
  assert.deepEqual(validarTipoFuncionario({ ativo: false }, { parcial: true }), { ativo: false });
  const a = tipoLegado(), b = tipoLegado(); a.permissoes.quartos = false; assert.equal(b.permissoes.quartos, true);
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
