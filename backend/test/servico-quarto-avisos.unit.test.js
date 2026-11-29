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

test('management notices project live room context without reservation, session or contact fields', async () => {
  const f = fixture();
  f.records.set('casa-a', [{ id: 'a', status: 'aguardando_aceite', quartoId: 'room-101', quartoNumero: '101', servicoId: 'arrumacao', servicoNome: 'Arrumação', observacao: 'Trocar as toalhas', agendadoPara: { toDate: () => new Date('2026-11-29T12:00:00-03:00') }, camareiraId: null, cpf: 'private', telefone: 'private', email: 'private', hospedeNome: 'private', hospedagemId: 'private', ocupacaoVersao: 'private', fingerprint: 'private' }, { id: 'b', status: 'aceito', camareiraId: 'worker-b' }, { id: 'c', status: 'em_atendimento' }, { id: 'd', status: 'concluido' }, { id: 'e', status: 'cancelado' }]);
  const result = await f.reader('casa-a');
  assert.deepEqual(result.itens[0], { id: 'a', status: 'aguardando_aceite', quartoId: 'room-101', quartoNumero: '101', servicoId: 'arrumacao', servicoNome: 'Arrumação', observacao: 'Trocar as toalhas', agendadoParaISO: '2026-11-29T15:00:00.000Z', camareiraId: null });
  assert.deepEqual(result.itens.map(item => item.status), ['aguardando_aceite', 'aceito', 'em_atendimento']);
  assert.equal(result.itens[1].camareiraId, 'worker-b');
  assert.equal(JSON.stringify(result).includes('private'), false);
  assert.equal(result.parcial, false); assert.equal(result.limite, 100);
  assert.deepEqual(f.queries, [{ tenant: 'casa-a', order: ['solicitadoEm', 'desc'], limit: 101 }]);
});
test('expired requests are omitted while legacy rows without a valid expiry remain compatible', async () => {
  const f = fixture();
  f.records.set('casa-a', [
    { id: 'expired-date', status: 'aguardando_aceite', expiraEm: new Date(999) },
    { id: 'expired-timestamp', status: 'aceito', expiraEm: { toMillis: () => 1000 } },
    { id: 'expired-string', status: 'em_atendimento', expiraEm: '1970-01-01T00:00:01Z' },
    { id: 'future', status: 'aguardando_aceite', expiraEm: { toDate: () => new Date(1001) } },
    { id: 'legacy', status: 'aguardando_aceite' },
    { id: 'unknown-expiry', status: 'aguardando_aceite', expiraEm: 'invalid', agendadoPara: 'invalid' },
  ]);
  const result = await f.reader('casa-a');
  assert.deepEqual(result.itens.map(item => item.id), ['future', 'legacy', 'unknown-expiry']);
  assert.equal(result.itens[2].agendadoParaISO, null);
  assert.equal(f.reads(), 1);
});
test('malformed context is not copied as nested data and numeric room labels stay readable', async () => {
  const f = fixture(); f.records.set('casa-a', [{ id: 'a', status: 'aguardando_aceite', quartoId: { private: true }, quartoNumero: 101, servicoNome: ['private'], observacao: { private: true }, camareiraId: false }]);
  const [item] = (await f.reader('casa-a')).itens;
  assert.equal(item.quartoId, null); assert.equal(item.quartoNumero, '101');
  assert.equal(item.servicoNome, null); assert.equal(item.observacao, null); assert.equal(item.camareiraId, null);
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
