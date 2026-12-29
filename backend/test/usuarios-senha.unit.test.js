import test from 'node:test';
import assert from 'node:assert/strict';
import { exigirTrocaSenha, validarNovaSenha } from '../src/services/usuarios.senha.js';

test('password validation preserves exact input and rejects invalid confirmations', () => {
  assert.equal(validarNovaSenha(' minha senha ', ' minha senha '), ' minha senha ');
  for (const senha of [null, {}, 123456, '', '12345', '      ', 'x'.repeat(129)]) assert.throws(() => validarNovaSenha(senha, senha), e => e.status === 400);
  assert.throws(() => validarNovaSenha('abcdef', 'abcdefg'), e => e.status === 400);
});

test('only live administrators manage their own created users, with legacy employee compatibility', () => {
  const actor = { uid: 'manager', role: 'gestor', empresaId: 'one', ativo: true };
  const target = { uid: 'worker', role: 'camareira', empresaId: 'one' };
  exigirTrocaSenha(actor, target, 'one');
  exigirTrocaSenha(actor, { ...target, role: 'gestor', criadoPor: 'manager' }, 'one');
  for (const patch of [{ role: 'camareira' }, { ativo: false }, { empresaId: 'two' }]) assert.throws(() => exigirTrocaSenha({ ...actor, ...patch }, target, 'one'), e => e.status === 403);
  for (const patch of [{ uid: 'manager' }, { role: 'super_admin' }, { empresaId: 'two' }, { criadoPor: 'other' }, { role: 'gestor' }]) assert.throws(() => exigirTrocaSenha(actor, { ...target, ...patch }, 'one'), e => e.status === 403);
  exigirTrocaSenha({ uid: 'super', role: 'super_admin', ativo: true }, { ...target, criadoPor: 'other' }, 'one');
});
