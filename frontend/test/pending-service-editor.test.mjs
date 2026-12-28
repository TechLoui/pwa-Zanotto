import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const picker = await fs.readFile(new URL('../public/assets/js/service-picker.js', import.meta.url), 'utf8');
const source = await fs.readFile(new URL('../public/assets/js/pending-service-editor.js', import.meta.url), 'utf8');
const dependency = 'data:text/javascript;base64,' + Buffer.from(picker).toString('base64');
const { canEditPendingService, canEditServiceNotes, canMarkDirectedServiceDone } = await import('data:text/javascript;base64,' + Buffer.from(source.replace("'./service-picker.js'", JSON.stringify(dependency))).toString('base64'));
test('only pending, unstarted reception work can have its service corrected', () => {
  assert.equal(canEditPendingService({ status: 'pendente', origem: 'manual' }), true);
  assert.equal(canEditPendingService({ status: 'pendente', origem: 'artax', camareiraId: 'maid' }), true);
  for (const record of [null, {}, { status: 'em_andamento' }, { status: 'concluida' }, { status: 'cancelada' },
    { status: 'pendente', iniciadoEm: '2026-12-11T12:00:00Z' }, { status: 'pendente', origem: 'hospede' },
    { status: 'pendente', pedidoQuartoId: 'guest' }, { status: 'pendente', solicitacaoHospedeId: 'guest' }]) assert.equal(canEditPendingService(record), false);
});

test('instructions remain editable during execution, but closed services cannot be edited', () => {
  assert.equal(canEditServiceNotes({ status: 'pendente' }), true);
  assert.equal(canEditServiceNotes({ status: 'em_andamento', iniciadoEm: '2026-12-12T13:00:00Z' }), true);
  for (const value of [null, {}, { status: 'concluida' }, { status: 'cancelada' }]) assert.equal(canEditServiceNotes(value), false);
});

test('mark as done includes active work accepted by its responsible maid', () => {
  const record = { status: 'pendente', origem: 'manual', atribuicao: 'manual', camareiraId: 'ana', servicoId: 'arrumacao' };
  assert(canMarkDirectedServiceDone(record));
  assert(canMarkDirectedServiceDone({ ...record, status: 'em_andamento' }));
  assert(canMarkDirectedServiceDone({ ...record, origem: 'checkout' }));
  for (const origem of ['manual', 'checkout', 'artax']) assert(canMarkDirectedServiceDone({ ...record, origem, atribuicao: 'aceite', status: 'em_andamento' }));
  for (const patch of [{ status: 'concluida' }, { status: 'cancelada' }, { camareiraId: null },
    { servicoId: 'toalhas' }, { origem: 'hospede' }, { pedidoQuartoId: 'guest' }]) assert.equal(canMarkDirectedServiceDone({ ...record, ...patch }), false);
});
