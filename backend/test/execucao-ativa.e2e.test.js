/** Durable workflow recovery, execution exclusion and cancellation: local emulators only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
}
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Real Firebase is forbidden in this test');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `execution-test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ENCRYPTION_KEY: 'execution-emulator-only',
  ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1',
});
const originalFetch = globalThis.fetch;
let externalCalls = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) {
    externalCalls++;
    throw new Error('External HTTP is forbidden in this test');
  }
  return originalFetch(input, ...args);
};
const { db, auth } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');
const { prepararPedidoQuarto, iniciarPedidoQuarto, liberarPendentesDaCamareira } = await import('../src/services/limpezas.service.js');
const { iniciar: iniciarDemanda } = await import('../src/services/demandas.service.js');
const { prepararFimExecucao } = await import('../src/services/execucaoAtiva.service.js');
const { sincronizarDoArtax } = await import('../src/services/quartos.service.js');
const { marcarQuartoLivreFixture } = await import('./helpers/ocupacaoFixture.js');

test('trabalho selecionado persiste e uma camareira executa somente um serviço por vez', { timeout: 120_000 }, async t => {
  const tenants = [], users = [];
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await Promise.all(tenants.map(ref => db.recursiveDelete(ref)));
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch;
    assert.equal(externalCalls, 0);
  });
  async function signin(actor) {
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: actor.email, password: 'execution-fixture-123', returnSecureToken: true }),
    });
    assert.equal(response.status, 200); return { ...actor, token: (await response.json()).idToken };
  }
  async function actor(empresaId, name, role = 'camareira') {
    const email = `${name}-${randomUUID()}@execution.test`, user = await auth.createUser({ email, password: 'execution-fixture-123' });
    users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome: name, email, role, empresaId, ativo: true });
    return signin({ uid: user.uid, email, empresaId, role });
  }
  async function fixture() {
    const empresa = db.collection('empresas').doc(`execution-${randomUUID()}`); tenants.push(empresa);
    await empresa.set({ nome: 'Execution fixture', ativo: true });
    await empresa.collection('areas').doc('deck').set({ nome: 'Deck', ativo: true, tempoMinimoMin: 5 });
    await empresa.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 10, tempoMinimoMin: 5 });
    await empresa.collection('servicos').doc('arrumacao').set({ nome: 'Arrumação', ativo: true, valorPadrao: 10, tempoMinimoMin: 5 });
    await empresa.collection('config').doc('operacao').set({ minFotosConclusao: 1 });
    const [maid, other, manager] = await Promise.all([actor(empresa.id, 'Ana'), actor(empresa.id, 'Bia'), actor(empresa.id, 'Gestor', 'gestor')]);
    const room = async (id, fields = {}) => {
      await empresa.collection('quartos').doc(id).set({ numero: id, tipo: 'Suite', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: null, artaxId: null, ...fields });
      if (fields.artaxId != null) await marcarQuartoLivreFixture(empresa, id, fields.artaxId);
    };
    const demand = async (id, uid = maid.uid, fields = {}) => {
      const ref = empresa.collection('demandas').doc(id);
      await ref.set({ areaId: 'deck', areaNome: 'Deck', titulo: id, descricao: 'Organizar', camareiraId: uid,
        camareiraNome: 'Ana', status: 'pendente', solicitadoEm: new Date(), fotos: [], valor: 0, ...fields });
      return ref;
    };
    const cleaning = async (id, uid = maid.uid, fields = {}) => {
      await room(id, { limpezaAtivaId: id });
      const ref = empresa.collection('limpezas').doc(id);
      await ref.set({ quartoId: id, quartoNumero: id, camareiraId: uid, status: 'pendente', solicitadoEm: new Date(),
        servicoId: 'limpeza', valorAplicado: 10, fotos: [], artaxPendente: false, artaxVersao: 0, ...fields });
      return ref;
    };
    const guard = empresa.collection('execucoes_camareiras').doc(maid.uid);
    return { empresa, maid, other, manager, room, demand, cleaning, guard };
  }
  async function api(user, method, path, body, headers = {}) {
    const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const state = async user => (await api(user, 'GET', '/auth/execucao-ativa')).body;
  const pointer = (tipo, id) => ({ tipo, id });
  async function ready(ref) {
    const start = Date.now() - 360_000;
    await ref.update({ iniciadoEm: new Date(start), tempoMinimoMinAplicado: 5, conclusaoLiberadaEm: new Date(start + 300_000), fotos: [{ id: 'proof', path: 'fixture-only' }] });
  }

  for (const tipo of ['limpeza', 'demanda']) await t.test(`aceite bloqueado durante ${tipo}, gestão ainda pode enfileirar e conclusão libera novamente`, async () => {
    const f = await fixture(), ref = tipo === 'limpeza' ? await f.cleaning('current') : await f.demand('current');
    const path = `/${tipo === 'limpeza' ? 'limpezas' : 'demandas'}/current`;
    assert.equal((await api(f.maid, 'POST', path + '/iniciar', {})).status, 200);
    await ready(ref);
    await f.room('available');
    const assigned = await f.demand('assigned-next');
    const before = (await ref.get()).data(), guardBefore = (await f.guard.get()).data();
    for (const [url, body] of [['/limpezas/assumir', { quartoId: 'available' }], ['/demandas/assigned-next/assumir', {}]]) {
      const result = await api(f.maid, 'POST', url, body); assert.equal(result.status, 409, JSON.stringify(result));
      assert.equal(result.body.details?.codigo || result.body.codigo, 'EXECUCAO_JA_EM_ANDAMENTO');
    }
    const { createServicoQuartoService } = await import('../src/services/servicoQuarto.service.js');
    const guest = f.empresa.collection('pedidos_quarto').doc('guest-next');
    await guest.set({ quartoId: 'available', status: 'aguardando_aceite', servicoId: 'arrumacao', hospedagemId: 'stay', ocupacaoVersao: 'version',
      agendadoPara: new Date(), expiraEm: new Date(Date.now() + 3600000) });
    const qr = createServicoQuartoService({ identity: { verificarVinculo: async () => true } });
    await assert.rejects(qr.aceitar(f.empresa.id, guest.id, f.maid), error => error.status === 409 && error.details?.codigo === 'EXECUCAO_JA_EM_ANDAMENTO');
    assert.equal((await guest.get()).data().status, 'aguardando_aceite');
    await f.room('manager-next');
    const queued = await api(f.manager, 'POST', '/limpezas', { quartoId: 'manager-next', servicoId: 'arrumacao', camareiraId: f.maid.uid });
    assert.equal(queued.status, 201, JSON.stringify(queued)); assert.equal(queued.body.limpeza.status, 'pendente');
    assert.deepEqual((await ref.get()).data(), before); assert.deepEqual((await f.guard.get()).data(), guardBefore);
    assert.equal((await assigned.get()).data().status, 'pendente');
    assert.equal((await api(f.maid, 'POST', path + '/concluir', {})).status, 200);
    assert.equal((await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: 'available' })).status, 201);
    assert.equal((await qr.aceitar(f.empresa.id, guest.id, f.maid)).status, 'aceito');
  });

  await t.test('vários aceites pendentes preservam foco; login, logout e importação não alteram a execução', async () => {
    const f = await fixture();
    await Promise.all([f.room('artax_501', { artaxId: '501' }), f.room('next')]);
    const first = await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: 'artax_501' });
    const second = await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: 'next' });
    assert.equal(first.status, 201); assert.equal(second.status, 201);
    const focus = pointer('limpeza', first.body.limpeza.id), ref = f.empresa.collection('limpezas').doc(focus.id);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: focus });
    await f.demand('assigned'); // Management assignments never select focus.
    const pending = (await ref.get()).data(), pendingGuard = (await f.guard.get()).data();
    await api(f.maid, 'POST', '/presenca/checkout', {});
    const relogged = await signin(f.maid);
    const me = await api(relogged, 'GET', '/auth/me');
    assert.equal(me.status, 200); assert.deepEqual(me.body.atendimentoAtual, { execucao: null, trabalho: focus });
    assert.deepEqual(await state(relogged), { execucao: null, trabalho: focus });
    assert.deepEqual((await ref.get()).data(), pending); assert.deepEqual((await f.guard.get()).data(), pendingGuard);
    const started = await api(relogged, 'POST', `/limpezas/${focus.id}/iniciar`, {});
    assert.equal(started.status, 200); assert.equal(started.body.tempoMinimoMinAplicado, 5);
    await ready(ref);
    const before = (await ref.get()).data(), roomBefore = (await f.empresa.collection('quartos').doc('artax_501').get()).data();
    await sincronizarDoArtax(f.empresa.id, [{ artaxId: '501', numero: '501', statusArtax: 'clean' }]);
    const executingMe = await api(await signin(f.maid), 'GET', '/auth/me');
    assert.deepEqual(executingMe.body.atendimentoAtual, { execucao: focus, trabalho: focus });
    assert.deepEqual(await state(relogged), { execucao: focus, trabalho: focus });
    assert.deepEqual((await ref.get()).data(), before);
    const roomAfter = (await f.empresa.collection('quartos').doc('artax_501').get()).data();
    for (const field of ['statusLimpeza', 'limpezaAtivaId', 'limpezaRevisao']) assert.deepEqual(roomAfter[field], roomBefore[field]);
    assert.equal((await api(relogged, 'POST', `/limpezas/${focus.id}/concluir`, {})).status, 200);
    assert.deepEqual(await state(relogged), { execucao: null, trabalho: null });
    assert.ok((await f.guard.get()).exists, 'completion leaves a durable empty sentinel');
    assert.equal((await api(relogged, 'GET', '/limpezas/ativas')).body.length, 1);
    await api(relogged, 'POST', '/limpezas/assumir', { quartoId: 'next' });
    assert.deepEqual((await state(relogged)).trabalho, pointer('limpeza', second.body.limpeza.id));
  });

  await t.test('direcionamento administrativo entra na fila; aceite explícito escolhe uma área pendente', async () => {
    const f = await fixture();
    const assigned = await api(f.manager, 'POST', '/demandas', { areaId: 'deck', titulo: 'Organizar', descricao: 'Organizar cadeiras', camareiraId: f.maid.uid });
    assert.equal(assigned.status, 201);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    const id = assigned.body.id;
    assert.equal((await api(f.maid, 'POST', `/demandas/${id}/assumir`, {})).status, 200);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: pointer('demanda', id) });
    await f.room('room');
    assert.equal((await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: 'room' })).status, 201);
    assert.deepEqual((await state(f.maid)).trabalho, pointer('demanda', id));
    assert.equal((await api(f.manager, 'GET', '/auth/execucao-ativa')).status, 403);
    assert.deepEqual((await api(f.maid, 'GET', '/auth/execucao-ativa', undefined, { 'X-Empresa-Id': 'foreign' })).body.trabalho, pointer('demanda', id));
    await f.room('assigned-room');
    const roomTask = await api(f.manager, 'POST', '/limpezas', { quartoId: 'assigned-room' });
    assert.equal(roomTask.status, 201);
    assert.equal((await api(f.manager, 'POST', `/limpezas/${roomTask.body.limpeza.id}/atribuir`, { camareiraId: f.other.uid })).status, 200);
    assert.deepEqual(await state(f.other), { execucao: null, trabalho: null });
  });

  await t.test('inícios concorrentes de quarto e área têm somente um vencedor; outra camareira segue independente', async () => {
    const f = await fixture(), cleaning = await f.cleaning('room'), demand = await f.demand('area');
    const results = await Promise.all([
      api(f.maid, 'POST', '/limpezas/room/iniciar', {}), api(f.maid, 'POST', '/demandas/area/iniciar', {}),
    ]);
    assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
    const winner = results[0].status === 200 ? pointer('limpeza', 'room') : pointer('demanda', 'area');
    const conflict = results.find(r => r.status === 409);
    assert.equal(conflict.body.details.codigo, 'EXECUCAO_JA_EM_ANDAMENTO'); assert.deepEqual(conflict.body.details.execucao, winner);
    assert.deepEqual(await state(f.maid), { execucao: winner, trabalho: winner });
    assert.equal([(await cleaning.get()).data(), (await demand.get()).data()].filter(d => d.status === 'em_andamento').length, 1);
    await f.demand('other', f.other.uid);
    assert.equal((await api(f.other, 'POST', '/demandas/other/iniciar', {})).status, 200);
    const guardBefore = (await f.guard.get()).data();
    await db.runTransaction(async tx => { const release = await prepararFimExecucao(tx, f.empresa.id, f.maid.uid, winner, guardBefore.revisao - 1); release(); });
    assert.deepEqual((await f.guard.get()).data(), guardBefore, 'stale revision cannot release current execution');
    const pendingPath = winner.tipo === 'limpeza' ? '/demandas/area' : '/limpezas/room';
    await api(f.manager, 'POST', `${pendingPath}/cancelar`, {});
    assert.deepEqual((await state(f.maid)).execucao, winner, 'cancelling another pending task preserves running lock');
    const winnerPath = winner.tipo === 'limpeza' ? '/limpezas/room' : '/demandas/area';
    assert.equal((await api(f.manager, 'POST', `${winnerPath}/cancelar`, {})).status, 200);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    const next = await f.demand('after');
    assert.equal((await api(f.maid, 'POST', '/demandas/after/iniciar', {})).status, 200);
    assert.ok((await next.get()).data().execucaoRevisao > guardBefore.revisao);
  });

  await t.test('detalhes pendentes mostram mínimo atual sem congelar regras antes do início', async () => {
    const f = await fixture(), cleaning = await f.cleaning('preview-room'), demand = await f.demand('preview-area');
    assert.equal((await api(f.maid, 'GET', '/limpezas/ativas')).body[0].tempoMinimoMin, 5);
    assert.equal((await api(f.maid, 'GET', '/demandas/preview-area')).body.tempoMinimoMin, 5);
    await f.empresa.collection('servicos').doc('limpeza').update({ tempoMinimoMin: 7 });
    await f.empresa.collection('areas').doc('deck').update({ tempoMinimoMin: 8 });
    assert.equal((await api(f.maid, 'GET', '/limpezas/ativas')).body[0].tempoMinimoMin, 7);
    assert.equal((await api(f.maid, 'GET', '/demandas')).body.find(item => item.id === 'preview-area').tempoMinimoMin, 8);
    assert.equal(Object.hasOwn((await cleaning.get()).data(), 'tempoMinimoMin'), false);
    assert.equal(Object.hasOwn((await demand.get()).data(), 'tempoMinimoMinAplicado'), false);
    assert.equal((await api(f.maid, 'POST', '/limpezas/preview-room/iniciar', {})).body.tempoMinimoMinAplicado, 7);
    await f.empresa.collection('servicos').doc('limpeza').update({ tempoMinimoMin: 9 });
    assert.equal((await api(f.maid, 'GET', '/limpezas/ativas')).body[0].tempoMinimoMinAplicado, 7);
    await api(f.manager, 'POST', '/limpezas/preview-room/cancelar', {});
    assert.equal((await api(f.maid, 'POST', '/demandas/preview-area/iniciar', {})).body.tempoMinimoMinAplicado, 8);
    await f.empresa.collection('areas').doc('deck').update({ tempoMinimoMin: 10 });
    assert.equal((await api(f.maid, 'GET', '/demandas/preview-area')).body.tempoMinimoMinAplicado, 8);
  });

  await t.test('pedido do hóspede prepara detalhes sem iniciar e cancelamento fecha a seleção sem PMS', async () => {
    const f = await fixture();
    await f.room('guest-room', { statusLimpeza: 'limpo', artaxId: '501' });
    const pedido = f.empresa.collection('pedidos_quarto').doc('prepared');
    await pedido.set({ quartoId: 'guest-room', status: 'aceito', camareiraId: f.maid.uid, servicoId: 'arrumacao', servicoNome: 'Arrumação',
      valorAplicado: 10, solicitadoEm: new Date(), agendadoPara: new Date(Date.now() + 60_000), expiraEm: new Date(Date.now() + 3600_000) });
    await assert.rejects(prepararPedidoQuarto(f.empresa.id, pedido.id, f.maid), error => error.status === 400);
    assert.equal((await f.guard.get()).exists, false, 'upcoming scheduled work does not select focus');
    assert.equal((await f.empresa.collection('limpezas').get()).size, 0);
    await pedido.update({ agendadoPara: new Date(Date.now() - 60_000) });
    const prepared = await prepararPedidoQuarto(f.empresa.id, pedido.id, f.maid);
    assert.equal(prepared.status, 'pendente'); assert.equal(prepared.iniciadoEm, null); assert.equal(prepared.conclusaoLiberadaEm, null);
    assert.equal(prepared.artaxPendente, false); assert.equal(prepared.artaxVersao, 0);
    assert.equal(prepared.tempoMinimoMin, 5); assert.equal(prepared.pedidoQuartoId, pedido.id);
    const limpezaRef = f.empresa.collection('limpezas').doc(prepared.id), before = (await limpezaRef.get()).data();
    await prepararPedidoQuarto(f.empresa.id, pedido.id, f.maid);
    assert.deepEqual((await limpezaRef.get()).data(), before);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: pointer('limpeza', prepared.id) });
    assert.equal((await pedido.get()).data().status, 'aceito');
    assert.equal(await liberarPendentesDaCamareira(f.empresa.id, f.maid.uid), 0, 'guest first claimant is preserved on deactivation');
    for (const camareiraId of [null, f.other.uid]) assert.equal((await api(f.manager, 'POST', `/limpezas/${prepared.id}/atribuir`, { camareiraId })).status, 400);
    const cancelled = await api(f.manager, 'POST', `/servico-quarto/pedidos/${pedido.id}/cancelar`, {});
    assert.equal(cancelled.status, 200); assert.equal(cancelled.body.status, 'cancelado');
    const closed = (await limpezaRef.get()).data(); assert.equal(closed.status, 'cancelada'); assert.equal(closed.artaxPendente, false);
    const quarto = (await f.empresa.collection('quartos').doc('guest-room').get()).data();
    assert.equal(quarto.statusLimpeza, 'limpo'); assert.equal(quarto.limpezaAtivaId, null);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    assert.equal((await api(f.maid, 'POST', `/limpezas/${prepared.id}/iniciar`, {})).status, 400);
  });

  await t.test('iniciar pedido preparado e demanda ao mesmo tempo preserva somente uma execução', async () => {
    const f = await fixture();
    await f.room('guest-room', { statusLimpeza: 'limpo' }); await f.demand('area');
    const pedido = f.empresa.collection('pedidos_quarto').doc('race');
    await pedido.set({ quartoId: 'guest-room', status: 'aceito', camareiraId: f.maid.uid, servicoId: 'limpeza', servicoNome: 'Limpeza',
      valorAplicado: 10, solicitadoEm: new Date(), agendadoPara: new Date(Date.now() - 60_000), expiraEm: new Date(Date.now() + 3600_000) });
    await prepararPedidoQuarto(f.empresa.id, pedido.id, f.maid);
    const results = await Promise.allSettled([
      iniciarPedidoQuarto(f.empresa.id, pedido.id, f.maid), iniciarDemanda(f.empresa.id, 'area', f.maid),
    ]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const rejected = results.find(result => result.status === 'rejected');
    assert.equal(rejected.reason.status, 409); assert.equal(rejected.reason.details.codigo, 'EXECUCAO_JA_EM_ANDAMENTO');
    const cleaning = (await f.empresa.collection('limpezas').doc('pedido_race').get()).data();
    assert.equal([(await f.empresa.collection('demandas').doc('area').get()).data(), cleaning].filter(item => item.status === 'em_andamento').length, 1);
    assert.equal((await pedido.get()).data().status, cleaning.status === 'em_andamento' ? 'em_atendimento' : 'aceito');
  });

  await t.test('legado sem sentinela é recuperado sem gravação; execução antiga bloqueia inclusive pedido do hóspede', async () => {
    const f = await fixture();
    await f.cleaning('old-pending', f.maid.uid, { solicitadoEm: new Date(Date.now() - 60_000) });
    await f.demand('new-pending');
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: pointer('limpeza', 'old-pending') });
    assert.equal((await f.guard.get()).exists, false);
    const running = await f.demand('legacy-running', f.maid.uid, { status: 'em_andamento', iniciadoEm: new Date(Date.now() - 30_000) });
    assert.deepEqual((await state(f.maid)).execucao, pointer('demanda', 'legacy-running'));
    assert.equal((await api(f.maid, 'POST', '/limpezas/old-pending/iniciar', {})).status, 409);
    await f.room('guest', { statusLimpeza: 'limpo' });
    const pedido = f.empresa.collection('pedidos_quarto').doc('guest');
    await pedido.set({ quartoId: 'guest', status: 'aceito', camareiraId: f.maid.uid, servicoId: 'limpeza', servicoNome: 'Limpeza',
      valorAplicado: 10, solicitadoEm: new Date(), agendadoPara: new Date(Date.now() - 60_000), expiraEm: new Date(Date.now() + 60_000) });
    await assert.rejects(iniciarPedidoQuarto(f.empresa.id, 'guest', f.maid), error => error.status === 409 && error.details.codigo === 'EXECUCAO_JA_EM_ANDAMENTO');
    assert.equal((await f.empresa.collection('limpezas').doc('pedido_guest').get()).exists, false);
    await api(f.manager, 'POST', '/demandas/legacy-running/cancelar', {});
    assert.equal((await running.get()).data().status, 'cancelada');
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    const started = await iniciarPedidoQuarto(f.empresa.id, 'guest', f.maid);
    assert.equal(started.status, 'em_andamento'); assert.equal(started.tempoMinimoMinAplicado, 5);
    assert.deepEqual((await state(f.maid)).trabalho, pointer('limpeza', 'pedido_guest'));
  });

  await t.test('cancelar outra tarefa legada da fila preserva o foco anterior', async () => {
    const f = await fixture();
    await f.cleaning('selected', f.maid.uid, { solicitadoEm: new Date(Date.now() - 60_000) });
    await f.demand('queued');
    const foco = pointer('limpeza', 'selected');
    assert.deepEqual((await state(f.maid)).trabalho, foco);
    assert.equal((await f.guard.get()).exists, false);
    assert.equal((await api(f.manager, 'POST', '/demandas/queued/cancelar', {})).status, 200);
    assert.deepEqual((await state(f.maid)).trabalho, foco);
    assert.equal((await api(f.manager, 'POST', '/limpezas/selected/cancelar', {})).status, 200);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
  });

  await t.test('duas execuções legadas são preservadas e resolvidas uma por vez sem iniciar uma terceira', async () => {
    const f = await fixture();
    await f.cleaning('first', f.maid.uid, { status: 'em_andamento', iniciadoEm: new Date(Date.now() - 60_000) });
    await f.demand('second', f.maid.uid, { status: 'em_andamento', iniciadoEm: new Date(Date.now() - 30_000) });
    await f.cleaning('queued');
    assert.deepEqual((await state(f.maid)).execucao, pointer('limpeza', 'first'));
    assert.equal((await f.guard.get()).exists, false);
    assert.equal((await api(f.maid, 'POST', '/limpezas/queued/iniciar', {})).status, 409);
    assert.equal((await api(f.manager, 'POST', '/limpezas/first/cancelar', {})).status, 200);
    assert.deepEqual(await state(f.maid), { execucao: pointer('demanda', 'second'), trabalho: pointer('demanda', 'second') });
    assert.equal((await api(f.maid, 'POST', '/limpezas/queued/iniciar', {})).status, 409);
    assert.equal((await api(f.manager, 'POST', '/demandas/second/cancelar', {})).status, 200);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
  });

  for (const tipo of ['limpeza', 'demanda']) await t.test(`Ajuda solicita e recusa cancelamento de ${tipo} sem encerrar ou expor o motivo`, async () => {
    const f = await fixture(), ref = tipo === 'limpeza' ? await f.cleaning('help') : await f.demand('help');
    const path = `/${tipo === 'limpeza' ? 'limpezas' : 'demandas'}/help`;
    assert.equal((await api(f.maid, 'POST', `${path}/iniciar`, {})).status, 200);
    const before = (await ref.get()).data(), guardBefore = (await f.guard.get()).data();
    for (const motivo of ['', ' '.repeat(3), 'x'.repeat(1001), {}, null]) assert.equal((await api(f.maid, 'POST', `${path}/solicitar-cancelamento`, { motivo })).status, 400);
    assert.equal((await api(f.other, 'POST', `${path}/solicitar-cancelamento`, { motivo: 'alheio' })).status, 403);
    assert.equal((await api(f.manager, 'POST', `${path}/solicitar-cancelamento`, { motivo: 'gestor' })).status, 403);
    const requested = await api(f.maid, 'POST', `${path}/solicitar-cancelamento`, { motivo: '  Preciso de apoio  ' });
    assert.equal(requested.status, 200); assert.equal(requested.body.status, 'em_andamento');
    assert.equal(requested.body.pedidoCancelamento.motivo, 'Preciso de apoio'); assert.equal(requested.body.pedidoCancelamento.status, 'pendente');
    const duplicate = await api(f.maid, 'POST', `${path}/solicitar-cancelamento`, { motivo: 'Outro motivo' });
    assert.deepEqual(duplicate.body.pedidoCancelamento, requested.body.pedidoCancelamento);
    assert.deepEqual((await f.guard.get()).data(), guardBefore);
    const { pedidoCancelamento: _request, ...unchanged } = (await ref.get()).data(); assert.deepEqual(unchanged, before);
    if (tipo === 'demanda') assert.equal(Object.hasOwn((await api(f.other, 'GET', path)).body, 'pedidoCancelamento'), false);
    else {
      const shared = (await api(f.other, 'GET', '/quartos')).body.find(q => q.id === 'help');
      assert.equal(Object.hasOwn(shared.limpezaAtiva, 'pedidoCancelamento'), false);
      assert.deepEqual((await api(f.other, 'GET', '/limpezas/ativas')).body, []);
    }
    assert.equal((await api(f.maid, 'POST', `${path}/recusar-cancelamento`, {})).status, 403);
    const refused = await api(f.manager, 'POST', `${path}/recusar-cancelamento`, {});
    assert.equal(refused.body.pedidoCancelamento.status, 'recusado'); assert.equal(refused.body.status, 'em_andamento');
    assert.deepEqual((await state(f.maid)).execucao, pointer(tipo, 'help'));
    await api(f.maid, 'POST', `${path}/solicitar-cancelamento`, { motivo: 'Novo pedido' });
    await ready(ref);
    const done = await api(f.maid, 'POST', `${path}/concluir`, {});
    assert.equal(done.status, 200); assert.equal(done.body.pedidoCancelamento.status, 'resolvido');
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    assert.equal((await api(f.maid, 'POST', `${path}/solicitar-cancelamento`, { motivo: 'encerrado' })).status, 400);
    const pendingRef = tipo === 'limpeza' ? await f.cleaning('approval') : await f.demand('approval');
    const pendingPath = path.replace('/help', '/approval');
    await api(f.maid, 'POST', `${pendingPath}/solicitar-cancelamento`, { motivo: 'Aprovar' });
    const approved = await api(f.manager, 'POST', `${pendingPath}/cancelar`, {});
    assert.equal(approved.status, 200); assert.equal(approved.body.pedidoCancelamento.status, 'aprovado');
    assert.equal((await pendingRef.get()).data().status, 'cancelada');
  });
});
