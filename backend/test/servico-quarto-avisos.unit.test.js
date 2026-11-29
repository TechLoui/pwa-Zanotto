import test from 'node:test';
import assert from 'node:assert/strict';
import { createRoomServiceNoticeReader } from '../src/services/servicoQuarto.avisos.js';

function fixture() {
  let time = 1000, reads = 0, fail = false, release;
  const records = new Map(), gates = new Map(), queries = [];
  const reader = createRoomServiceNoticeReader({ now: () => time, maxTenants: 2, collectionFor(tenant) {
    queries.push({ tenant }); return { orderBy(field, order) { queries.at(-1).order = [field, order]; return this; }, limit(value) { queries.at(-1).limit = value; return this; }, async get() { reads++; if (gates.has(tenant)) await gates.get(tenant); if (fail) throw Error('Temporary read failure'); const docs = (records.get(tenant) || []).map((row, index) => ({ id: row.id || 'request-' + index, data: () => row })); return { docs, size: docs.length }; } };
  } });
  return { reader, records, queries, reads: () => reads, advance: value => { time += value; }, fail: value => { fail = value; }, hold(tenant) { gates.set(tenant, new Promise(resolve => { release = resolve; })); }, release: () => release() };
}

test('management notices contain only IDs and status of waiting requests', async () => {
  const f = fixture(); f.records.set('casa-a', [{ id: 'a', status: 'aguardando_aceite', cpf: 'private', observacao: 'private', telefone: 'private' }, { id: 'b', status: 'aceito' }, { id: 'c', status: 'concluido' }]);
  assert.deepEqual(await f.reader('casa-a'), { itens: [{ id: 'a', status: 'aguardando_aceite' }], parcial: false, limite: 100 });
  assert.deepEqual(f.queries, [{ tenant: 'casa-a', order: ['solicitadoEm', 'desc'], limit: 101 }]);
});
test('parallel callers share a read and cached snapshots do not share mutable objects', async () => {
  const f = fixture(); f.records.set('casa-a', [{ id: 'a', status: 'aguardando_aceite' }]); f.hold('casa-a');
  const first = f.reader('casa-a'), second = f.reader('casa-a'); await Promise.resolve(); assert.equal(f.reads(), 1); f.release();
  const [a, b] = await Promise.all([first, second]); a.itens[0].id = 'changed'; assert.equal(b.itens[0].id, 'a'); assert.equal((await f.reader('casa-a')).itens[0].id, 'a'); assert.equal(f.reads(), 1);
});
test('tenant snapshots stay separate and expire without changing request data', async () => {
  const f = fixture(); f.records.set('casa-a', [{ id: 'a', status: 'aguardando_aceite' }]); f.records.set('casa-b', [{ id: 'b', status: 'aguardando_aceite' }]);
  assert.equal((await f.reader('casa-a')).itens[0].id, 'a'); assert.equal((await f.reader('casa-b')).itens[0].id, 'b'); assert.equal(f.reads(), 2);
  f.advance(60_000); await f.reader('casa-a'); assert.equal(f.reads(), 3);
});
test('failed reads can be retried and never install an empty success snapshot', async () => {
  const f = fixture(); f.fail(true); await assert.rejects(f.reader('casa-a')); f.fail(false); assert.deepEqual((await f.reader('casa-a')).itens, []); assert.equal(f.reads(), 2);
});
test('recent results are bounded and old tenant entries are evicted', async () => {
  const f = fixture(); f.records.set('casa-a', Array.from({ length: 101 }, (_, i) => ({ id: String(i), status: 'aguardando_aceite' })));
  const data = await f.reader('casa-a'); assert.equal(data.itens.length, 100); assert.equal(data.parcial, true);
  await f.reader('casa-b'); await f.reader('casa-c'); await f.reader('casa-a'); assert.equal(f.reads(), 4);
});
test('invalid tenants are refused before accessing storage', async () => {
  const f = fixture(); for (const tenant of ['', null, '../other', {}, 'x'.repeat(129)]) await assert.rejects(f.reader(tenant)); assert.equal(f.reads(), 0);
});
