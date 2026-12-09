// Run: node --experimental-vm-modules --test frontend/test/api-context.test.mjs
import test from 'node:test';
import vm from 'node:vm';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
const source = await fs.readFile(new URL('../public/assets/js/api.js', import.meta.url), 'utf8');
const signalSource = await fs.readFile(new URL('../public/assets/js/request-signal.js', import.meta.url), 'utf8');
const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

async function harness() {
  const storage = new Map(), calls = [];
  let token = async () => 'fixture-token', responder = async () => Response.json({ ok: true }), logouts = 0;
  const authUrl = 'https://fixture.invalid/assets/js/auth.js?v=current';
  const context = vm.createContext({ window: { APP_CONFIG: { apiUrl: 'https://fixture.invalid/api', authModuleUrl: authUrl, requestSignalModuleUrl: 'fixture:request-signal' } }, Blob, AbortSignal, AbortController, URLSearchParams, setTimeout, clearTimeout, performance: { now: () => 1234 },
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)), removeItem: key => storage.delete(key) },
    fetch: async (url, options) => { calls.push({ url, ...options, headers: { ...options.headers } }); return responder(calls.length); },
  });
  const auth = new vm.SyntheticModule(['getToken', 'logout'], function () {
    this.setExport('getToken', force => token(force)); this.setExport('logout', async () => { logouts++; });
  }, { context });
  await auth.link(() => { throw new Error('Unexpected auth dependency'); }); await auth.evaluate();
  const signalModule = new vm.SourceTextModule(signalSource, { context });
  await signalModule.link(() => { throw new Error('Unexpected signal dependency'); }); await signalModule.evaluate();
  const module = new vm.SourceTextModule(source, { context, identifier: 'isolated-api.js', importModuleDynamically: async specifier => {
    if (specifier === 'fixture:request-signal') return signalModule;
    assert.equal(specifier, authUrl); return auth;
  } });
  await module.link(() => { throw new Error('Unexpected static dependency'); }); await module.evaluate();
  return { ...module.namespace, storage, calls, setToken: fn => { token = fn; }, respond: fn => { responder = fn; }, logouts: () => logouts };
}
await test('contexto inicial nulo ignora preferência antiga do localStorage', async () => {
  const h = await harness(); h.storage.set('empresaAtiva', 'empresa-antiga'); await h.api.get('/auth/me');
  assert.equal(h.calls[0].headers['X-Empresa-Id'], undefined);
});
await test('contexto de gestão é capturado antes do token e não altera o histórico pessoal seguinte', async () => {
  const h = await harness(), token = deferred(); h.setToken(() => token.promise); h.setManagementContext(true);
  const pending = h.api.get('/limpezas?de=2026-11-01'); h.setManagementContext(false); token.resolve('fixture-token'); await pending;
  assert.equal(h.calls[0].url, 'https://fixture.invalid/api/limpezas?de=2026-11-01&gestao=1');
  await h.api.get('/limpezas'); assert.equal(h.calls[1].url, 'https://fixture.invalid/api/limpezas');
});
await test('gestão marca apenas leituras compartilhadas; não altera auth, fila nem mutações', async () => {
  const h = await harness(); h.setManagementContext(true);
  await h.api.get('/quartos'); await h.api.get('/demandas?gestao=0'); await h.api.get('/financeiro/resumo');
  for (const call of h.calls) assert.equal(new URL(call.url).searchParams.get('gestao'), '1');
  await h.api.get('/auth/me'); await h.api.get('/servico-quarto/fila'); await h.api.post('/limpezas/assumir', {quartoId:'fixture'});
  for (const call of h.calls.slice(3)) assert.equal(new URL(call.url).searchParams.has('gestao'), false);
});
await test('retry401 conserva o contexto de gestão original ao trocar de aba', async () => {
  const h = await harness(); h.setManagementContext(true);
  h.respond(async index => { if (index === 1) { h.setManagementContext(false); return Response.json({error:'expired'}, {status:401}); } return Response.json({ok:true}); });
  await h.api.get('/demandas'); assert.equal(h.calls.length,2);
  for (const call of h.calls) assert.equal(new URL(call.url).searchParams.get('gestao'), '1');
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

await test('falha de rede ao renovar token preserva sessão e não envia retry sem credencial', async () => {
  const h = await harness(), unavailable = Object.assign(new Error('Offline'), { code: 'auth/network-request-failed' });
  h.setTenantContext('empresa-a');
  h.setToken(async force => { if (force) throw unavailable; return 'old-token'; });
  h.respond(async () => Response.json({ error: 'expired' }, { status: 401 }));
  await assert.rejects(h.api.get('/limpezas/ativas'), error => error === unavailable);
  assert.equal(h.logouts(), 0); assert.equal(h.calls.length, 1);
});

await test('token renovado recusado encerra sessão uma vez e rejeita em vez de retornar dados vazios', async () => {
  const h = await harness(); h.setTenantContext('empresa-a');
  h.respond(async () => Response.json({ error: 'revoked' }, { status: 401 }));
  await assert.rejects(h.api.get('/auth/me'), error => error.status === 401 && error.sessionCleared === true);
  assert.equal(h.logouts(), 1);
  assert.deepEqual(h.calls.map(call => call.headers['X-Empresa-Id']), ['empresa-a', 'empresa-a']);
});

await test('relógio usa amostra precisa do servidor e devolve cópia isolada da âncora', async () => {
  const h = await harness(), stamp = '2026-11-29T12:00:00.789Z';
  h.respond(async () => Response.json([{ id: 'execution', servidorAgora: stamp }], { headers: { Date: 'Sun, 29 Nov 2026 12:00:00 GMT' } }));
  await h.api.get('/limpezas/ativas');
  const first = h.getServerTimeAnchor(); assert.equal(first.serverEpochMs, Date.parse(stamp)); assert.equal(first.performanceMs, 1234);
  first.serverEpochMs = 0;
  assert.equal(h.getServerTimeAnchor().serverEpochMs, Date.parse(stamp));
});

