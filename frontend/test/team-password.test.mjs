import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source = await fs.readFile(new URL('../public/assets/js/team-password.js', import.meta.url), 'utf8');
const { canChangeTeamPassword } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
test('credential action is visible only for manageable accounts and never delegated employees', () => {
  const actor = { uid: 'admin', role: 'gestor' }, person = { uid: 'worker', role: 'camareira' };
  assert(canChangeTeamPassword(actor, person));
  assert(canChangeTeamPassword(actor, { ...person, role: 'gestor', criadoPor: 'admin' }));
  for (const target of [null, { ...person, uid: 'admin' }, { ...person, role: 'super_admin' }, { ...person, criadoPor: 'other' }, { ...person, role: 'gestor' }]) assert.equal(canChangeTeamPassword(actor, target), false);
  assert.equal(canChangeTeamPassword({ ...actor, role: 'camareira', gestao: { ativa: true, abas: ['equipe'] } }, person), false);
  assert(canChangeTeamPassword({ uid: 'super', role: 'super_admin' }, { ...person, criadoPor: 'other' }));
});
