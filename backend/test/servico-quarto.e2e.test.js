/** Guest orders use isolated emulator fixtures, fake identity and zero external HTTP. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, createHash } from 'node:crypto';
import express from 'express';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(localhost|127\.0\.0\.1):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Real Firebase projects are forbidden');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: project, client_email: `room-service@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }), JOBS_ENABLED: 'false', ENCRYPTION_KEY: 'room-service-emulator', WHATSAPP_DRIVER: 'console' });
const originalFetch = globalThis.fetch;
let externalCalls = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) { externalCalls++; throw new Error('External HTTP forbidden'); }
  return originalFetch(input, ...args);
};
const { auth, db } = await import('../src/config/firebase.js');
const { createServicoQuartoService } = await import('../src/services/servicoQuarto.service.js');
const { createServicoQuartoRouter } = await import('../src/routes/servicoQuarto.routes.js');
const { createPublicoRouter } = await import('../src/routes/publico.routes.js');
const { createLimpezasRouter } = await import('../src/routes/limpezas.routes.js');
const { default: servicosRouter } = await import('../src/routes/servicos.routes.js');
const { default: financeiroRouter } = await import('../src/routes/financeiro.routes.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');
const { horaLocal } = await import('../src/services/servicoQuarto.validation.js');

test('guest scheduled services preserve occupancy, first acceptance and historical execution', { timeout: 120_000 }, async t => {
  const suffix = randomUUID(), empresaId = `guest-${suffix}`, outraId = `guest-other-${suffix}`;
  const empresa = db.collection('empresas').doc(empresaId), outra = db.collection('empresas').doc(outraId);
  const users = [], qrTokens = [];
  const day = horaLocal(new Date(Date.now() - 2 * 86_400_000)).slice(0, 10);
  let clock = new Date(`${day}T08:40:00-03:00`).getTime(), stay = 'opaque-stay-1', version = 'opaque-version-1', currentStay = true, identityUnavailable = false;
  let checks = 0, server, onVinculo;
  const identity = {
    async verificarHospedagem({ identificador, modo }) {
      if (identityUnavailable) throw Object.assign(new Error('REMOTE SECRET BODY'), { status: 503 });
      if ((modo === 'telefone' && identificador !== '+55 11 96666-7777') || (modo === 'email' && identificador !== 'guest@example.com')) throw Object.assign(new Error('PRIVATE CONTACT'), { status: 403 });
      return { hospedagemId: stay, ocupacaoVersao: version, checkoutEm: new Date(Date.now() + 3 * 86_400_000).toISOString() };
    },
    async verificarVinculo({ hospedagemId, ocupacaoVersao }) { checks++; if (onVinculo) await onVinculo(); if (identityUnavailable) throw new Error('PRIVATE BOOKING'); return currentStay && hospedagemId === stay && ocupacaoVersao === version; },
  };
  const service = createServicoQuartoService({ identity, now: () => clock });
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([db.recursiveDelete(empresa), db.recursiveDelete(outra)]);
    await Promise.all(qrTokens.map(token => db.collection('qrcodes').doc(token).delete()));
    await Promise.all(users.map(async user => { await auth.deleteUser(user.uid); await db.collection('usuarios').doc(user.uid).delete(); }));
    globalThis.fetch = originalFetch;
    assert.equal(externalCalls, 0);
  });
  await Promise.all([empresa.set({ ativo: true, nome: 'Guest QA' }), outra.set({ ativo: true, nome: 'Other QA' })]);
  async function user(role, tenant = empresaId) {
    const email = `${role}-${randomUUID()}@guest.test`, password = 'guest-fixture-123';
    const created = await auth.createUser({ email, password });
    const result = { uid: created.uid, role, empresaId: tenant }; users.push(result);
    await auth.setCustomUserClaims(created.uid, { role, empresaId: tenant });
    await db.collection('usuarios').doc(created.uid).set({ nome: `QA ${role}`, role, empresaId: tenant, ativo: true, email, telefone: null });
    const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
    assert.equal(login.status, 200); result.token = (await login.json()).idToken; return result;
  }
  const gestor = await user('gestor'), camA = await user('camareira'), camB = await user('camareira'), foreign = await user('gestor', outraId);
  async function room(id) {
    const token = `guest-qr-${id}-${suffix}`; qrTokens.push(token);
    await Promise.all([empresa.collection('quartos').doc(id).set({ numero: id, tipo: 'Suite', ativo: true, artaxId: null, qrToken: token, limpezaAtivaId: null, statusLimpeza: 'limpo', limpezaRevisao: 0 }), db.collection('qrcodes').doc(token).set({ empresaId, quartoId: id })]);
    return token;
  }
  const qr = await room('101'), otherQr = await room('102');
  const app = express(); app.use(express.json());
  app.use('/api/publico', createPublicoRouter(service)); app.use('/api/servico-quarto', createServicoQuartoRouter(service));
  app.use('/api/limpezas', createLimpezasRouter(service)); app.use('/api/servicos', servicosRouter); app.use('/api/financeiro', financeiroRouter); app.use(errorHandler);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(path, { method = 'GET', body, user: actor = gestor, bearer, headers = {} } = {}) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(actor ? { Authorization: `Bearer ${actor.token}` } : {}), ...(bearer ? { Authorization: `Bearer ${bearer}` } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const pub = `/publico/quarto/${qr}`;
  let grant, first, second, third, owner, loser, execution;
  const firstKey = randomUUID();
  const request = (time, key = randomUUID(), servicoId = 'arrumacao') => api(`${pub}/pedidos`, { method: 'POST', user: null, bearer: grant, body: { servicoId, agendadoPara: `${day}T${time}`, idempotencyKey: key, observacao: 'Troca extra' } });

  await t.test('public metadata hides catalog and old anonymous POST is gone', async () => {
    const info = await api(pub, { user: null }); assert.equal(info.status, 200);
    assert.equal(info.body.servicoQuarto.habilitado, false); assert.equal(info.body.servicos, undefined); assert.equal(info.body.limpezaAtiva, undefined);
    assert.equal((await api(`${pub}/solicitar-limpeza`, { user: null, method: 'POST' })).status, 410);
    assert.equal((await api(`${pub}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } })).status, 403);
    assert.equal((await empresa.collection('limpezas').get()).size, 0);
  });
  await t.test('management config and catalog release require proper tenant and role', async () => {
    assert.equal((await api('/servico-quarto/config', { user: null })).status, 401);
    assert.equal((await api('/servico-quarto/config', { user: camA })).status, 403);
    assert.equal((await api('/servico-quarto/avisos', { user: null })).status, 401);
    assert.equal((await api('/servico-quarto/avisos', { user: camA })).status, 403);
    assert.equal((await api('/servico-quarto/avisos')).status, 200);
    assert.equal((await api('/servico-quarto/config', { method: 'PUT', body: { identificacaoModo: 'cpf' } })).status, 400);
    const saved = await api('/servico-quarto/config', { method: 'PUT', body: { habilitado: true, agenda: { antecedenciaMin: 0 } } });
    assert.equal(saved.status, 200); assert.equal(saved.body.lembreteAntecedenciaMin, 15); assert.equal(saved.body.identificacaoModo, 'telefone');
    const defaults = await api('/servicos'); assert.ok(defaults.body.every(item => item.liberadoHospede === false));
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { liberadoHospede: true, valorPadrao: 12.5, valoresPorTipo: { Suite: 15 } } })).status, 200);
  });
  await t.test('verified session is hashed, short lived, room scoped and excludes PII and price', async () => {
    const match = await api(`${pub}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } });
    assert.equal(match.status, 200, JSON.stringify(match.body)); grant = match.body.sessao;
    assert.match(grant, /^[A-Za-z0-9_-]{43}$/); assert.deepEqual(match.body.servicos.map(item => item.id), ['arrumacao']);
    assert.equal(new Date(match.body.limiteAgendamentoEm).toISOString(), match.body.limiteAgendamentoEm);
    assert.ok(Date.parse(match.body.limiteAgendamentoEm) > Date.parse(match.body.expiraEm));
    assert.deepEqual(Object.keys(match.body.servicos[0]).sort(), ['descricao', 'id', 'nome']);
    const docs = await empresa.collection('hospede_sessoes').get(); assert.equal(docs.size, 1);
    assert.equal(docs.docs[0].id, createHash('sha256').update(grant).digest('hex'));
    assert.equal(JSON.stringify(docs.docs[0].data()).includes('96666'), false);
    assert.equal((await api(`${pub}/pedidos`, { user: null })).status, 401);
    assert.equal((await api(`/publico/quarto/${otherQr}/pedidos`, { user: null, bearer: grant })).status, 401);
    assert.equal((await request('09:00', randomUUID(), 'limpeza')).status, 400);
    assert.equal((await request('09:07')).status, 400);
  });
  await t.test('orders are idempotent, capped atomically and do not dirty rooms or create cleanings', async () => {
    const key = firstKey, created = await request('09:00', key); assert.equal(created.status, 201, JSON.stringify(created.body)); first = created.body.pedido;
    assert.equal(first.agendadoParaISO, `${day}T12:00:00.000Z`); assert.equal(first.agendadoPara, first.agendadoParaISO);
    for (const field of ['valorAplicado', 'hospedagemId', 'ocupacaoVersao', 'camareiraId', 'fingerprint']) assert.equal(first[field], undefined);
    assert.equal((await request('09:00', key)).status, 200); assert.equal((await request('09:30', key)).status, 409);
    assert.equal((await request('09:00')).status, 409);
    second = (await request('09:30')).body.pedido; third = (await request('10:00')).body.pedido;
    assert.equal((await request('10:30')).status, 409);
    const q = (await empresa.collection('quartos').doc('101').get()).data(); assert.equal(q.statusLimpeza, 'limpo'); assert.equal(q.limpezaAtivaId, null);
    assert.equal((await empresa.collection('limpezas').get()).size, 0);
    assert.ok((await empresa.collection('pedidos_quarto').doc(first.id).get()).data().proximaExpiracaoEm);
  });
  await t.test('first simultaneous acceptance wins, repeats safely, and cannot be forged across tenants', async () => {
    const futureRefs = Array.from({ length: 205 }, (_, index) => empresa.collection('pedidos_quarto').doc(`aaa-future-${index}`));
    const seed = db.batch(); for (const ref of futureRefs) seed.set(ref, { status: 'aguardando_aceite', agendadoPara: new Date(clock + 86_400_000), filaAgendadoPara: new Date(clock + 86_400_000), filaCamareiraId: null, expiraEm: new Date(Date.now() + 86_400_000) }); await seed.commit();
    assert.deepEqual((await api('/servico-quarto/fila', { user: camA })).body.itens, [], 'future orders are hidden from the maid queue');
    const before = checks;
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/aceitar`, { method: 'POST', user: camA })).status, 400);
    clock = new Date(`${day}T08:44:59.999-03:00`).getTime();
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/aceitar`, { method: 'POST', user: camA })).status, 400);
    assert.equal(checks, before, 'accept before release must not consult occupancy');
    assert.equal((await empresa.collection('pedidos_quarto').doc(first.id).get()).data().camareiraId, null);
    clock = new Date(`${day}T08:45:00-03:00`).getTime();
    const ready = await api('/servico-quarto/fila', { user: camA }); assert.deepEqual(ready.body.itens.map(item => item.id), [first.id]);
    assert.equal(ready.body.parcial, false, '205 future orders do not consume the current queue limit');
    assert.equal(ready.body.itens[0].podeAceitar, true); assert.equal(ready.body.itens[0].aceiteLiberadoEmISO, `${day}T11:45:00.000Z`);
    onVinculo = async () => { onVinculo = null; await empresa.collection('config').doc('servico_quarto').update({ aceiteAntecedenciaMin: 5 }); };
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/aceitar`, { method: 'POST', user: camA })).status, 400, 'transaction rechecks config changed during occupancy verification');
    assert.equal((await empresa.collection('pedidos_quarto').doc(first.id).get()).data().camareiraId, null);
    await api('/servico-quarto/config', { method: 'PUT', body: { aceiteAntecedenciaMin: 15 } });
    const accepted = await Promise.all([camA, camB].map(actor => api(`/servico-quarto/pedidos/${first.id}/aceitar`, { method: 'POST', user: actor, body: { camareiraId: 'forged' } })));
    assert.deepEqual(accepted.map(result => result.status).sort(), [200, 409]);
    owner = accepted[0].status === 200 ? camA : camB; loser = owner === camA ? camB : camA;
    const repeated = await api(`/servico-quarto/pedidos/${first.id}/aceitar`, { method: 'POST', user: owner });
    assert.equal(repeated.status, 200); assert.equal(repeated.body.camareiraId, owner.uid); assert.ok(repeated.body.proximoLembreteEm);
    assert.equal(repeated.body.lembreteAppEm, null); assert.equal(repeated.body.lembreteStatus, 'pendente');
    assert.equal(repeated.body.filaAgendadoPara, null); assert.equal(repeated.body.filaCamareiraId, owner.uid);
    assert.deepEqual((await api('/servico-quarto/fila', { user: owner })).body.itens.map(item => item.id), [first.id]);
    assert.deepEqual((await api('/servico-quarto/fila', { user: loser })).body.itens, []);
    const remove = db.batch(); for (const ref of futureRefs) remove.delete(ref); await remove.commit();
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/iniciar`, { method: 'POST', user: loser })).status, 403);
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/cancelar`, { method: 'POST', user: foreign, headers: { 'X-Empresa-Id': empresaId } })).status, 404);
    assert.equal((await empresa.collection('limpezas').get()).size, 0);
    const beforeStart = checks; assert.equal((await api(`/servico-quarto/pedidos/${first.id}/iniciar`, { method: 'POST', user: owner })).status, 400); assert.equal(checks, beforeStart, 'early start must not consult occupancy');
    assert.equal((await api(`/servico-quarto/pedidos/${first.id}/preparar`, { method: 'POST', user: owner })).status, 400);
    assert.equal((await empresa.collection('limpezas').get()).size, 0, 'future accepted work is not selected or prepared');
  });
  await t.test('active profile and current occupancy are checked without any shift requirement', async () => {
    await api('/servico-quarto/config', { method: 'PUT', body: { aceiteAntecedenciaMin: 60 } });
    await db.collection('usuarios').doc(loser.uid).update({ ativo: false });
    const before = checks; assert.equal((await api(`/servico-quarto/pedidos/${second.id}/aceitar`, { method: 'POST', user: loser })).status, 403); assert.equal(checks, before);
    await db.collection('usuarios').doc(loser.uid).update({ ativo: true });
    await empresa.collection('presenca').doc(loser.uid).set({ disponivel: false });
    currentStay = false;
    assert.equal((await api(`/servico-quarto/pedidos/${second.id}/aceitar`, { method: 'POST', user: loser })).status, 403);
    assert.equal((await empresa.collection('pedidos_quarto').doc(second.id).get()).data().status, 'aguardando_aceite');
    currentStay = true; identityUnavailable = true;
    const failed = await request('11:00'); assert.equal(failed.status, 503); assert.equal(JSON.stringify(failed.body).includes('PRIVATE'), false);
    assert.equal((await empresa.collection('hospede_sessoes').get()).size, 1, 'transient provider failure must preserve grant'); identityUnavailable = false;
    await api('/servico-quarto/config', { method: 'PUT', body: { aceiteAntecedenciaMin: 15 } });
  });
  await t.test('at schedule start fixes accepted owner, one execution and historical snapshot', async () => {
    await api('/servicos/arrumacao', { method: 'PATCH', body: { nome: 'Novo nome', valorPadrao: 90, valoresPorTipo: { Suite: 99 } } });
    clock = new Date(`${day}T09:01:00-03:00`).getTime();
    const prepared = await api(`/servico-quarto/pedidos/${first.id}/preparar`, { method: 'POST', user: owner });
    assert.equal(prepared.status, 200, JSON.stringify(prepared.body));
    assert.equal(prepared.body.limpeza.status, 'pendente'); assert.equal(prepared.body.pedido.status, 'aceito');
    assert.equal(prepared.body.limpeza.iniciadoEm, null); assert.equal(prepared.body.limpeza.artaxPendente, false);
    assert.equal(prepared.body.limpeza.artaxVersao, 0);
    const preparedAgain = await api(`/servico-quarto/pedidos/${first.id}/preparar`, { method: 'POST', user: owner });
    assert.equal(preparedAgain.body.limpeza.id, prepared.body.limpeza.id);
    assert.equal((await empresa.collection('quartos').doc('101').get()).data().statusLimpeza, 'limpo');
    assert.equal((await api(`/limpezas/${prepared.body.limpeza.id}/atribuir`, { method: 'POST', body: { camareiraId: loser.uid } })).status, 400);
    currentStay = false;
    assert.equal((await api(`/limpezas/${prepared.body.limpeza.id}/iniciar`, { method: 'POST', user: owner })).status, 403, 'details do not bypass current occupancy validation');
    assert.equal((await empresa.collection('limpezas').doc(prepared.body.limpeza.id).get()).data().status, 'pendente');
    currentStay = true;
    const started = await api(`/limpezas/${prepared.body.limpeza.id}/iniciar`, { method: 'POST', user: owner });
    assert.equal(started.status, 200, JSON.stringify(started.body)); execution = started.body;
    assert.equal(execution.status, 'em_andamento'); assert.equal(execution.camareiraId, owner.uid); assert.equal(execution.valorAplicado, 15); assert.equal(execution.servicoNome, 'Arrumação');
    const executingRequest = (await empresa.collection('pedidos_quarto').doc(first.id).get()).data();
    assert.equal(executingRequest.proximoLembreteEm, null); assert.equal(executingRequest.proximaExpiracaoEm, null);
    assert.equal(executingRequest.filaCamareiraId, null); assert.equal(executingRequest.filaAgendadoPara, null);
    const again = await api(`/servico-quarto/pedidos/${first.id}/iniciar`, { method: 'POST', user: owner }); assert.equal(again.body.limpeza.id, execution.id);
    assert.equal((await empresa.collection('limpezas').get()).size, 1);
    assert.equal((await api(`/limpezas/${execution.id}/concluir`, { method: 'POST', user: owner })).status, 400, 'maid photo evidence remains mandatory');
    assert.equal((await api(`/limpezas/${execution.id}/concluir`, { method: 'POST' })).body.valor, 15);
    assert.equal((await empresa.collection('pedidos_quarto').doc(first.id).get()).data().status, 'concluido');
    assert.equal((await api('/financeiro/lancamentos')).body.find(item => item.id === execution.id).valor, 15);
  });
  await t.test('pending cancellation clears pointers and new stay expires queued old orders', async () => {
    const cancelled = await api(`/servico-quarto/pedidos/${second.id}/cancelar`, { method: 'POST' }); assert.equal(cancelled.status, 200); assert.equal(cancelled.body.proximaExpiracaoEm, null);
    assert.equal((await api(`${pub}/pedidos`, { user: null, bearer: grant })).status, 401, 'old grant expired');
    const renewed = await api(`${pub}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } }); assert.equal(renewed.status, 200);
    const oldGrant = renewed.body.sessao;
    version = 'opaque-version-2'; // Same booking/stay, different verified holder.
    const match = await api(`${pub}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } }); assert.equal(match.status, 200); grant = match.body.sessao;
    assert.deepEqual(match.body.pedidos.itens, [], 'new stay cannot read old stay orders');
    assert.equal((await api(`${pub}/pedidos`, { user: null, bearer: oldGrant })).status, 403, 'old holder grant is rejected even before session expiry');
    const created = await request('10:00', firstKey); assert.equal(created.status, 201, JSON.stringify(created.body)); assert.notEqual(created.body.pedido.id, first.id);
    const old = (await empresa.collection('pedidos_quarto').doc(third.id).get()).data(); assert.equal(old.status, 'expirado'); assert.equal(old.proximaExpiracaoEm, null); assert.equal(old.proximoLembreteEm, null);
    clock = new Date(`${day}T09:45:00-03:00`).getTime();
    const accepted = await api(`/servico-quarto/pedidos/${created.body.pedido.id}/aceitar`, { method: 'POST', user: owner }); assert.equal(accepted.status, 200);
    clock = new Date(`${day}T10:01:00-03:00`).getTime();
    const started = await api(`/servico-quarto/pedidos/${created.body.pedido.id}/iniciar`, { method: 'POST', user: owner }); assert.equal(started.status, 200);
    const cancel = await api(`/servico-quarto/pedidos/${created.body.pedido.id}/cancelar`, { method: 'POST' }); assert.equal(cancel.status, 200); assert.equal(cancel.body.status, 'cancelado');
    assert.equal((await empresa.collection('limpezas').doc(started.body.limpeza.id).get()).data().status, 'cancelada');
  });
  await t.test('suite remuneration is snapshotted at guest scheduling and never exposed publicly', async () => {
    const table = { standard_gold: 3, gold_master: 4.5, presidencial: 6, bangalo_colonial: 9 };
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { precificacao: 'tipo_suite', valoresPorSuite: table, tempoMinimoMin: 0 } })).status, 200);
    const token = await room('suite-price');
    await empresa.collection('quartos').doc('suite-price').update({ tipo: 'Suíte Gold Master | Casal | Pousada Casa Zanotto' });
    const path = `/publico/quarto/${token}`;
    const verified = await api(`${path}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } });
    assert.equal(verified.status, 200, JSON.stringify(verified.body));
    assert.deepEqual(Object.keys(verified.body.servicos[0]).sort(), ['descricao', 'id', 'nome']);
    const scheduled = await api(`${path}/pedidos`, { method: 'POST', user: null, bearer: verified.body.sessao,
      body: { servicoId: 'arrumacao', agendadoPara: `${day}T11:00`, idempotencyKey: randomUUID() } });
    assert.equal(scheduled.status, 201, JSON.stringify(scheduled.body));
    const pedido = scheduled.body.pedido;
    assert.equal(pedido.valorAplicado, undefined); assert.equal(pedido.valoresPorSuite, undefined);
    assert.equal((await empresa.collection('pedidos_quarto').doc(pedido.id).get()).data().valorAplicado, 4.5);

    const invalidToken = await room('suite-price-unknown');
    await empresa.collection('quartos').doc('suite-price-unknown').update({ tipo: 'Suíte Gold Deluxe | Casal' });
    const invalidPath = `/publico/quarto/${invalidToken}`;
    const validSession = await api(`${invalidPath}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } });
    assert.equal(validSession.status, 200);
    const before = (await empresa.collection('pedidos_quarto').get()).size;
    const unknown = await api(`${invalidPath}/pedidos`, { method: 'POST', user: null, bearer: validSession.body.sessao,
      body: { servicoId: 'arrumacao', agendadoPara: `${day}T11:00`, idempotencyKey: randomUUID() } });
    assert.equal(unknown.status, 400, JSON.stringify(unknown.body));
    assert.equal(unknown.body.details.codigo, 'TIPO_SUITE_NAO_RECONHECIDO');
    assert.equal((await empresa.collection('pedidos_quarto').get()).size, before);

    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { valoresPorSuite: { ...table, gold_master: 88 } } })).status, 200);
    clock = new Date(`${day}T10:45:00-03:00`).getTime();
    assert.equal((await api(`/servico-quarto/pedidos/${pedido.id}/aceitar`, { method: 'POST', user: owner })).status, 200);
    clock = new Date(`${day}T11:01:00-03:00`).getTime();
    const started = await api(`/servico-quarto/pedidos/${pedido.id}/iniciar`, { method: 'POST', user: owner });
    assert.equal(started.status, 200, JSON.stringify(started.body));
    assert.equal(started.body.limpeza.valorAplicado, 4.5);
    assert.equal((await api(`/limpezas/${started.body.limpeza.id}/concluir`, { method: 'POST' })).body.valor, 4.5);
    assert.equal(externalCalls, 0);
  });
  await t.test('queue and inactive property preserve role and tenant boundaries', async () => {
    assert.equal((await api('/servico-quarto/fila')).status, 403);
    assert.equal((await api('/servico-quarto/pedidos', { user: camA })).status, 403);
    assert.deepEqual((await api('/servico-quarto/pedidos', { user: foreign })).body.itens, []);
    assert.deepEqual((await api('/servico-quarto/avisos', { user: foreign })).body.itens, []);
    assert.ok((await api('/servico-quarto/fila', { user: camA })).body.itens.every(pedido => pedido.status === 'aguardando_aceite' || pedido.camareiraId === camA.uid));
    const before = (await empresa.collection('quartos').doc('101').get()).data().qrToken; assert.equal(before, qr);
    const match = await api(`${pub}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: '+55 11 96666-7777' } }); assert.equal(match.status, 200);
    const regenerated = `guest-new-qr-${suffix}`; qrTokens.push(regenerated);
    await Promise.all([empresa.collection('quartos').doc('101').update({ qrToken: regenerated }), db.collection('qrcodes').doc(qr).delete(), db.collection('qrcodes').doc(regenerated).set({ empresaId, quartoId: '101' })]);
    assert.equal((await api(`${pub}/pedidos`, { user: null, bearer: match.body.sessao })).status, 404);
    assert.equal((await api(`/publico/quarto/${regenerated}/pedidos`, { user: null, bearer: match.body.sessao })).status, 401, 'new QR must not accept an old QR grant');
    assert.equal((await api(`/publico/quarto/${otherQr}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: 'invalid' } })).status, 403);
    for (let i = 0; i < 4; i++) assert.equal((await api(`/publico/quarto/${otherQr}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: 'invalid' } })).status, 403);
    assert.equal((await api(`/publico/quarto/${otherQr}/validar-hospedagem`, { user: null, method: 'POST', body: { identificador: 'invalid' } })).status, 429);
    await empresa.update({ ativo: false }); assert.equal((await api(pub, { user: null })).status, 404); assert.equal((await api('/servico-quarto/config')).status, 403);
    assert.equal(externalCalls, 0);
  });
});
