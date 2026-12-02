import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source = await fs.readFile(new URL('../public/assets/js/active-work.js', import.meta.url), 'utf8');
const flush = async () => { for (let i = 0; i < 3; i++) await new Promise(resolve => setImmediate(resolve)); };
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

async function harness(status = 'pendente', kind = 'limpeza') {
  const sourceElement = { dataset: {}, querySelector: () => ({ disabled: false }), closest: () => null };
  const main = { querySelector: () => sourceElement, querySelectorAll: () => [] };
  const surface = { hidden: true, dataset: {}, setAttribute() {}, querySelector: () => null, replaceChildren() {}, appendChild() {}, focus() {} };
  const classes = new Set(), doc = new EventTarget(), win = new EventTarget(), post = deferred(), read = deferred(), writes = [], reads = [], screenOptions = {};
  let failedVerification = 0, refreshes = 0;
  doc.hidden = false; doc.getElementById = () => main; doc.querySelector = selector => selector === '.app-workspace' ? { insertBefore() {} } : null; doc.createElement = () => surface;
  doc.body = { classList: { add: name => classes.add(name), remove: name => classes.delete(name) } };
  win.APP_CONFIG = { workScreenModuleUrl: 'fixture:screen' };
  win.addEventListener('zanotto:work-verification-failed', () => failedVerification++);
  win.addEventListener('zanotto:work-refresh', () => refreshes++);
  const context = vm.createContext({ document: doc, window: win, CustomEvent, location: { pathname: '/demandas' }, CSS: { escape: value => value },
    requestAnimationFrame: callback => { queueMicrotask(callback); return 1; }, MutationObserver: class { observe() {} } });
  const module = new vm.SourceTextModule(source, { context, async importModuleDynamically() {
    const screen = new vm.SyntheticModule(['createWorkScreen'], function () { this.setExport('createWorkScreen', options => {
      Object.assign(screenOptions, options); return { show() {}, hide() {}, update() {}, suspend() {} };
    }); }, { context }); await screen.link(() => {}); await screen.evaluate(); return screen;
  } }); await module.link(() => {}); await module.evaluate();
  const api = { get: path => { reads.push(path); return read.promise; }, post: (path, body) => { writes.push({ path, body }); return post.promise; } };
  const coordinator = module.namespace.createActiveWorkCoordinator({ api, usuarioId: 'maid', empresaId: 'property', getServerTimeAnchor: () => null });
  const record = { id: 'work', camareiraId: 'maid', status, iniciadoEm: status === 'em_andamento' ? '2026-12-02T12:00:00Z' : null };
  const emit = (type, detail) => win.dispatchEvent(new CustomEvent(type, { detail }));
  const update = () => emit('zanotto:work-updated', { kind, records: [record] });
  update(); await coordinator.verify({ execucao: status === 'em_andamento' ? { tipo: kind, id: record.id } : null, trabalho: { tipo: kind, id: record.id } });
  return { coordinator, record, classes, writes, reads, post, read, emit, update, refreshes: () => refreshes, failedVerification: () => failedVerification,
    back: () => screenOptions.onAction('return', { kind, id: record.id }) };
}

for (const kind of ['limpeza', 'demanda']) test(`pending ${kind} returns only after the server pointer is confirmed, retaining assignment and service`, async () => {
  const h = await harness('pendente', kind), before = structuredClone(h.record), result = h.back();
  h.back(); assert.equal(h.writes.length, 1, 'duplicate back clicks are blocked');
  assert.equal(h.writes[0].path, '/auth/voltar-inicio'); assert.equal(h.writes[0].body.tipo, kind); assert.equal(h.writes[0].body.id, 'work');
  assert.equal(h.coordinator.selected.id, 'work'); h.post.resolve({ ok: true }); await flush();
  assert.equal(h.coordinator.selected.id, 'work', 'the POST result alone never releases the local workflow');
  assert.deepEqual(h.reads, ['/auth/execucao-ativa']);
  h.read.resolve({ execucao: null, trabalho: null }); await result;
  assert.equal(h.coordinator.selected, null); assert.equal(h.classes.has('has-active-work'), false);
  assert.deepEqual(h.record, before); assert.equal(h.refreshes(), 1);
});

test('a running or previously started record cannot use a forged back action', async () => {
  for (const status of ['em_andamento', 'pendente']) {
    const h = await harness(status); h.record.iniciadoEm = '2026-12-02T12:00:00Z'; await h.back();
    assert.equal(h.writes.length, 0); assert.equal(h.coordinator.selected.id, 'work');
  }
});

test('a failed back request keeps the current workflow and permits no implicit cancellation', async () => {
  const h = await harness(), result = h.back(); h.post.reject(Object.assign(new Error('Connection unavailable'), { status: 503 }));
  await assert.rejects(result, /Connection unavailable/); assert.equal(h.coordinator.selected.id, 'work'); assert.equal(h.reads.length, 0);
  assert.equal(h.writes.length, 1); assert.equal(h.record.status, 'pendente');
});

test('a concurrent start conflict restores the authoritative execution and asks for fresh source data', async () => {
  const h = await harness(), result = h.back(); h.post.reject(Object.assign(new Error('Service already started'), { status: 409 })); await flush();
  h.read.resolve({ execucao: { tipo: 'limpeza', id: 'work' }, trabalho: { tipo: 'limpeza', id: 'work' } });
  await assert.rejects(result, /Service already started/); assert.equal(h.coordinator.selected.id, 'work');
  assert.equal(h.classes.has('has-active-work'), true); assert.equal(h.refreshes(), 1); assert.equal(h.writes.length, 1);
});

test('an unconfirmed pointer after a successful back request never releases the screen', async () => {
  const h = await harness(), result = h.back(); h.post.resolve({ ok: true }); await flush(); h.read.reject(new Error('State unavailable'));
  await assert.rejects(result, /State unavailable/); assert.equal(h.coordinator.selected.id, 'work'); assert.equal(h.failedVerification(), 1);
});

test('a back response arriving after suspension leaves release to the next validated resume', async () => {
  const h = await harness(), result = h.back(); h.emit('zanotto:suspend'); h.post.resolve({ ok: true }); await result;
  assert.equal(h.reads.length, 0); assert.equal(h.coordinator.selected.id, 'work');
  await h.coordinator.verify({ execucao: null, trabalho: null }); assert.equal(h.coordinator.selected, null);
});
