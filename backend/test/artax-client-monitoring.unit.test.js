import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ArtaxClient } from '../src/services/artax/client.js';
import { createArtaxMonitoring } from '../src/services/artax/monitoring.js';

function fixture({ handler, policy = {}, monitoring: provided } = {}) {
  let time = Date.UTC(2026, 10, 29, 12, 15);
  const calls = [], budgets = new Map();
  const monitoring = provided || createArtaxMonitoring({ now: () => time });
  const advance = ms => { time += ms; };
  const client = (empresaId = 'hotel-a') => new ArtaxClient({
    empresaId, apiKey: 'private-fixture-api-key', baseUrl: 'https://pms.invalid/pms-api/v1', budgets, monitoring,
    now: () => time, sleep: async ms => advance(ms), policy: { requestsPerMinute: 60, ...policy },
    fetchImpl: async (url, options) => {
      calls.push({ at: time, url, options });
      return handler ? handler(calls.length, advance) : (advance(12), Response.json({ count: calls.length }));
    },
  });
  return { client, calls, monitoring, advance };
}

test('cache e deduplicação economizam HTTP sem misturar tenants com credencial compartilhada', async () => {
  const f = fixture();
  await Promise.all([f.client().get('/housekeeping'), f.client().get('/housekeeping'), f.client().get('/housekeeping')]);
  await f.client().get('/housekeeping');
  const a = f.monitoring.snapshot('hotel-a');
  assert.equal(f.calls.length, 1); assert.equal(a.totais.requisicoes, 1); assert.equal(a.totais.sucessos, 1);
  assert.equal(a.totais.deduplicadas, 2); assert.equal(a.totais.cacheHits, 1); assert.equal(a.totais.economizadas, 3);
  assert.equal(a.totais.latenciaMediaMs, 12); assert.equal(a.totais.latenciaMaxMs, 12);
  await f.client('hotel-b').get('/housekeeping');
  assert.equal(f.calls.length, 2); assert.equal(f.monitoring.snapshot('hotel-b').totais.requisicoes, 1);
  assert.equal(f.monitoring.snapshot('hotel-a').totais.requisicoes, 1);
});

test('cada tentativa HTTP de retry conta separadamente, sem dados privados nos logs', async () => {
  const privateText = 'private-booking-and-remote-error';
  const f = fixture({ handler: (index, advance) => {
    advance(index === 1 ? 40 : 10);
    return index === 1 ? Response.json({ error: privateText, details: { secret: privateText } }, { status: 503 }) : Response.json({ reservation: privateText });
  } });
  await f.client().get(`/booking/${privateText}`, { token: 'private-query-token' });
  const snapshot = f.monitoring.snapshot('hotel-a');
  assert.equal(snapshot.totais.requisicoes, 2); assert.equal(snapshot.totais.falhas, 1); assert.equal(snapshot.totais.sucessos, 1);
  assert.equal(snapshot.totais.retries, 1); assert.equal(snapshot.totais.latenciaMediaMs, 25); assert.equal(snapshot.totais.latenciaMaxMs, 40);
  assert.deepEqual(snapshot.logs.map(log => log.tentativa), [2, 1]);
  assert.ok(snapshot.logs.every(log => log.rota === '/booking/:id'));
  for (const secret of [privateText, 'private-query-token', 'private-fixture-api-key', 'reservation', 'details']) assert.ok(!JSON.stringify(snapshot).includes(secret));
});

test('429 é falha real e retry enviado; escrita 429 continua sem repetição', async () => {
  const f = fixture({ handler: index => index === 2 ? Response.json({ ok: true }) : Response.json({ error: 'private-limit-error' }, { status: 429, headers: { 'Retry-After': '1' } }) });
  await f.client().get('/bookings');
  await assert.rejects(f.client().post('/housekeeping', { units: ['private-unit'], obs: 'private-body' }), error => error.artaxStatus === 429);
  const snapshot = f.monitoring.snapshot('hotel-a');
  assert.equal(f.calls.length, 3); assert.equal(snapshot.totais.requisicoes, 3); assert.equal(snapshot.totais.limite429, 2);
  assert.equal(snapshot.totais.falhas, 2); assert.equal(snapshot.totais.sucessos, 1); assert.equal(snapshot.totais.retries, 1);
  assert.ok(!JSON.stringify(snapshot).includes('private-'));
});

test('falha de transporte e timeout contam tentativas, nunca mensagem da exceção', async () => {
  const f = fixture({ handler: (_index, advance) => { advance(100); throw new DOMException('private-network-secret', 'TimeoutError'); } });
  await assert.rejects(f.client().get('/housekeeping'), error => error.status === 504);
  const snapshot = f.monitoring.snapshot('hotel-a');
  assert.equal(snapshot.totais.requisicoes, 2); assert.equal(snapshot.totais.falhas, 2); assert.equal(snapshot.totais.retries, 1);
  assert.equal(snapshot.totais.latenciaMediaMs, 100); assert.ok(snapshot.logs.every(log => log.status === null));
  assert.ok(!JSON.stringify(snapshot).includes('private-network-secret'));
});

test('rejeição local do limitador não é chamada HTTP nem falha HTTP', async () => {
  const f = fixture({ policy: { requestsPerMinute: 1, maxQueueWaitMs: 100 } });
  await f.client().get('/housekeeping');
  await assert.rejects(f.client().get('/booking/private-id'), error => error.status === 503);
  const snapshot = f.monitoring.snapshot('hotel-a');
  assert.equal(f.calls.length, 1); assert.equal(snapshot.totais.requisicoes, 1); assert.equal(snapshot.totais.falhas, 0);
  assert.equal(snapshot.totais.bloqueadasLocalmente, 1); assert.equal(snapshot.logs[0].tipo, 'bloqueio_local');
});

test('fila cheia é observada antes do HTTP, sem interferir na chamada que já estava em voo', async () => {
  let release;
  const f = fixture({ policy: { maxPending: 1 }, handler: () => new Promise(resolve => { release = resolve; }) });
  const first = f.client().get('/housekeeping'); await Promise.resolve();
  await assert.rejects(f.client().get('/bookings'), error => error.status === 503);
  assert.equal(f.monitoring.snapshot('hotel-a').totais.bloqueadasLocalmente, 1);
  release(Response.json({ ok: true })); await first;
  assert.equal(f.monitoring.snapshot('hotel-a').totais.requisicoes, 1); assert.equal(f.client().budget.pending, 0);
});

test('falha da instrumentação não altera respostas, cache ou limitador existentes', async () => {
  const broken = { recordHttp() { throw new Error('instrumentação'); }, recordSaving() { throw new Error('instrumentação'); }, recordBlocked() { throw new Error('instrumentação'); } };
  const f = fixture({ monitoring: broken, policy: { maxQueueWaitMs: 100 } });
  assert.deepEqual(await f.client().get('/housekeeping'), { count: 1 });
  assert.deepEqual(await f.client().get('/housekeeping'), { count: 1 });
  await assert.rejects(f.client().get('/bookings'), error => error.status === 503);
  assert.equal(f.calls.length, 1);
});
