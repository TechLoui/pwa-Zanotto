// Run: node --experimental-vm-modules --test frontend/test/api-context.test.mjs
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const source = await fs.readFile(new URL('../public/assets/js/api.js', import.meta.url), 'utf8');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

async function harness() {
  const storage = new Map(), calls = [];
  let token = async () => 'fixture-token', responder = async () => Response.json({ ok: true }), logouts = 0;
  const context = vm.createContext({ window: { APP_CONFIG: { apiUrl: 'https://fixture.invalid/api' } }, Blob, AbortSignal,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) },
    fetch: async (url, options) => { calls.push({ url, ...options, headers: { ...options.headers } }); return responder(calls.length); },
  });
  const auth = new vm.SyntheticModule(['getToken', 'logout'], function () {
    this.setExport('getToken', force => token(force)); this.setExport('logout', async () => { logouts++; });
  }, { context });
  const module = new vm.SourceTextModule(source, { context, identifier: 'isolated-api.js' });
  await module.link(specifier => { assert.equal(specifier, './auth.js'); return auth; }); await module.evaluate();
  return { ...module.namespace, storage, calls, setToken: fn => { token = fn; }, respond: fn => { responder = fn; }, logouts: () => logouts };
}
await test('contexto inicial nulo ignora preferência antiga do localStorage', async () => {
  const h = await harness(); h.storage.set('empresaAtiva', 'empresa-antiga'); await h.api.get('/auth/me');
  assert.equal(h.calls[0].headers['X-Empresa-Id'], undefined);
});
await test('troca de localStorage em outra aba não altera header da página A', async () => {
  const h = await harness(); h.setTenantContext('empresa-a'); h.storage.set('empresaAtiva', 'empresa-b');
  await h.api.put('/marca', { fixture: true }); assert.equal(h.calls[0].headers['X-Empresa-Id'], 'empresa-a');
});
await test('getToken pendente preserva contexto capturado A mesmo se módulo mudar para B', async () => {
  const h = await harness(), token = deferred(); h.setTenantContext('empresa-a'); h.setToken(() => token.promise);
  const pending = h.api.get('/config'); h.setTenantContext('empresa-b'); token.resolve('fixture-token'); await pending;
  assert.equal(h.calls[0].headers['X-Empresa-Id'], 'empresa-a');
  await h.api.get('/config'); assert.equal(h.calls[1].headers['X-Empresa-Id'], 'empresa-b');
});
await test('contexto null não envia tenant para gestor/camareira apesar do localStorage', async () => {
  const h = await harness(); h.storage.set('empresaAtiva', 'empresa-b'); h.setTenantContext('empresa-a'); h.setTenantContext(null);
  await h.api.get('/quartos'); assert.equal(h.calls[0].headers['X-Empresa-Id'], undefined);
});
await test('identificadores inválidos são recusados sem substituir o contexto válido', async () => {
  const h = await harness(); h.setTenantContext('empresa-a');
  for (const id of [undefined, '', ' ', '../empresa', 'a/b', 'x'.repeat(129), 0, true, {}, []]) assert.throws(() => h.setTenantContext(id), error => error.name === 'TypeError');
  await h.api.get('/config'); assert.equal(h.calls[0].headers['X-Empresa-Id'], 'empresa-a');
});
await test('retry401 conserva contexto A mesmo com preferência local alterada', async () => {
  const h = await harness(); h.setTenantContext('empresa-a');
  h.respond(async index => { if (index === 1) { h.storage.set('empresaAtiva', 'empresa-b'); return Response.json({ error: 'fixture unauthorized' }, { status: 401 }); } return Response.json({ ok: true }); });
  await h.api.get('/config'); assert.deepEqual(h.calls.map(call => call.headers['X-Empresa-Id']), ['empresa-a', 'empresa-a']);
  assert.equal(h.logouts(), 0);
});
await test('retry401 conserva contexto original A durante refresh mesmo se módulo mudar para B', async () => {
  const h = await harness(), refresh = deferred(), started = deferred(); h.setTenantContext('empresa-a');
  h.setToken(force => { if (force) { started.resolve(); return refresh.promise; } return Promise.resolve('fixture-token'); });
  h.respond(async index => index === 1 ? Response.json({ error: 'fixture unauthorized' }, { status: 401 }) : Response.json({ ok: true }));
  const pending = h.api.put('/marca', { fixture: true }); await started.promise;
  h.setTenantContext('empresa-b'); refresh.resolve('fixture-refreshed-token'); await pending;
  const tenantsObserved = h.calls.map(call => call.headers['X-Empresa-Id']);
  assert.deepEqual(tenantsObserved, ['empresa-a', 'empresa-a']);
});

