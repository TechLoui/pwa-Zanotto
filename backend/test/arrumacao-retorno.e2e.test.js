/** Real API + isolated Firebase; all PMS/WhatsApp/push transports forbidden. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import express from 'express';
for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[name] || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-zanotto-push'; assert(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: project, client_email: `tidy@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  PUSH_JOBS_ENABLED: 'false', JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ENCRYPTION_KEY: 'tidying-emulator-only' });
const originalFetch = globalThis.fetch; let external = 0;
globalThis.fetch = (url, options) => { if (!['127.0.0.1', 'localhost'].includes(new URL(url).hostname)) { external++; throw Error('No external transport'); } return originalFetch(url, options); };
const { db, auth } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');
const jobs = await import('../src/services/limpezas.service.js');
const reviews = await import('../src/services/cancelamentosDirecionados.service.js');
const { listar: rooms } = await import('../src/services/quartos.service.js');
const { createServicoQuartoService } = await import('../src/services/servicoQuarto.service.js');
const { idRetornoArrumacao } = await import('../src/services/retornoArrumacao.js');
const { createLimpezasRouter } = await import('../src/routes/limpezas.routes.js');
const { errorHandler } = await import('../src/middlewares/errorHandler.js');

test('tidying cancellations preserve the outstanding request and the historical attempt', { timeout: 120000 }, async t => {
  const company = db.collection('empresas').doc('tidy-' + randomUUID()), empresaId = company.id, users = [];
  await company.set({ ativo: true, nome: 'Casa de teste' });
  await company.collection('servicos').doc('arrumacao').set({ nome: 'Arrumação', ativo: true, tempoMinimoMin: 5, valorPadrao: 4.5 });
  await company.collection('config').doc('operacao').set({ minFotosConclusao: 0 });
  await company.collection('config').doc('servico_quarto').set({ habilitado: true, aceiteAntecedenciaMin: 15 });
  async function person(name, role = 'camareira') {
    const email = `${randomUUID()}@tidy.test`, password = 'Fixture-tidying-123';
    const created = await auth.createUser({ email, password }); users.push(created.uid);
    await auth.setCustomUserClaims(created.uid, { role, empresaId }); await db.collection('usuarios').doc(created.uid).set({ nome: name, role, empresaId, ativo: true });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fixture`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
    return { uid: created.uid, role, empresaId, token: (await response.json()).idToken };
  }
  const [a, b, manager] = await Promise.all([person('Ana'), person('Bia'), person('Gestão', 'gestor')]);
  const guest = createServicoQuartoService({ identity: { verificarVinculo: async () => true } });
  const app = express(); app.use(express.json()); app.use('/api/limpezas-guest', createLimpezasRouter(guest)); app.use(createApp()); app.use(errorHandler);
  const server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await db.recursiveDelete(company); for (const uid of users) { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); } globalThis.fetch = originalFetch; assert.equal(external, 0); });
  const col = name => company.collection(name);
  async function api(user, method, path, body) {
    const response = await fetch(origin + path, { method, headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  }
  async function room(id, statusLimpeza = 'limpo') { await col('quartos').doc(id).set({ numero: id, tipo: 'Gold', ativo: true, statusLimpeza, statusArtax: statusLimpeza === 'limpo' ? 'clean' : 'dirty', artaxId: null, limpezaAtivaId: null, limpezaRevisao: 0 }); }
  const cancel = (user, id, motivo = 'Não consigo atender agora') => api(user, 'POST', `/limpezas/${id}/cancelar`, { motivo });
  let initial, replacement;
  await t.test('canceling a public tidying, even in a clean room, atomically returns one pending request', async () => {
    await room('01'); initial = (await jobs.solicitar(empresaId, { quartoId: '01', origem: 'manual', servicoId: 'arrumacao', observacao: 'Depois das 14h', solicitadoPor: manager.uid })).limpeza;
    await jobs.assumir(empresaId, '01', a);
    assert.equal((await cancel(a, initial.id, 'abc')).status, 400); assert.equal((await cancel(b, initial.id)).status, 403);
    await jobs.iniciar(empresaId, initial.id, a);
    const oldStart = new Date(Date.now() - 3600000); await col('limpezas').doc(initial.id).update({ iniciadoEm: oldStart, fotos: [{ id: 'old-proof' }] });
    const before = (await col('limpezas').get()).size;
    const canceled = await Promise.all([cancel(a, initial.id), cancel(a, initial.id)]); assert(canceled.every(result => result.status === 200));
    replacement = idRetornoArrumacao(initial.id); const pending = (await col('limpezas').doc(replacement).get()).data();
    assert.equal((await col('limpezas').get()).size, before + 1); assert.equal(pending.status, 'pendente'); assert.equal(pending.camareiraId, null);
    assert.equal(pending.servicoId, 'arrumacao'); assert.equal(pending.observacao, 'Depois das 14h'); assert.equal(pending.valorAplicado, 4.5); assert.deepEqual(pending.fotos, []); assert.equal(pending.iniciadoEm, null); assert.equal(pending.valor, null); assert.equal(pending.pago, false);
    const old = (await col('limpezas').doc(initial.id).get()).data(); assert.equal(old.status, 'cancelada'); assert.equal(old.motivoCancelamento, 'Não consigo atender agora'); assert.equal(old.iniciadoEm.toMillis(), oldStart.getTime()); assert.deepEqual(old.fotos, [{ id: 'old-proof' }]);
    const current = (await rooms(empresaId, { camareira: true })).find(room => room.id === '01'); assert.equal(current.statusLimpeza, 'limpo'); assert.equal(current.limpezaAtivaId, replacement); assert.equal(current.limpezaAtiva.status, 'pendente'); assert.equal(current.limpezaAtiva.servicoId, 'arrumacao');
    assert.deepEqual((await api(a, 'GET', '/auth/execucao-ativa')).body, { execucao: null, trabalho: null });
  });
  await t.test('only one maid can reclaim it, starting a fresh timer, and a late cancel retry cannot remove it', async () => {
    const claims = await Promise.allSettled([jobs.assumir(empresaId, '01', a), jobs.assumir(empresaId, '01', b)]); assert.equal(claims.filter(result => result.status === 'fulfilled').length, 1);
    const pending = (await col('limpezas').doc(replacement).get()).data(), owner = pending.camareiraId === a.uid ? a : b;
    const start = await jobs.iniciar(empresaId, replacement, owner); assert.equal(start.tempoMinimoMinAplicado, 5); assert(Date.parse(start.iniciadoEm) > Date.now() - 10000); assert(Date.parse(start.conclusaoLiberadaEm) > Date.now() + 290000);
    assert.equal((await cancel(a, initial.id)).status, 200); assert.equal((await col('quartos').doc('01').get()).data().limpezaAtivaId, replacement); assert.equal((await col('limpezas').doc(replacement).get()).data().status, 'em_andamento');
    assert.equal((await api(owner, 'POST', `/limpezas/${replacement}/concluir`, {})).status, 400);
    assert.equal((await cancel(manager, replacement)).status, 200); assert.equal((await col('quartos').doc('01').get()).data().limpezaAtivaId, null);
  });
  await t.test('directed tidying creates a pending management notice with the reason and can be redirected', async () => {
    await room('02'); const work = (await jobs.solicitar(empresaId, { quartoId: '02', origem: 'manual', servicoId: 'arrumacao', camareiraId: a.uid, observacao: 'Horário permitido: 15h' })).limpeza;
    await jobs.iniciar(empresaId, work.id, a); assert.equal((await cancel(a, work.id, 'Quarto ainda ocupado pelo hóspede')).status, 200);
    const noticeId = reviews.avisoCancelamentoId('limpeza', work.id), notice = (await col('cancelamentos_direcionados').doc(noticeId).get()).data();
    assert.equal(notice.status, 'pendente'); assert.equal(notice.camareiraId, a.uid); assert.equal(notice.motivo, 'Quarto ainda ocupado pelo hóspede'); assert.equal(notice.servicoNome, 'Arrumação');
    assert.equal((await col('limpezas').doc(idRetornoArrumacao(work.id)).get()).exists, false);
    await reviews.redirecionarCancelamento(empresaId, noticeId, manager, { camareiraId: b.uid });
    const resolved = (await col('cancelamentos_direcionados').doc(noticeId).get()).data(), next = (await col('limpezas').doc(resolved.novoRegistroId).get()).data();
    assert.equal(next.status, 'pendente'); assert.equal(next.camareiraId, b.uid); assert.equal(next.servicoId, 'arrumacao'); assert.equal(next.observacao, 'Horário permitido: 15h'); assert.equal(next.iniciadoEm, null);
    await cancel(manager, resolved.novoRegistroId);
  });
  await t.test('guest tidying returns for acceptance and creates distinct execution attempts without overwriting history', async () => {
    await room('03'); const pedidoId = 'guest', pedido = col('pedidos_quarto').doc(pedidoId), time = Date.now();
    await pedido.set({ quartoId: '03', quartoNumero: '03', servicoId: 'arrumacao', servicoNome: 'Arrumação', valorAplicado: 4.5, hospedagemId: 'stay-fixture', ocupacaoVersao: 'v1', status: 'aceito', camareiraId: a.uid, camareiraNome: 'Ana', limpezaId: null, agendadoPara: new Date(time - 60000), expiraEm: new Date(time + 3600000), solicitadoEm: new Date(time - 120000), observacao: 'Toalhas e organização', lembreteStatus: 'pendente' });
    const first = await jobs.prepararPedidoQuarto(empresaId, pedidoId, a); assert.equal((await api(a, 'POST', `/limpezas-guest/${first.id}/iniciar`, {})).status, 200);
    await col('limpezas').doc(first.id).update({ fotos: [{ id: 'guest-proof' }] });
    assert.equal((await cancel(a, first.id)).status, 200); const returned = (await pedido.get()).data(); assert.equal(returned.status, 'aguardando_aceite'); assert.equal(returned.camareiraId, null); assert.equal(returned.limpezaId, null); assert.equal(returned.tentativaAtendimento, 1); assert.equal(returned.observacao, 'Toalhas e organização'); assert.equal(returned.proximaExpiracaoEm.toMillis(), returned.expiraEm.toMillis());
    assert((await guest.fila(empresaId, b)).itens.some(item => item.id === pedidoId && item.podeAceitar));
    await guest.aceitar(empresaId, pedidoId, b); const second = (await guest.preparar(empresaId, pedidoId, b)).limpeza; assert.notEqual(second.id, first.id); assert.deepEqual(second.fotos || [], []);
    await assert.rejects(jobs.iniciarPedidoQuarto(empresaId, pedidoId, b, { limpezaEsperadaId: first.id }), error => error.status === 409);
    assert.equal((await api(a, 'POST', `/limpezas-guest/${first.id}/iniciar`, {})).status, 400);
    assert.equal((await api(b, 'POST', `/limpezas-guest/${second.id}/iniciar`, {})).status, 200); assert.equal((await col('limpezas').doc(second.id).get()).data().status, 'em_andamento');
    const history = (await col('limpezas').doc(first.id).get()).data(); assert.equal(history.status, 'cancelada'); assert.deepEqual(history.fotos, [{ id: 'guest-proof' }]);
    assert.equal((await cancel(a, first.id)).status, 200); assert.equal((await pedido.get()).data().limpezaId, second.id);
    assert.equal((await cancel(b, second.id)).status, 200); assert.equal((await pedido.get()).data().tentativaAtendimento, 2);
    await guest.aceitar(empresaId, pedidoId, a); const third = (await guest.preparar(empresaId, pedidoId, a)).limpeza; assert.notEqual(third.id, second.id); await guest.iniciar(empresaId, pedidoId, a);
    await pedido.update({ expiraEm: new Date(Date.now() - 1000) }); assert.equal((await cancel(a, third.id)).status, 200); assert.equal((await pedido.get()).data().status, 'cancelado'); assert.equal((await pedido.get()).data().tentativaAtendimento, 2);
  });
});
