import test from 'node:test';
import assert from 'node:assert/strict';
import { ArtaxClient, retryAfterMs } from '../src/services/artax/client.js';
import { createSyncGuard } from '../src/services/artax/syncGuard.js';
import { verificarAssinatura } from '../src/services/artax/webhookAuth.js';
import { createHmac } from 'node:crypto';

function fixture({ handler, policy = {} } = {}) {
  let time = 100_000;
  const calls = [];
  const budgets = new Map();
  const clock = { now: () => time, sleep: async ms => { time += ms; } };
  const fetchImpl = async (url, options) => {
    const call = { url: String(url), ...options, at: time };
    calls.push(call);
    return handler ? handler(call, calls.length) : Response.json({ count: calls.length });
  };
  return {
    calls, budgets, advance: ms => { time += ms; },
    client: (empresaId = 'hotel-a', apiKey = 'private-test-key') => new ArtaxClient({
      empresaId, apiKey, baseUrl: 'https://artax.invalid/pms-api/v1',
      ...clock, fetchImpl, budgets, policy: { requestsPerMinute: 60, ...policy },
    }),
  };
}

test('coalesce GET simultâneo entre instâncias e normaliza query', async () => {
  const f = fixture();
  const [a, b, c] = await Promise.all([
    f.client().get('/housekeeping', { page: 1, status: 'dirty' }),
    f.client().get('/housekeeping', { status: 'dirty', page: 1 }),
    f.client().get('/housekeeping', { page: 1, status: 'dirty' }),
  ]);
  assert.equal(f.calls.length, 1);
  assert.deepEqual([a, b, c], [{ count: 1 }, { count: 1 }, { count: 1 }]);
  a.count = 99;
  assert.equal((await f.client().get('/housekeeping', { page: 1, status: 'dirty' })).count, 1);
});

test('cache curto expira e não mistura empresas', async () => {
  const f = fixture({ policy: { cacheTtlMs: 1000 } });
  await f.client().get('/housekeeping');
  await f.client().get('/housekeeping');
  await f.client('hotel-b').get('/housekeeping');
  assert.equal(f.calls.length, 2);
  f.advance(1001);
  await f.client().get('/housekeeping');
  assert.equal(f.calls.length, 3);
});

test('shared mirror fresh GET bypasses prior cache and still deduplicates concurrent fresh consumers',async()=>{
 const f=fixture({policy:{cacheTtlMs:30000}});
 assert.equal((await f.client().get('/housekeeping',{page:1})).count,1);
 const [a,b]=await Promise.all([f.client().getFresh('/housekeeping',{page:1}),f.client().getFresh('/housekeeping',{page:1})]);
 assert.deepEqual([a.count,b.count],[2,2]);assert.equal(f.calls.length,2);
 assert.equal((await f.client().get('/housekeeping',{page:1})).count,2);
 assert.equal(f.client().budget.pending,0);
});

test('fresh mirror GET does not join an ordinary older in-flight scan and stays behind a shared-budget mutation',async()=>{
 let finish;
 const f=fixture({handler:(_call,index)=>index===1?new Promise(resolve=>finish=resolve):Response.json({count:index})});
 const older=f.client().get('/housekeeping');await Promise.resolve();
 const mutation=f.client().patch('/housekeeping/units/status',{units:[]});
 const newer=f.client().getFresh('/housekeeping');
 finish(Response.json({count:1}));await Promise.all([older,mutation]);
 assert.equal((await newer).count,3);assert.deepEqual(f.calls.map(call=>call.method),['GET','PATCH','GET']);
 assert.equal((await f.client().get('/housekeeping')).count,3);
});

test('mesma API key compartilha orçamento entre empresas e espaça chamadas', async () => {
  const f = fixture();
  const a = f.client('hotel-a');
  const b = f.client('hotel-b');
  assert.equal(a.budget, b.budget);
  await Promise.all([a.get('/one'), b.get('/two'), a.get('/three')]);
  assert.deepEqual(f.calls.map(call => call.at), [100_000, 101_000, 102_000]);
  assert.ok(![...f.budgets.keys()].some(key => key.includes('private-test-key')));
  assert.notEqual(a.budget, f.client('hotel-c', 'another-key').budget);
});

test('escrita invalida cache de todos os hotéis com a mesma chave', async () => {
  const f = fixture();
  await f.client().get('/housekeeping');
  await f.client('hotel-b').patch('/housekeeping/units/status', { units: [] });
  await f.client().get('/housekeeping');
  assert.deepEqual(f.calls.map(call => call.method), ['GET', 'PATCH', 'GET']);
});

test('GET iniciado antes de uma escrita não repovoa cache obsoleto', async () => {
  let finish;
  const f = fixture({ handler: (_call, n) => n === 1
    ? new Promise(resolve => { finish = resolve; }) : Response.json({ count: n }) });
  const previous = f.client().get('/housekeeping');
  await Promise.resolve();
  const mutation = f.client().patch('/housekeeping/units/status', { units: [] });
  const fresh = f.client().get('/housekeeping');
  finish(Response.json({ count: 1 }));
  await Promise.all([previous, mutation]);
  assert.equal((await fresh).count, 3);
  assert.equal((await f.client().get('/housekeeping')).count, 3);
  assert.equal(f.calls.length, 3);
});

test('espera maior que o prazo rejeita sem gastar nova requisição', async () => {
  const f = fixture({ policy: { maxQueueWaitMs: 100 } });
  await f.client().get('/one');
  await assert.rejects(f.client().get('/two'), error => error.status === 503);
  assert.equal(f.calls.length, 1);
  assert.equal(f.client().budget.pending, 0);
});

test('detalhe de reserva tem dedup concorrente, sem cache após a consulta', async () => {
  const f = fixture();
  await Promise.all([f.client().get('/booking/7'), f.client().get('/booking/7')]);
  assert.equal(f.calls.length, 1);
  await f.client().get('/booking/7');
  assert.equal(f.calls.length, 2);
});

test('GET repete somente uma vez e respeita Retry-After', async () => {
  const f = fixture({ handler: (_call, n) => n === 1
    ? Response.json({ error: 'limited' }, { status: 429, headers: { 'Retry-After': '2' } })
    : Response.json({ ok: true }) });
  assert.deepEqual(await f.client().get('/one'), { ok: true });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].at - f.calls[0].at, 2000);
});

test('429 sem Retry-After pausa a chave e rejeita fila sem nova chamada', async () => {
  const f = fixture({ handler: () => Response.json({ error: 'limited' }, { status: 429 }) });
  await assert.rejects(f.client().get('/one'), error => error.artaxStatus === 429 && error.retryAfterSeconds === 60);
  await assert.rejects(f.client('other-hotel').get('/two'), error => error.status === 503);
  assert.equal(f.calls.length, 1);
});

test('escritas nunca são repetidas automaticamente, mesmo em 429', async () => {
  const f = fixture({ handler: () => Response.json({}, { status: 429, headers: { 'Retry-After': '1' } }) });
  await assert.rejects(f.client().post('/housekeeping', { units: [1] }));
  assert.equal(f.calls.length, 1);
});

test('credencial rejeitada interrompe novas tentativas por cinco minutos', async () => {
  const f = fixture({ handler: () => Response.json({}, { status: 401 }) });
  const results = await Promise.allSettled([f.client().get('/one'), f.client('b').get('/two')]);
  assert.ok(results.every(result => result.status === 'rejected'));
  assert.equal(f.calls.length, 1);
  f.advance(300_001);
  await assert.rejects(f.client().get('/three'));
  assert.equal(f.calls.length, 2);
});

test('falha de rede possui limite de uma repetição somente para GET', async () => {
  const f = fixture({ handler: () => { throw new TypeError('network failed'); } });
  await assert.rejects(f.client().get('/one'), error => error.status === 502);
  assert.equal(f.calls.length, 2);
  await assert.rejects(f.client().post('/housekeeping', {}));
  assert.equal(f.calls.length, 3);
});

test('fila limitada rejeita excesso e libera depois da falha', async () => {
  let finish;
  const f = fixture({ policy: { maxPending: 1 }, handler: () => new Promise(resolve => { finish = resolve; }) });
  const first = f.client().get('/one');
  await assert.rejects(f.client().get('/two'), error => error.status === 503);
  finish(Response.json({ ok: true }));
  await first;
  assert.equal(f.client().budget.pending, 0);
});

test('Retry-After aceita segundos e HTTP-date', () => {
  assert.equal(retryAfterMs('5', 0), 5000);
  assert.equal(retryAfterMs('Thu, 01 Jan 1970 00:00:05 GMT', 1000), 4000);
  assert.equal(retryAfterMs('invalid', 1000), null);
  assert.equal(retryAfterMs(null), null);
});

test('sync guard une job/manual, reaproveita por prazo e permite invalidar', async () => {
  let time = 1000;
  let runs = 0;
  let finish;
  const guard = createSyncGuard({ cooldownMs: 60_000, now: () => time });
  const work = () => { runs++; return new Promise(resolve => { finish = resolve; }); };
  const first = guard.run('hotel', work);
  const second = guard.run('hotel', work);
  await Promise.resolve();
  finish({ count: 1 });
  assert.deepEqual(await first, await second);
  assert.equal(runs, 1);
  assert.deepEqual(await guard.run('hotel', work, (result, until) => ({ ...result, until })), { count: 1, until: 61_000 });
  guard.invalidate('hotel');
  assert.equal(await guard.run('hotel', () => ++runs), 2);
  time += 60_001;
  assert.equal(await guard.run('hotel', () => ++runs), 3);
});

test('guard sem cooldown não retém resultados ou falhas', async () => {
  const guard = createSyncGuard({ cooldownMs: 0 });
  await assert.rejects(guard.run('hotel', () => { throw new Error('failed'); }));
  assert.equal(await guard.run('hotel', () => 1), 1);
  assert.equal(await guard.run('hotel', () => 2), 2);
});

test('API Key envia somente Bearer; legado envia ClientId/ClientSecret sem Authorization', async () => {
  const calls = [];
  const fetchImpl = async (url, options) => { calls.push({ url: String(url), headers: options.headers }); return Response.json({ ok: true }); };
  const base = { empresaId: 'hotel-auth', baseUrl: 'https://artax.invalid', fetchImpl, budgets: new Map() };
  await new ArtaxClient({ ...base, apiKey: 'fixture-api-key' }).get('/housekeeping');
  await new ArtaxClient({ ...base, authMode: 'legacy', clientId: 'fixture-client-id', clientSecret: 'fixture-client-secret' }).get('/housekeeping');
  assert.equal(calls[0].headers.Authorization, 'Bearer fixture-api-key');
  assert.equal(calls[0].headers.ClientId, undefined);
  assert.equal(calls[0].headers.ClientSecret, undefined);
  assert.equal(calls[1].headers.ClientId, 'fixture-client-id');
  assert.equal(calls[1].headers.ClientSecret, 'fixture-client-secret');
  assert.equal(calls[1].headers.Authorization, undefined);
  assert.ok(calls.every(call => !/fixture-/.test(call.url)), 'credenciais não vão na URL');
});

test('legado compartilha limite pelo par de credenciais e separa modos/segredos', () => {
  const base = { empresaId: 'a', authMode: 'legacy', clientId: 'fixture-id', clientSecret: 'fixture-secret', budgets: new Map() };
  const a = new ArtaxClient(base);
  const b = new ArtaxClient({ ...base, empresaId: 'b' });
  const different = new ArtaxClient({ ...base, clientSecret: 'other-fixture-secret' });
  const apiKey = new ArtaxClient({ ...base, authMode: 'api_key', apiKey: 'fixture-id' });
  assert.equal(a.budget, b.budget);
  assert.notEqual(a.budget, different.budget);
  assert.notEqual(a.budget, apiKey.budget);
  assert.ok([...base.budgets.keys()].every(key => /^[a-f0-9]{64}$/.test(key)));
  assert.throws(() => new ArtaxClient({ ...base, clientSecret: null }), /ClientId e ClientSecret/);
  assert.throws(() => new ArtaxClient({ ...base, authMode: 'invalid' }), /inválido/);
  assert.throws(() => new ArtaxClient({ ...base, authMode: 'api_key' }), /API Key/);
});

test('limite padrão reserva margem conservadora de trinta chamadas por minuto', () => {
  const client = new ArtaxClient({ empresaId: 'default-budget', apiKey: 'fixture-default', budgets: new Map() });
  const configured = process.env.ARTAX_REQUESTS_PER_MINUTE;
  assert.equal(client.policy.requestsPerMinute, configured === undefined ? 30 : Math.max(1, Math.min(60, Number(configured))));
});

test('webhook API Key exige t/v1 válido e recente; nunca aceita HMAC bruto legado', () => {
  const key = 'fixture-signature-key';
  const body = Buffer.from('{"id":"fixture-event","event":"webhook-test"}');
  const now = Date.UTC(2026, 10, 29);
  const timestamp = Math.floor(now / 1000);
  const sign = (t, raw = body, secret = key) => `t=${t},v1=${createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${t}.`), raw])).digest('hex')}`;
  assert.equal(verificarAssinatura(key, body, sign(timestamp), now), true);
  assert.equal(verificarAssinatura(key, body, sign(timestamp - 301), now), false);
  assert.equal(verificarAssinatura(key, body, sign(timestamp + 301), now), false);
  assert.equal(verificarAssinatura(key, Buffer.from('{}'), sign(timestamp), now), false);
  assert.equal(verificarAssinatura(key, body, sign(timestamp, body, 'wrong-fixture'), now), false);
  assert.equal(verificarAssinatura(key, body, createHmac('sha256', key).update(body).digest('hex'), now), false);
  assert.equal(verificarAssinatura(key, body, `t=${timestamp},v1=invalid`, now), false);
  assert.equal(verificarAssinatura(key, body, `${sign(timestamp)},v1=${'a'.repeat(64)}`, now), false);
});
