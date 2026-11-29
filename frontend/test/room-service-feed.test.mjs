// Run: node --experimental-vm-modules --test frontend/test/room-service-feed.test.mjs
// All clocks, queue reads and browser state are synthetic; no network or credentials.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/assets/js/room-service-feed.js', import.meta.url), 'utf8');
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const response = id => ({ itens: [{ id, status: 'aguardando_aceite', podeAceitar: true }], parcial: false, limite: 200 });
async function harness({ role = 'camareira', usuarioId = 'maid-one', empresaId = 'casa-one' } = {}) {
  let clock = 0, sequence = 0;
  const tasks = new Map(), requests = [], deliveries = [], observations = [];
  const document = { hidden: false }, navigator = { onLine: true };
  const context = vm.createContext({
    performance: { now: () => clock }, document, navigator, structuredClone,
    setTimeout(callback, delay) { const id = ++sequence; tasks.set(id, { callback, due: clock + delay }); return id; },
    clearTimeout(id) { tasks.delete(id); },
    // Queue data must never be persisted, broadcast indiscriminately or fetched directly.
    localStorage: new Proxy({}, { get() { throw new Error('Feed must not access localStorage'); } }),
    fetch: () => { throw new Error('Feed must use the authenticated API'); },
  });
  const module = new vm.SourceTextModule(source, { context, identifier: 'isolated-room-service-feed.js' });
  await module.link(() => { throw new Error('Unexpected dependency'); }); await module.evaluate();
  const api = { get(path) { const request = { path, ...deferred() }; requests.push(request); return request.promise; } };
  const createFeed = options => module.namespace.createRoomServiceFeed({ api, usuarioId, empresaId, role, ...options });
  const feed = createFeed({ onItems: items => observations.push(items) });
  feed.subscribe(data => deliveries.push(data));
  async function advance(milliseconds) {
    clock += milliseconds;
    for (const [id, task] of [...tasks]) if (task.due <= clock) { tasks.delete(id); task.callback(); }
    await flush();
  }
  return { feed, createFeed, requests, deliveries, observations, document, navigator, advance, tasks, now: () => clock };
}

await test('camareira usa fila e gestão usa avisos no contexto validado de cada instância', async () => {
  for (const role of ['camareira', 'gestor', 'super_admin']) {
    const h = await harness({ role, usuarioId: 'staff-' + role, empresaId: 'casa-two' });
    const load = h.feed.resume();
    assert.equal(h.requests[0].path, role === 'camareira' ? '/servico-quarto/fila' : '/servico-quarto/avisos');
    h.requests[0].resolve(response(role)); await load;
    const otherRole = role === 'camareira' ? 'gestor' : 'camareira';
    const other = h.createFeed({ role: otherRole, usuarioId: 'other-staff', empresaId: 'casa-three' });
    const otherLoad = other.resume(); assert.equal(h.requests.length, 2); assert.equal(h.requests[1].path, otherRole === 'camareira' ? '/servico-quarto/fila' : '/servico-quarto/avisos');
    h.requests[1].resolve(response('other-context')); await otherLoad;
    assert.equal((await h.feed.refresh()).itens[0].id, role);
    assert.equal((await other.refresh()).itens[0].id, 'other-context');
    assert.equal(h.requests.length, 2); other.destroy(); h.feed.destroy();
  }
});

await test('perfil desconhecido ou contexto ausente é recusado antes de qualquer consulta', async () => {
  const h = await harness();
  for (const role of ['hospede', 'recepcao', '', null]) assert.throws(() => h.createFeed({ role }), /Perfil sem acesso/);
  for (const context of [{ usuarioId: '' }, { usuarioId: null }, { empresaId: '' }, { empresaId: null }, { empresaId: 'outra/casa' }]) assert.throws(() => h.createFeed(context), /acesso e a propriedade/);
  assert.equal(h.requests.length, 0); h.feed.destroy();
});

await test('inicia suspenso e compartilha promessa, cache e lista sem leituras duplicadas', async () => {
  const h = await harness();
  await assert.rejects(h.feed.refresh(), { code: 'ROOM_SERVICE_FEED_SUSPENDED' }); assert.equal(h.requests.length, 0);
  const first = h.feed.resume(), second = h.feed.refresh(), third = h.feed.refresh({ force: true });
  assert.equal(first, second); assert.equal(first, third); assert.equal(h.requests.length, 1); assert.equal(h.requests[0].path, '/servico-quarto/fila');
  h.requests[0].resolve(response('one')); assert.deepEqual(await first, response('one')); assert.equal(h.deliveries.length, 1); assert.equal(h.observations.length, 1);
  const cached = await h.feed.refresh(); cached.itens[0].id = 'mutated'; assert.equal((await h.feed.refresh()).itens[0].id, 'one');
  await h.advance(59999); assert.equal(h.requests.length, 1); await h.advance(1); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(response('two')); await flush(); assert.equal(h.observations.length, 2); assert.equal(h.tasks.size, 1); h.feed.destroy();
});

await test('assinantes recebem cópias, cancelam assinatura e não interferem no som ou no polling', async () => {
  const h = await harness(); let seen = 0;
  h.feed.subscribe(data => { data.itens[0].id = 'listener mutation'; throw new Error('UI failed'); });
  const stop = h.feed.subscribe(() => seen++);
  const load = h.feed.resume(); h.requests[0].resolve(response('one')); assert.equal((await load).itens[0].id, 'one');
  assert.equal(h.observations[0][0].id, 'one'); assert.equal(seen, 1); stop();
  let immediate = null; h.feed.subscribe(data => { immediate = data; }); assert.equal(immediate.itens[0].id, 'one');
  const forced = h.feed.refresh({ force: true }); h.requests[1].resolve(response('two')); await forced; assert.equal(seen, 1); assert.equal(h.tasks.size, 1); h.feed.destroy();
});

await test('suspensão descarta resposta antiga, cancela timers e exige leitura nova na retomada', async () => {
  const h = await harness(); const stale = h.feed.resume(); const rejected = assert.rejects(stale, { code: 'ROOM_SERVICE_FEED_SUSPENDED' });
  h.feed.suspend(); const fresh = h.feed.resume(); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(response('fresh')); await fresh; h.requests[0].resolve(response('stale')); await rejected;
  assert.equal(h.deliveries.length, 1); assert.equal(h.deliveries[0].itens[0].id, 'fresh'); assert.equal(h.observations.length, 1);
  h.feed.suspend(); await h.advance(120000); assert.equal(h.requests.length, 2); assert.equal(h.tasks.size, 0);
  const resumed = h.feed.resume(); assert.equal(h.requests.length, 3); h.requests[2].resolve(response('resumed')); await resumed; h.feed.destroy();
});

await test('aba oculta ou offline não consulta nem publica resposta que estava em voo', async () => {
  const h = await harness(); h.document.hidden = true; await assert.rejects(h.feed.resume()); assert.equal(h.requests.length, 0);
  h.document.hidden = false; h.navigator.onLine = false; await assert.rejects(h.feed.refresh()); assert.equal(h.requests.length, 0);
  h.navigator.onLine = true; const read = h.feed.refresh(); const rejected = assert.rejects(read, { code: 'ROOM_SERVICE_FEED_SUSPENDED' });
  h.document.hidden = true; h.requests[0].resolve(response('untrusted')); await rejected;
  assert.equal(h.observations.length, 0); assert.equal(h.tasks.size, 0); h.feed.suspend(); h.feed.destroy();
});

await test('falhas recuam 2, 4 e 5 minutos sem loops; sucesso restaura o intervalo normal', async () => {
  const h = await harness(); const first = h.feed.resume(); const failed = assert.rejects(first, /temporary/); h.requests[0].reject(new Error('temporary')); await failed;
  await assert.rejects(h.feed.refresh(), /temporary/); assert.equal(h.requests.length, 1);
  await h.advance(119999); assert.equal(h.requests.length, 1); await h.advance(1); assert.equal(h.requests.length, 2);
  h.requests[1].reject(new Error('temporary 2')); await flush();
  await h.advance(239999); assert.equal(h.requests.length, 2); await h.advance(1); assert.equal(h.requests.length, 3);
  h.requests[2].reject(new Error('temporary 3')); await flush();
  await h.advance(299999); assert.equal(h.requests.length, 3); await h.advance(1); assert.equal(h.requests.length, 4);
  h.requests[3].resolve(response('recovered')); await flush(); assert.equal(h.deliveries.length, 1);
  await h.advance(59999); assert.equal(h.requests.length, 4); await h.advance(1); assert.equal(h.requests.length, 5);
  h.requests[4].resolve(response('normal')); await flush(); h.feed.destroy();
});

await test('atualização explícita após ação ignora TTL; erro de formato recua; destroy é definitivo', async () => {
  const h = await harness(); const initial = h.feed.resume(); h.requests[0].resolve(response('one')); await initial;
  const forced = h.feed.refresh({ force: true }); assert.equal(h.requests.length, 2); const malformed = assert.rejects(forced, /interpretar/); h.requests[1].resolve({ itens: null }); await malformed;
  h.feed.destroy(); await assert.rejects(h.feed.resume(), { code: 'ROOM_SERVICE_FEED_SUSPENDED' }); await assert.rejects(h.feed.refresh(), { code: 'ROOM_SERVICE_FEED_SUSPENDED' });
  await h.advance(600000); assert.equal(h.requests.length, 2); assert.equal(h.tasks.size, 0);
});

await test('barreira após aceite descarta polling anterior e confirma em leitura iniciada depois do POST', async () => {
  const h = await harness(); const initial = h.feed.resume(); h.requests[0].resolve(response('existing')); await initial;
  await h.advance(60000); assert.equal(h.requests.length, 2);
  const afterPost = h.feed.refreshAfterMutation(), joined = h.feed.refresh();
  assert.equal(afterPost, joined); assert.equal(h.feed.refreshAfterMutation(), afterPost); assert.equal(h.requests.length, 2);
  h.requests[1].resolve(response('stale-queued-before-post')); await flush();
  assert.equal(h.requests.length, 3); assert.equal(h.deliveries.length, 1); assert.equal(h.observations.length, 1);
  const accepted = response('accepted-after-post'); accepted.itens[0].status = 'aceito'; accepted.itens[0].podeAceitar = false;
  h.requests[2].resolve(accepted);
  assert.deepEqual(await afterPost, accepted); assert.deepEqual(await joined, accepted);
  assert.equal(h.deliveries.length, 2); assert.equal(h.deliveries[1].itens[0].status, 'aceito');
  assert.equal(h.observations[1][0].id, 'accepted-after-post'); assert.deepEqual(await h.feed.refresh(), accepted);
  assert.equal(h.requests.length, 3); assert.equal(h.tasks.size, 1); h.feed.destroy();
});

await test('segundo POST durante confirmação compartilha barreira e exige outra leitura posterior', async () => {
  const h = await harness(); const initial = h.feed.resume(); h.requests[0].resolve(response('initial')); await initial;
  const firstMutation = h.feed.refreshAfterMutation(); assert.equal(h.requests.length, 2);
  const secondMutation = h.feed.refreshAfterMutation(); assert.equal(firstMutation, secondMutation);
  assert.equal(h.feed.refresh({ force: true }), firstMutation);
  h.requests[1].resolve(response('intermediate')); await flush();
  assert.equal(h.requests.length, 3); assert.equal(h.deliveries.length, 1); assert.equal(h.observations.length, 1);
  h.requests[2].resolve(response('after-both-posts'));
  assert.equal((await firstMutation).itens[0].id, 'after-both-posts'); assert.equal((await secondMutation).itens[0].id, 'after-both-posts');
  assert.equal(h.deliveries.length, 2); assert.equal(h.observations[1][0].id, 'after-both-posts'); assert.equal(h.tasks.size, 1); h.feed.destroy();
});

await test('suspensão invalida barreira e a leitura antiga sem afetar a nova sessão verificada', async () => {
  const h = await harness(); const initial = h.feed.resume(); h.requests[0].resolve(response('initial')); await initial;
  await h.advance(60000);
  const barrier = h.feed.refreshAfterMutation(), rejected = assert.rejects(barrier, { code: 'ROOM_SERVICE_FEED_SUSPENDED' });
  h.feed.suspend(); const resumed = h.feed.resume(); assert.equal(h.requests.length, 3);
  h.requests[2].resolve(response('verified-session')); await resumed;
  h.requests[1].resolve(response('obsolete-poll')); await rejected;
  assert.equal(h.requests.length, 3); assert.equal(h.deliveries.length, 2); assert.equal(h.observations.length, 2);
  assert.equal(h.deliveries[1].itens[0].id, 'verified-session'); assert.equal((await h.feed.refresh()).itens[0].id, 'verified-session');
  assert.equal(h.tasks.size, 1); h.feed.destroy();
});

await test('falha na confirmação de mutação não libera cache anterior nem consulta em loop', async () => {
  const h = await harness(); const initial = h.feed.resume(); h.requests[0].resolve(response('before-post')); await initial;
  const confirmation = h.feed.refreshAfterMutation(), failed = assert.rejects(confirmation, /confirmation failed/);
  h.requests[1].reject(new Error('confirmation failed')); await failed;
  await assert.rejects(h.feed.refresh(), /confirmation failed/); assert.equal(h.requests.length, 2); assert.equal(h.deliveries.length, 1);
  await h.advance(119999); assert.equal(h.requests.length, 2); await h.advance(1); assert.equal(h.requests.length, 3);
  h.requests[2].resolve(response('recovered-after-post')); await flush();
  assert.equal(h.deliveries[1].itens[0].id, 'recovered-after-post'); h.feed.destroy();
});
