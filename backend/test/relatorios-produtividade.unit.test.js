import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { agregarProdutividade, createProductivityReportReader, readProductivityCollection, reportTimestamp,
  validarFiltrosProdutividade, REPORT_FIELDS, REPORT_LIMIT } from '../src/services/relatorios.produtividade.js';

const input = { de: '2026-11-01', ate: '2026-11-30' };
const filters = values => validarFiltrosProdutividade({ ...input, ...values });
const NOW = Date.parse('2026-12-01T12:00:00Z');
const users = [{ id: 'dayane', nome: 'Dayane', role: 'camareira', ativo: true }, { id: 'camila', nome: 'Camila', role: 'camareira', ativo: false }];
const job = values => ({ status: 'concluida', camareiraId: 'dayane', camareiraNome: 'Nome antigo', solicitadoEm: '2026-11-05T08:00:00-03:00',
  iniciadoEm: '2026-11-05T09:00:00-03:00', concluidoEm: '2026-11-05T09:10:00-03:00', servicoId: 'limpeza', servicoNome: 'Limpeza',
  quartoTipo: 'Suíte Gold', valorAplicado: 6, pago: false, ...values });
const aggregate = values => agregarProdutividade({ empresaId: 'casa-a', empresa: { nome: 'Casa Zanotto' }, usuarios: users,
  filtros: filters(), nowMs: NOW, ...values });
const invalid = fn => assert.throws(fn, error => error.status === 400);

test('filters require real inclusive dates with a maximum of 366 days', () => {
  for (const data of ['2026-02-29', '2026-13-01', '2026-11-31', '2026-1-01', '', null, [], {}]) invalid(() => filters({ de: data }));
  invalid(() => filters({ ate: '2026-10-31' }));
  invalid(() => filters({ de: '2025-01-01', ate: '2026-01-02' }));
  assert.equal(filters({ de: '2024-01-01', ate: '2024-12-31' }).ate, '2024-12-31');
  assert.equal(filters({ de: '2026-11-01', ate: '2026-11-01' }).de, '2026-11-01');
});
test('filters reject query arrays, object coercion, unsafe IDs and invalid enums', () => {
  for (const value of [[], {}, true, 'request', '', 'CONCLUSAO']) invalid(() => filters({ base: value }));
  for (const value of [[], {}, true, 'todos,areas', '']) invalid(() => filters({ tipo: value }));
  for (const value of [[], {}, true, 'one,', '../tenant', 'one,,two', 'a'.repeat(129), Array.from({ length: 51 }, (_, i) => 'maid' + i).join(',')]) invalid(() => filters({ camareiraIds: value }));
  for (const value of [[], {}, true, 'bad/id']) invalid(() => filters({ servicoId: value }));
  invalid(() => filters({ tipo: 'areas', servicoId: 'limpeza' }));
  assert.deepEqual(filters({ camareiraIds: 'dayane,camila,dayane' }).camareiraIds, ['camila', 'dayane']);
  assert.deepEqual(filters(), { ...input, base: 'conclusao', tipo: 'todos', camareiraIds: [], servicoId: null });
});
test('completion period includes only completed jobs by completion date, not request date', () => {
  const result = aggregate({ quartos: [job({ solicitadoEm: '2026-10-31T08:00:00-03:00' }), job({ concluidoEm: '2026-12-01T00:00:00-03:00' }),
    job({ status: 'pendente' }), job({ status: 'cancelada' }), job({ status: 'invalid' })] });
  assert.equal(result.totais.registros, 1); assert.equal(result.totais.concluidos, 1);
  assert.equal(result.totais.pendentes, 0); assert.equal(result.porDia.length, 30);
});
test('request cohort counts status separately and amounts only for completed jobs', () => {
  const result = aggregate({ filtros: filters({ base: 'solicitacao' }), quartos: [job(), job({ status: 'pendente', valor: 999 }),
    job({ status: 'em_andamento', valor: 999 }), job({ status: 'cancelada', valor: 999 }), job({ solicitadoEm: '2026-10-31T08:00:00-03:00' })] });
  assert.equal(result.totais.registros, 4); assert.equal(result.totais.concluidos, 1); assert.equal(result.totais.pendentes, 1);
  assert.equal(result.totais.emAndamento, 1); assert.equal(result.totais.cancelados, 1); assert.equal(result.totais.valorTotalCentavos, 600);
  assert.equal(result.totais.amostrasTempo, 1); assert.equal(result.totais.semTempo, 0);
});
test('date buckets and boundaries use Brasília rather than the UTC day', () => {
  const result = aggregate({ filtros: filters({ de: '2026-11-05', ate: '2026-11-05' }), quartos: [
    job({ concluidoEm: '2026-11-05T03:00:00.000Z' }), job({ concluidoEm: '2026-11-06T02:59:59.999Z' }),
    job({ concluidoEm: '2026-11-05T02:59:59.999Z' }), job({ concluidoEm: '2026-11-06T03:00:00.000Z' })] });
  assert.deepEqual(result.porDia, [{ data: '2026-11-05', registros: 2, concluidos: 2 }]);
  assert.equal(result.totais.registros, 2);
});
test('duration mean uses actual valid execution timestamps and exposes missing samples', () => {
  const result = aggregate({ quartos: [job(), job({ concluidoEm: '2026-11-05T09:20:00-03:00', tempoMinimoMinAplicado: 5 }),
    job({ iniciadoEm: null }), job({ iniciadoEm: 'invalid' }), job({ iniciadoEm: '2026-11-06T09:00:00-03:00' }),
    job({ iniciadoEm: '2026-11-05T09:00:00-03:00', concluidoEm: '2026-11-05T09:00:00-03:00' })] });
  assert.equal(result.totais.tempoMedioMs, 600_000); assert.equal(result.totais.amostrasTempo, 3); assert.equal(result.totais.semTempo, 3);
  assert.equal(aggregate({ quartos: [job({ iniciadoEm: null })] }).totais.tempoMedioMs, null);
  const future = aggregate({ nowMs: Date.parse('2026-11-05T11:00:00Z'), quartos: [job()] });
  assert.equal(future.totais.semTempo, 1); assert.equal(future.totais.amostrasTempo, 0);
});
test('timestamp normalization accepts Firestore values and rejects coercion or bad timestamps', () => {
  for (const value of [false, null, 123, {}, '', 'not date', { toDate: () => { throw Error(); } }]) assert.equal(reportTimestamp(value), null);
  assert.equal(reportTimestamp({ toMillis: () => 1000 }), 1000);
  assert.equal(reportTimestamp({ toDate: () => new Date(1000) }), 1000);
  assert.equal(reportTimestamp(new Date(1000)), 1000);
});
test('amounts preserve historical zero, fallback snapshot and current payment flags', () => {
  const result = aggregate({ quartos: [job({ valor: 0, valorAplicado: 99, pago: true }), job({ valor: '4.50', valorAplicado: 99, pago: true }),
    job({ valor: null, valorAplicado: 6 }), job({ valor: '0.10' }), job({ valor: -2 }), job({ valor: 'invalid' }),
    job({ valor: true }), job({ valor: '', valorAplicado: 6 }), job({ valor: null, valorAplicado: null })] });
  assert.equal(result.totais.valorTotalCentavos, 1060); assert.equal(result.totais.valorPagoCentavos, 450);
  assert.equal(result.totais.valorPendenteCentavos, 610); assert.equal(result.totais.semValor, 5);
});
test('areas are explicitly grouped and always zero without reading room service prices', () => {
  const result = aggregate({ quartos: [job()], areas: [job({ valor: 1000, valorAplicado: 1000, servicoNome: 'private task title' })] });
  assert.equal(result.totais.registros, 2); assert.equal(result.totais.valorTotalCentavos, 600);
  assert.equal(result.totais.semValor, 0); assert.equal(result.camareiras.find(worker => worker.id === 'dayane').areas, 1);
  assert.equal(result.camareiras.find(worker => worker.id === 'dayane').quartos, 1);
  assert.ok(result.porServico.some(service => service.id === '__areas__' && service.nome === 'Áreas adicionais'));
  assert.deepEqual(result.porSuite, [{ nome: 'Suíte Gold', registros: 1, concluidos: 1 }]);
});

test('one-off tasks are separated from areas and use historical completion values', () => {
  const result=aggregate({quartos:[job()],areas:[job({tipo:'area',valor:100}),job({tipo:'avulsa',valor:25.5,valorAplicado:99}),job({tipo:'avulsa',valor:0})]});
  assert.equal(result.totais.concluidos,4);assert.equal(result.totais.valorTotalCentavos,3150);
  assert.equal(result.camareiras.find(row=>row.id==='dayane').areas,1);assert.equal(result.camareiras.find(row=>row.id==='dayane').avulsas,2);
  assert.equal(result.porServico.find(row=>row.id==='__avulsas__').concluidos,2);
  assert.equal(aggregate({areas:[job({tipo:'area'}),job({tipo:'avulsa',valor:25})],filtros:filters({tipo:'areas'})}).totais.concluidos,1);
  assert.equal(aggregate({areas:[job({tipo:'area'}),job({tipo:'avulsa',valor:25})],filtros:filters({tipo:'avulsas'})}).totais.valorTotalCentavos,2500);
  assert.equal(aggregate({areas:[job({tipo:'avulsa'})],filtros:filters({servicoId:'limpeza'})}).totais.concluidos,0);
  invalid(()=>filters({tipo:'avulsas',servicoId:'limpeza'}));
});
test('room service and source filters do not double count linked guest requests', () => {
  const records = [job({ origem: 'hospede', pedidoId: 'same-guest-order' }), job({ servicoId: 'arrumacao', servicoNome: 'Arrumação' })];
  const result = aggregate({ quartos: records, areas: [job()], filtros: filters({ servicoId: 'arrumacao' }) });
  assert.equal(result.totais.registros, 1); assert.equal(result.porServico[0].id, 'arrumacao');
  assert.equal(aggregate({ quartos: records, areas: [job()], filtros: filters({ tipo: 'areas' }) }).totais.registros, 1);
  assert.equal(aggregate({ quartos: records, areas: [job()], filtros: filters({ tipo: 'quartos' }) }).totais.registros, 2);
});
test('comparison includes inactive, selected zero rows and historical deleted owners', () => {
  const result = aggregate({ quartos: [job(), job({ camareiraId: 'old', camareiraNome: 'Antiga' })] });
  assert.equal(result.camareiras.find(worker => worker.id === 'dayane').nome, 'Dayane');
  assert.equal(result.camareiras.find(worker => worker.id === 'camila').registros, 0);
  assert.equal(result.camareiras.find(worker => worker.id === 'camila').ativo, false);
  assert.equal(result.camareiras.find(worker => worker.id === 'old').nome, 'Antiga');
  assert.equal(result.camareiras.find(worker => worker.id === 'old').ativo, false);
  const selected = aggregate({ quartos: [job()], filtros: filters({ camareiraIds: 'camila' }) });
  assert.equal(selected.camareiras.length, 1); assert.equal(selected.camareiras[0].registros, 0); assert.equal(selected.totais.registros, 0);
});
test('multiple maid selection sums selected jobs and excludes unassigned without inventing a person', () => {
  const records = [job(), job({ camareiraId: 'camila' }), job({ camareiraId: null }), job({ camareiraId: 'old', camareiraNome: 'Antiga' })];
  const result = aggregate({ quartos: records, filtros: filters({ camareiraIds: 'dayane,camila' }) });
  assert.equal(result.totais.registros, 2); assert.equal(result.camareiras.length, 2); assert.equal(result.semResponsavel, 0);
  const all = aggregate({ quartos: records });
  assert.equal(all.totais.registros, 4); assert.equal(all.semResponsavel, 1); assert.equal(all.camareiras.length, 3);
});
test('foreign/unknown selection is refused generically without leaking UID or another property', () => {
  assert.throws(() => aggregate({ quartos: [job()], filtros: filters({ camareiraIds: 'private-foreign-uid' }) }), error =>
    error.status === 400 && !error.message.includes('private-foreign-uid'));
});
test('historical service names and suite labels are not overwritten by a current catalog', () => {
  const result = aggregate({ quartos: [job({ servicoNome: 'Limpeza anterior', quartoTipo: 'Suíte Gold antiga' }), job({ servicoNome: 'Limpeza atual' })] });
  assert.equal(result.porServico.length, 2); assert.ok(result.porServico.some(service => service.nome === 'Limpeza anterior'));
  assert.ok(result.porSuite.some(suite => suite.nome === 'Suíte Gold antiga'));
});
test('DTO has no raw jobs, guest/contact/photo/secret/payment-author data', () => {
  const result = aggregate({ empresa: { nome: 'Casa', documento: 'SECRET-DOCUMENT', branding: { primaryColor: '#ABCDEF', logoDataUrl: 'https://SECRET-URL' } },
    usuarios: [{ ...users[0], cpf: 'SECRET-CPF', telefone: 'SECRET-PHONE', email: 'SECRET-EMAIL' }],
    quartos: [job({ id: 'SECRET-JOB', observacao: 'SECRET-NOTE', fotos: ['SECRET-PHOTO'], token: 'SECRET-TOKEN', pagoPor: 'SECRET-AUTHOR', hospedeCpf: 'SECRET-CPF' })] });
  assert.doesNotMatch(JSON.stringify(result), /SECRET/);
  assert.equal(result.empresa.branding.primaryColor, '#abcdef'); assert.equal(result.empresa.branding.logoDataUrl, null);
  assert.deepEqual(Object.keys(result), ['empresa', 'geradoEm', 'filtros', 'cobertura', 'totais', 'camareiras', 'porDia', 'porServico', 'porSuite', 'equipe', 'semResponsavel']);
});

// Immutable fake Firestore query with ordered document snapshots as pagination cursors.
function fakeCollection(records, queries, source, onRead = async () => {}) {
  const query = state => ({
    where: (field, operator, value) => query({ ...state, where: [...(state.where || []), [field, operator, value]] }),
    orderBy: (field, order) => query({ ...state, order: [field, order] }),
    select: (...fields) => query({ ...state, fields }), limit: value => query({ ...state, limit: value }),
    startAfter: cursor => query({ ...state, cursor }),
    async get() {
      queries.push({ source, ...state }); await onRead();
      const field = state.order[0];
      const docs = records.map((record, index) => ({ id: String(index).padStart(6, '0'), data: () => Object.fromEntries(state.fields.filter(key => key in record).map(key => [key, record[key]])) }))
        .filter(doc => state.where.every(([key, op, value]) => op === '>=' ? reportTimestamp(doc.data()[key]) >= value.getTime() : reportTimestamp(doc.data()[key]) <= value.getTime()))
        .sort((a, b) => reportTimestamp(a.data()[field]) - reportTimestamp(b.data()[field]) || a.id.localeCompare(b.id));
      const start = state.cursor ? docs.findIndex(doc => doc.id === state.cursor.id) + 1 : 0;
      const page = docs.slice(start, start + state.limit); return { docs: page, size: page.length };
    },
  });
  return query({});
}
test('date queries paginate equal timestamps by snapshot and only project allowed fields', async () => {
  const queries = [], records = Array.from({ length: 1005 }, (_, i) => job({ valor: i, telefone: 'private' }));
  const result = await readProductivityCollection(fakeCollection(records, queries, 'limpezas'), filters());
  assert.equal(result.records.length, 1005); assert.equal(result.complete, true); assert.equal(queries.length, 2);
  assert.deepEqual(queries.map(query => query.limit), [1000, 1000]); assert.equal(queries[1].cursor.id, '000999');
  assert.deepEqual(queries[0].order, ['concluidoEm', 'asc']); assert.deepEqual(queries[0].fields, [...REPORT_FIELDS]);
  assert.equal(queries[0].where.length, 2); assert.equal(queries[0].where[0][2].toISOString(), '2026-11-01T03:00:00.000Z');
  assert.equal(queries[0].where[1][2].toISOString(), '2026-12-01T02:59:59.999Z');
  assert.ok(result.records.every(record => !('telefone' in record)));
});
test('cap detects partial collection with a sentinel, while exactly the cap is complete', async () => {
  for (const count of [5, 6]) {
    const queries = [], result = await readProductivityCollection(fakeCollection(Array.from({ length: count }, () => job()), queries, 'limpezas'), filters(), { pageSize: 2, limit: 5 });
    assert.equal(result.records.length, 5); assert.equal(result.complete, count === 5); assert.deepEqual(queries.map(query => query.limit), [2, 2, 2]);
  }
});
function readerFixture(options = {}) {
  const queries = [], records = new Map(), companyCalls = [], userCalls = [], gates = new Map();
  let now = NOW, failed = false, release;
  const reader = createProductivityReportReader({ now: () => now, maxEntries: options.maxEntries || 100,
    collectionFor(tenant, collection) { return fakeCollection(records.get(`${tenant}/${collection}`) || [], queries, `${tenant}/${collection}`, async () => {
      if (gates.has(tenant)) await gates.get(tenant); if (failed) throw Error('Read unavailable');
    }); },
    async companyFor(tenant) { companyCalls.push(tenant); return { nome: tenant }; },
    async usersFor(tenant) { userCalls.push(tenant); return users; },
  });
  return { reader, queries, records, companyCalls, userCalls, advance(ms) { now += ms; }, fail(value) { failed = value; },
    hold(tenant) { gates.set(tenant, new Promise(resolve => { release = resolve; })); }, release: () => release() };
}
test('same tenant/normalized filters coalesce in-flight queries and return independent DTOs', async () => {
  const f = readerFixture(); f.records.set('casa-a/limpezas', [job()]); f.hold('casa-a');
  const a = f.reader('casa-a', { ...input, camareiraIds: 'dayane,camila' });
  const b = f.reader('casa-a', { ...input, camareiraIds: 'camila,dayane' });
  await Promise.resolve(); assert.equal(f.companyCalls.length, 1); assert.equal(f.queries.length, 2); f.release();
  const [first, second] = await Promise.all([a, b]); first.camareiras[0].nome = 'changed'; first.filtros.camareiraIds.push('foreign');
  assert.notEqual(second.camareiras[0].nome, 'changed');
  assert.equal((await f.reader('casa-a', { ...input, camareiraIds: 'camila,dayane' })).filtros.camareiraIds.length, 2);
  assert.equal(f.companyCalls.length, 1);
});
test('cache separates tenants and filters, expires at 60 seconds, and evicts oldest entries', async () => {
  const f = readerFixture({ maxEntries: 2 }); f.records.set('casa-a/limpezas', [job()]);
  assert.equal((await f.reader('casa-a', input)).totais.registros, 1);
  assert.equal((await f.reader('casa-b', input)).totais.registros, 0);
  await f.reader('casa-a', { ...input, tipo: 'areas' });
  await f.reader('casa-a', input); assert.equal(f.companyCalls.length, 4);
  f.advance(59_999); await f.reader('casa-a', input); assert.equal(f.companyCalls.length, 4);
  f.advance(1); await f.reader('casa-a', input); assert.equal(f.companyCalls.length, 5);
});
test('a failed report read is not cached as empty success and can be retried', async () => {
  const f = readerFixture(); f.fail(true); await assert.rejects(f.reader('casa-a', input));
  f.fail(false); const result = await f.reader('casa-a', input);
  assert.equal(result.totais.registros, 0); assert.equal(f.companyCalls.length, 2);
});
test('invalid input and tenant are rejected before any query; tenant query input cannot override scope', async () => {
  const f = readerFixture();
  for (const tenant of ['', '../foreign', {}, [], null]) await assert.rejects(f.reader(tenant, input), error => error.status === 400);
  await assert.rejects(f.reader('casa-a', { ...input, camareiraIds: [] }), error => error.status === 400);
  assert.equal(f.queries.length, 0);
  await f.reader('casa-a', { ...input, empresaId: 'foreign' });
  assert.ok(f.queries.every(query => query.source.startsWith('casa-a/'))); assert.deepEqual(f.userCalls, ['casa-a']);
});
test('source/service filters avoid unused collections and select the requested date index', async () => {
  const f = readerFixture(); await f.reader('casa-a', { ...input, servicoId: 'limpeza', base: 'solicitacao' });
  assert.deepEqual(f.queries.map(query => query.source), ['casa-a/limpezas']); assert.equal(f.queries[0].order[0], 'solicitadoEm');
  await f.reader('casa-a', { ...input, tipo: 'areas' }); assert.equal(f.queries.at(-1).source, 'casa-a/demandas');
  await assert.rejects(f.reader('casa-a', { ...input, tipo: 'areas', servicoId: 'limpeza' }), error => error.status === 400);
  assert.equal(f.queries.length, 2);
});
test('production cap is explicit and a partial report never claims complete coverage', async () => {
  const f = readerFixture(); f.records.set('casa-a/limpezas', Array.from({ length: REPORT_LIMIT + 1 }, () => job()));
  const result = await f.reader('casa-a', { ...input, tipo: 'quartos' });
  assert.equal(result.cobertura.completa, false); assert.equal(result.cobertura.limitePorColecao, 20_000);
  assert.deepEqual(result.cobertura.lidos, { quartos: 20_000, areas: 0 }); assert.equal(result.totais.registros, 20_000);
  assert.equal(f.queries.length, 21); assert.equal(f.queries.at(-1).limit, 1);
});
test('management route has authentication and role check before resolving tenant; no maid access', async () => {
  const route = await readFile(new URL('../src/routes/relatorios.routes.js', import.meta.url), 'utf8');
  assert.match(route, /router\.use\(authenticate, requireRole\(ROLES\.SUPER_ADMIN, ROLES\.GESTOR\), resolveTenant\)/);
  assert.doesNotMatch(route, /ROLES\.CAMAREIRA/); assert.match(route, /produtividade\(req\.empresaId, req\.query\)/);
  const index = await readFile(new URL('../src/routes/index.js', import.meta.url), 'utf8'); assert.match(index, /router\.use\('\/relatorios', relatorios\)/);
});
