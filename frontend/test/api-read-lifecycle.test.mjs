// Isolated API lifecycle tests. No Firebase SDK, browser or external transport.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source = await fs.readFile(new URL('../public/assets/js/api.js', import.meta.url), 'utf8');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const abortedRead = error => error.name === 'AbortError' && error.code === 'SESSION_READ_ABORTED' && !error.sessionCleared;

async function harness({ signals = AbortSignal } = {}) {
  const window = new EventTarget(), calls = [], tokenCalls = [], events = [];
  let token = async () => 'saved-token', responder = async () => Response.json({ ok: true }), logouts = 0;
  window.APP_CONFIG = { apiUrl: 'https://fixture.invalid/api', authModuleUrl: 'fixture:auth' };
  for (const name of ['zanotto:work-mutation', 'zanotto:work-conflict']) window.addEventListener(name, () => events.push(name));
  const context = vm.createContext({ window, Blob, AbortSignal: signals, AbortController, URLSearchParams, CustomEvent,
    performance: { now: () => 10 }, fetch: (url, options) => { calls.push({ url, ...options }); return responder(calls.at(-1), calls.length); } });
  const auth = new vm.SyntheticModule(['getToken', 'logout'], function () {
    this.setExport('getToken', force => { tokenCalls.push(force === true); return token(force); });
    this.setExport('logout', async () => { logouts++; });
  }, { context });
  await auth.link(() => {}); await auth.evaluate();
  const module = new vm.SourceTextModule(source, { context, importModuleDynamically: async name => { assert.equal(name, 'fixture:auth'); return auth; } });
  await module.link(() => {}); await module.evaluate();
  return { ...module.namespace, calls, tokenCalls, events, suspend: () => window.dispatchEvent(new Event('zanotto:suspend')),
    setToken: fn => { token = fn; }, respond: fn => { responder = fn; }, logouts: () => logouts };
}

test('suspending a held GET settles immediately and a resumed read does not wait for the abandoned fetch', async () => {
  const h = await harness(), abandoned = deferred();
  h.respond((_call, count) => count === 1 ? abandoned.promise : Response.json({ current: true }));
  const pending = h.api.get('/auth/me'), rejected = assert.rejects(pending, abortedRead); await flush();
  assert.equal(h.calls.length, 1); h.suspend(); await rejected;
  assert.equal(h.calls[0].signal.aborted, true); assert.deepEqual(await h.api.get('/auth/me'), { current: true });
  abandoned.resolve(Response.json({ error: 'revoked' }, { status: 401 })); await flush();
  assert.equal(h.calls.length, 2); assert.equal(h.tokenCalls.filter(Boolean).length, 0); assert.equal(h.logouts(), 0); assert.deepEqual(h.events, []);
});

test('cancelling a read waiting for a token leaves the SDK promise intact and never sends its late request', async () => {
  const h = await harness(), oldToken = deferred(); h.setTenantContext('property-a'); h.setManagementContext(true);
  h.setToken(() => oldToken.promise);
  const pending = h.api.get('/demandas'), rejected = assert.rejects(pending, abortedRead); h.suspend(); await rejected;
  assert.equal(h.calls.length, 0);
  h.setToken(async () => 'fresh-token'); h.setTenantContext('property-b'); h.setManagementContext(false);
  await h.api.get('/demandas'); oldToken.resolve('saved-token'); await flush();
  assert.equal(h.calls.length, 1); assert.equal(h.calls[0].headers['X-Empresa-Id'], 'property-b');
  assert.equal(h.calls[0].headers.Authorization, 'Bearer fresh-token'); assert(!h.calls[0].url.includes('gestao=')); assert.equal(h.logouts(), 0);
});

test('a suspended response body cannot update the timer anchor or publish a late conflict', async () => {
  const h = await harness(), body = deferred();
  h.respond((_call, count) => count === 1 ? { ok: false, status: 409, json: () => body.promise, headers: new Headers() }
    : Response.json({ servidorAgora: '2026-12-01T18:00:00Z' }));
  const pending = h.api.get('/quartos'), rejected = assert.rejects(pending, abortedRead); await flush(); h.suspend(); await rejected;
  await h.api.get('/limpezas/ativas');
  body.resolve({ servidorAgora: '2026-11-01T18:00:00Z', details: { codigo: 'EXECUCAO_JA_EM_ANDAMENTO' } }); await flush();
  assert.equal(h.getServerTimeAnchor().serverEpochMs, Date.parse('2026-12-01T18:00:00Z')); assert.deepEqual(h.events, []); assert.equal(h.logouts(), 0);
});

test('cancelling a pending 401 refresh cannot create a late retry or clear the resumed session', async () => {
  const h = await harness(), refresh = deferred(), refreshing = deferred();
  h.setToken(force => { if (force) { refreshing.resolve(); return refresh.promise; } return Promise.resolve('saved-token'); });
  h.respond((_call, count) => count === 1 ? Response.json({ error: 'expired' }, { status: 401 }) : Response.json({ current: true }));
  const pending = h.api.get('/auth/me'), rejected = assert.rejects(pending, abortedRead); await refreshing.promise; h.suspend(); await rejected;
  await h.api.get('/auth/me'); refresh.reject(Object.assign(new Error('late revoked token'), { status: 401 })); await flush();
  assert.equal(h.calls.length, 2); assert.equal(h.logouts(), 0); assert.deepEqual(h.events, []);
});

test('a current request still performs the single 401 retry and rejects an actually revoked session', async () => {
  const h = await harness(); h.setTenantContext('property-a'); h.setManagementContext(true);
  h.respond(() => Response.json({ error: 'revoked' }, { status: 401 }));
  await assert.rejects(h.api.get('/quartos'), error => error.status === 401 && error.sessionCleared === true);
  assert.equal(h.logouts(), 1); assert.equal(h.calls.length, 2); assert.equal(h.tokenCalls.filter(Boolean).length, 1);
  assert(h.calls.every(call => call.headers['X-Empresa-Id'] === 'property-a' && call.url.endsWith('/quartos?gestao=1')));
});

test('writes and uploads continue exactly once while suspension cancels only the parallel read', async () => {
  const h = await harness(), writes = [], writeResults = [];
  h.respond(call => { const response = deferred(); if (call.method !== 'GET') writes.push(response); return response.promise; });
  const operations = [h.api.post('/limpezas/job/iniciar', {}), h.api.patch('/servicos/arrumacao', { nome: 'Arrumação' }),
    h.api.put('/settings', { value: true }), h.api.del('/photos/old'), h.api.post('/limpezas/job/fotos', new Blob(['fixture'], { type: 'image/jpeg' }))];
  const read = h.api.get('/quartos'), rejected = assert.rejects(read, abortedRead); await flush(); h.suspend(); await rejected;
  for (const call of h.calls.filter(call => call.method !== 'GET')) assert.equal(call.signal.aborted, false);
  writes.forEach((response, index) => { writeResults.push({ saved: index }); response.resolve(Response.json({ saved: index })); });
  assert.deepEqual(await Promise.all(operations), writeResults); assert.equal(h.calls.length, 6); assert.equal(h.logouts(), 0);
  assert.deepEqual(h.events, ['zanotto:work-mutation']); assert.equal(h.calls.find(call => call.body instanceof Blob).headers['Content-Type'], 'image/jpeg');
});

test('read timeouts remain bounded even when the fetch ignores its signal', async () => {
  const timeouts = [], signals = { any: AbortSignal.any.bind(AbortSignal), timeout(milliseconds) { const controller = new AbortController(); timeouts.push({ milliseconds, controller }); return controller.signal; } };
  const h = await harness({ signals }); h.respond(() => new Promise(() => {}));
  const pending = h.api.get('/quartos'); await flush(); const timeout = new DOMException('Read timeout', 'TimeoutError');
  const rejected = assert.rejects(pending, error => error === timeout); timeouts[0].controller.abort(timeout); await rejected;
  assert.equal(timeouts[0].milliseconds, 25000); assert.equal(h.calls[0].signal.aborted, true); assert.equal(h.logouts(), 0);
});

test('older signal implementations still cancel safe reads, and completed reads leave no lifecycle entry', async () => {
  const h = await harness({ signals: { timeout: AbortSignal.timeout.bind(AbortSignal) } }), held = deferred();
  await h.api.get('/quartos'); const completed = h.calls[0].signal;
  h.respond(() => held.promise); const pending = h.api.get('/auth/me'), rejected = assert.rejects(pending, abortedRead); await flush();
  h.suspend(); await rejected; assert.equal(completed.aborted, false); assert.equal(h.calls[1].signal.aborted, true); assert.equal(h.logouts(), 0);
  held.resolve(Response.json({ stale: true })); await flush();
});

test('a delayed start rejected after returning to the board rechecks the authoritative work pointer', async () => {
  const h = await harness();
  h.respond(() => Response.json({ error: 'Abra os detalhes novamente.', details: { codigo: 'TRABALHO_NAO_SELECIONADO' } }, { status: 409 }));
  await assert.rejects(h.api.post('/limpezas/old/iniciar', {}), error => error.status === 409);
  assert.deepEqual(h.events, ['zanotto:work-conflict']);
  assert.equal(h.logouts(), 0);
  assert.equal(h.calls.length, 1);
});
