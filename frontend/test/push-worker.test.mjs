import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source = await fs.readFile(new URL('../public/sw.js', import.meta.url), 'utf8');
const origin = 'https://app.fixture.test', account = 'a'.repeat(64), empresaId = 'casa';
function harness() {
  const listeners = new Map(), stores = new Map(), shown = [], opened = [], messages = [], acknowledgments = []; let focused = 0, closed = 0;
  const client = { id: 'window', url: origin + '/demandas', async focus() { focused++; }, postMessage: value => messages.push(value) };
  const self = { location: { origin }, addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(callback); },
    clients: { async matchAll() { return [client]; }, async openWindow(url) { opened.push(url); } },
    registration: { async showNotification(title, options) { shown.push({ title, ...options }); }, async getNotifications() { return [{ close() { closed++; } }]; } } };
  const caches = { async open(name) { if (!stores.has(name)) stores.set(name, new Map()); const store = stores.get(name); return {
    match: async key => store.get(key)?.clone(), put: async (key, value) => store.set(key, value.clone()), delete: async key => store.delete(key),
  }; } };
  vm.runInNewContext(source, { self, caches, URL, Response, Set, Map, setTimeout, clearTimeout });
  async function dispatch(type, extra) { const promises = []; for (const callback of listeners.get(type) || []) callback({ waitUntil: value => promises.push(value), ...extra }); await Promise.all(promises); }
  const message = data => dispatch('message', { data, source: client, ports: [{ postMessage: value => acknowledgments.push(value) }] });
  const payload = extra => ({ account, empresaId, title: 'Serviço liberado', body: 'Limpeza · 01', path: '/demandas', ...extra });
  const push = data => dispatch('push', { data: { json: () => data } });
  return { self, message, push, payload, shown, opened, messages, acknowledgments, stores, dispatch, client, get focused() { return focused; }, get closed() { return closed; } };
}
test('push requires a persisted device/account binding and uses a visible native notification', async () => {
  const h = harness(); await h.push(h.payload()); assert.equal(h.shown.length, 0);
  await h.message({ type: 'ZANOTTO_PUSH_BINDING', account, empresaId, enabled: true }); await h.push(h.payload());
  assert.equal(h.shown.length, 1); assert.equal(h.shown[0].body, 'Limpeza · 01'); assert.equal(h.acknowledgments.at(-1).ok, true);
});
test('foreign accounts/properties and external navigation are discarded', async () => {
  const h = harness(); await h.message({ type: 'ZANOTTO_PUSH_BINDING', account, empresaId, enabled: true });
  await h.push(h.payload({ account: 'b'.repeat(64) })); await h.push(h.payload({ empresaId: 'other' })); await h.push(h.payload({ path: 'https://evil.test/' }));
  assert.equal(h.shown.length, 0);
});
test('logout clears the binding and visible notices; delayed notifications cannot reveal the former account', async () => {
  const h = harness(); await h.message({ type: 'ZANOTTO_PUSH_BINDING', account, empresaId, enabled: true });
  await h.message({ type: 'ZANOTTO_PUSH_BINDING', enabled: false }); await h.push(h.payload());
  assert.equal(h.closed, 1); assert.equal(h.shown.length, 0);
});
test('tapping a notice focuses the current app without forcing its active workflow to navigate', async () => {
  const h = harness(); await h.message({ type: 'ZANOTTO_PUSH_BINDING', account, empresaId, enabled: true });
  await h.dispatch('notificationclick', { notification: { data: h.payload(), close() {} } });
  assert.equal(h.focused, 1); assert.equal(h.opened.length, 0); assert.equal(h.messages.at(-1).type, 'ZANOTTO_PUSH_OPEN');
});
