/** Least-privilege direct room requests; demo emulator data and no external transports. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync, createHash } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `requests@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', RECORRENCIAS_JOBS_ENABLED: 'false',
  WHATSAPP_DRIVER: 'console', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1', ENCRYPTION_KEY: '22'.repeat(32),
});
const originalFetch = globalThis.fetch; let externalCalls = 0, pmsCalls = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (url.hostname === '127.0.0.1' && url.port === '1' && url.pathname.startsWith('/pms-api/v1/')) {
    pmsCalls++;
    return Promise.resolve(new Response('{"ok":true}', { status: 200, headers: { 'Content-Type': 'application/json' } }));
  }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.port === '1') { externalCalls++; throw Error('Real transport forbidden'); }
  return originalFetch(input, ...args);
};
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');
const cleanings = await import('../src/services/limpezas.service.js');
const { encrypt } = await import('../src/utils/crypto.js');
const { diaBrasilia } = await import('../src/services/proximosCheckins.js');

test('Solicitar serviços isola o painel simples e permite qualquer camareira ativa na transação', { timeout: 150000 }, async t => {
  const tenant = db.collection('empresas').doc('requests-' + randomUUID()), other = db.collection('empresas').doc('requests-other-' + randomUUID());
  const accounts = [], type = tenant.collection('tipos_funcionario').doc('requests-only'); let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([db.recursiveDelete(tenant), db.recursiveDelete(other)]);
    await Promise.all(accounts.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0);
  });
  await Promise.all([
    tenant.set({ nome: 'Request fixtures', ativo: true }), other.set({ nome: 'Other fixtures', ativo: true }),
    type.set({ nome: 'Governanta', ativo: true, funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['solicitacoes'] } }),
    tenant.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 6, tempoMinimoMin: 5 }),
    tenant.collection('servicos').doc('arrumacao').set({ nome: 'Arrumação', ativo: true, valorPadrao: 3, tempoMinimoMin: 5 }),
    tenant.collection('servicos').doc('extra').set({ nome: 'Outro serviço', ativo: true, valorPadrao: 8, tempoMinimoMin: 5 }),
  ]);
  async function actor(nome, { role = 'camareira', empresaId = tenant.id, ativo = true, tipoFuncionarioId = 'camareira' } = {}) {
    const email = randomUUID() + '@requests.test', password = 'request-fixture-only';
    const user = await auth.createUser({ email, password }); accounts.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome, email, role, empresaId, ativo, tipoFuncionarioId });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    assert.equal(response.status, 200); return { uid: user.uid, token: (await response.json()).idToken };
  }
  const requester = await actor('Governanta', { tipoFuncionarioId: type.id }), maid = await actor('Outra camareira'), ordinary = await actor('Comum');
  const foreign = await actor('Outra casa', { empresaId: other.id }), inactive = await actor('Inativa', { ativo: false }), manager = await actor('Gestor', { role: 'gestor' });
  const room = async id => tenant.collection('quartos').doc(id).set({ numero: id, tipo: 'Suíte Gold', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: null, artaxId: null, qrToken: 'private-room-token', artaxRaw: { guest: 'Private fixture' } });
  await room('101');
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(user, method, path, body) {
    const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const request = body => api(requester, 'POST', '/limpezas', { quartoId: '101', servicoId: 'limpeza', camareiraId: maid.uid, ...body });

  await t.test('mapa, catálogo restrito e disponibilidade são acessíveis sem autorizar gestão ampla', async () => {
    const map = await api(requester, 'GET', '/quartos?gestao=1'); assert.equal(map.status, 200);
    assert.equal(map.body[0].id, '101'); assert.equal(map.body[0].qrToken, undefined); assert.equal(map.body[0].artaxRaw, undefined);
    const catalog = await api(requester, 'GET', '/servicos'); assert.equal(catalog.status, 200);
    assert.deepEqual(catalog.body.map(item => item.id).sort(), ['arrumacao', 'limpeza']);
    catalog.body.forEach(item => { assert.equal(item.valorPadrao, undefined); assert.equal(item.valoresPorSuite, undefined); });
    assert.equal((await api(requester, 'GET', '/usuarios/operacionais')).status, 200);
    const roster = await api(requester, 'GET', '/limpezas/responsaveis'); assert.equal(roster.status, 200); assert(roster.body.itens.some(person => person.uid === requester.uid)); assert(!roster.body.itens.some(person => [foreign.uid, inactive.uid, manager.uid].includes(person.uid)));
    assert.equal((await api(requester, 'GET', '/limpezas/ativas?gestao=1')).status, 200);
    for (const path of ['/demandas?gestao=1', '/recorrencias-demandas', '/usuarios', '/limpezas?gestao=1', '/quartos/101', '/quartos/101/qr', '/financeiro/config', '/servico-quarto/config']) {
      assert.equal((await api(requester, 'GET', path)).status, 403, path);
    }
    for (const [method, path, body] of [['POST', '/quartos', { numero: '102' }], ['PATCH', '/quartos/101', { nome: 'Changed' }],
      ['POST', '/servicos', { nome: 'Extra' }], ['POST', '/demandas', { tipo: 'avulsa', titulo: 'Extra' }],
      ['POST', '/recorrencias-demandas', {}], ['POST', '/areas', { nome: 'Deck' }]]) assert.equal((await api(requester, method, path, body)).status, 403, path);
    assert.equal((await api(ordinary, 'GET', '/quartos?gestao=1')).status, 403);
  });
  await t.test('nenhuma mutação ao omitir destino ou escolher pessoa ou serviço fora do escopo', async () => {
    assert.equal((await request({ camareiraId: null })).status, 400);
    assert.equal((await request({ servicoId: 'extra' })).status, 403);
    for (const camareiraId of [foreign.uid, inactive.uid, manager.uid]) assert.equal((await request({ camareiraId })).status, 403);
    assert.equal((await tenant.collection('limpezas').get()).size, 0);
    assert.equal((await tenant.collection('quartos').doc('101').get()).data().limpezaAtivaId, null);
  });
  let active;
  await t.test('direciona para outra camareira sem iniciar nem executar o serviço alheio', async () => {
    active = await request({ observacao: 'Trocar toalhas' }); assert.equal(active.status, 201, JSON.stringify(active));
    assert.equal(active.body.limpeza.status, 'pendente'); assert.equal(active.body.limpeza.iniciadoEm, null);
    assert.equal(active.body.limpeza.camareiraId, maid.uid);
    for (const action of ['iniciar', 'concluir']) assert.equal((await api(requester, 'POST', `/limpezas/${active.body.limpeza.id}/${action}`, {})).status, 403, action);
    assert.equal((await api(ordinary, 'POST', `/limpezas/${active.body.limpeza.id}/cancelar`, {})).status, 403);
    await room('102');
    const tidy = await request({ quartoId: '102', servicoId: 'arrumacao' }); assert.equal(tidy.status, 201); assert.equal(tidy.body.limpeza.servicoId, 'arrumacao');
    await room('103');
    const own = await api(requester, 'POST', '/limpezas/assumir', { quartoId: '103' }); assert.equal(own.status, 201);
    assert.equal(own.body.limpeza.camareiraId, requester.uid);
    const map = await api(requester, 'GET', '/quartos?gestao=1'); assert.equal(map.body.find(item => item.id === '101').limpezaAtiva.camareiraNome, 'Outra camareira');
  });
  await t.test('governanta direciona e redireciona para si mesma sem iniciar nem trocar seu atendimento selecionado', async () => {
    await room('self-directed');
    const before = await api(requester, 'GET', '/auth/execucao-ativa');
    const created = await request({ quartoId: 'self-directed', camareiraId: requester.uid, observacao: 'Atender depois da demanda atual' });
    assert.equal(created.status, 201); const id = created.body.limpeza.id;
    assert.equal(created.body.limpeza.camareiraId, requester.uid); assert.equal(created.body.limpeza.status, 'pendente'); assert.equal(created.body.limpeza.iniciadoEm, null);
    const otherOwner = await api(requester, 'POST', '/limpezas/'+id+'/atribuir', { camareiraId: maid.uid }); assert.equal(otherOwner.status,200);
    const ownOwner = await api(requester, 'POST', '/limpezas/'+id+'/atribuir', { camareiraId: requester.uid }); assert.equal(ownOwner.status,200);
    assert.equal(ownOwner.body.camareiraId,requester.uid); assert.equal(ownOwner.body.iniciadoEm,null);
    assert.deepEqual((await api(requester, 'GET', '/auth/execucao-ativa')).body,before.body);
  });
  await t.test('solicitação da governanta libera Limpeza ocupada; cliente comum não pode fabricar autorização', async () => {
    await room('occupied-03');
    const roomRef = tenant.collection('quartos').doc('occupied-03');
    await roomRef.update({ artaxId: '03' });
    const now = Date.now(), source = { ativo: true, authMode: 'api_key', apiKeyEnc: encrypt('fixture-only'), atualizadoEm: new Date(now) };
    await tenant.collection('integracoes').doc('artax').set(source);
    await tenant.collection('config').doc('ocupacao_atual').set({ completa: true, dia: diaBrasilia(now), observadoEm: new Date(now - 1), atualizadoEm: new Date(now),
      fonteIdentidade: createHash('sha256').update(JSON.stringify(['api_key', source.apiKeyEnc, null, null])).digest('hex'), fonteAtualizadaEm: now,
      proximaTentativaEm: new Date(now + 180000), unidades: { 'occupied-03': '03' }, quartos: { 'occupied-03': { estado: 'ocupado', saidaPrevista: diaBrasilia(now) } } });
    const before = (await tenant.collection('limpezas').get()).size;
    const blocked = await api(ordinary, 'POST', '/limpezas/assumir', { quartoId: roomRef.id, origem: 'manual', solicitadoPor: requester.uid, autorizadaDuranteHospedagem: true });
    assert.equal(blocked.status, 409); assert.equal(blocked.body.details.codigo, 'LIMPEZA_QUARTO_OCUPADO');
    assert.equal((await tenant.collection('limpezas').get()).size, before);
    const cleaning = await request({ quartoId: roomRef.id, servicoId: 'limpeza', observacao: 'Hóspede autorizou às 14h', solicitadoPor: ordinary.uid });
    assert.equal(cleaning.status, 201, JSON.stringify(cleaning));
    assert.equal(cleaning.body.limpeza.autorizadaDuranteHospedagem, true);
    assert.equal(cleaning.body.limpeza.solicitadoPor, requester.uid);
    assert.equal(cleaning.body.limpeza.camareiraId, maid.uid);
    const map = await api(maid, 'GET', '/quartos');
    assert.equal(map.body.find(room => room.id === roomRef.id).limpezaAtiva.autorizadaDuranteHospedagem, true);
    assert.equal(map.body.find(room => room.id === roomRef.id).limpezaAtiva.solicitadoPor, requester.uid);
    assert.equal((await api(ordinary, 'POST', '/limpezas/assumir', { quartoId: roomRef.id })).status, 409);
    assert.equal((await api(maid, 'POST', '/limpezas/assumir', { quartoId: roomRef.id })).status, 200);
    const started = await api(maid, 'POST', `/limpezas/${cleaning.body.limpeza.id}/iniciar`, {});
    assert.equal(started.status, 200, JSON.stringify(started)); assert.equal(started.body.status, 'em_andamento');
    await room('occupied-tidy'); await tenant.collection('quartos').doc('occupied-tidy').update({ artaxId: 'tidy' });
    const tidy = await request({ quartoId: 'occupied-tidy', servicoId: 'arrumacao', observacao: 'Hóspede autorizou às 14h' });
    assert.equal(tidy.status, 201, JSON.stringify(tidy));
    assert.equal(tidy.body.limpeza.servicoId, 'arrumacao'); assert.equal(tidy.body.limpeza.servicoNome, 'Arrumação');
    assert.equal(tidy.body.limpeza.camareiraId, maid.uid); assert.equal(tidy.body.limpeza.status, 'pendente');
    assert.equal(tidy.body.limpeza.observacao, 'Hóspede autorizou às 14h');
    assert.equal((await roomRef.get()).data().statusLimpeza, 'em_limpeza');
    assert.equal((await tenant.collection('quartos').doc('occupied-tidy').get()).data().statusLimpeza, 'sujo');
  });
  await t.test('governanta corrige e redireciona antes do início; cancela pela gestão sem justificativa', async () => {
    await room('redirect');
    const created = await request({ quartoId: 'redirect', observacao: 'Manter a orientação' }); assert.equal(created.status, 201);
    const id = created.body.limpeza.id;
    assert.equal((await api(requester, 'POST', `/limpezas/${id}/atribuir`, { camareiraId: requester.uid })).status, 200);
    assert.equal((await api(requester, 'POST', `/limpezas/${id}/atribuir`, { camareiraId: foreign.uid })).status, 400);
    const changed = await api(requester, 'POST', `/limpezas/${id}/atribuir`, { camareiraId: ordinary.uid, servicoId: 'arrumacao' });
    assert.equal(changed.status, 200, JSON.stringify(changed)); assert.equal(changed.body.camareiraId, ordinary.uid);
    assert.equal(changed.body.servicoId, 'arrumacao'); assert.equal(changed.body.observacao, 'Manter a orientação'); assert.equal(changed.body.iniciadoEm, null);
    assert.equal((await api(ordinary, 'POST', `/limpezas/${id}/iniciar`, {})).status, 200);
    assert.equal((await api(requester, 'POST', `/limpezas/${id}/atribuir`, { camareiraId: maid.uid })).status, 400);
    const cancelled = await api(requester, 'POST', `/limpezas/${id}/cancelar`, {});
    assert.equal(cancelled.status, 200, JSON.stringify(cancelled)); assert.equal(cancelled.body.status, 'cancelada');
    assert.equal(cancelled.body.canceladoPor, requester.uid); assert.equal(cancelled.body.motivoCancelamento, undefined);
    assert.equal((await tenant.collection('quartos').doc('redirect').get()).data().limpezaAtivaId, null);
    assert.equal((await tenant.collection('execucoes_camareiras').doc(ordinary.uid).get()).data()?.trabalho || null, null);
    const guest = tenant.collection('limpezas').doc('guest-restricted');
    await guest.set({ quartoId: 'redirect', origem: 'hospede', servicoId: 'arrumacao', camareiraId: ordinary.uid, status: 'pendente', pedidoQuartoId: 'guest' });
    assert.equal((await api(requester, 'POST', `/limpezas/${guest.id}/cancelar`, { motivo: 'Tentativa fora do escopo' })).status, 403);
    assert.equal((await api(requester, 'POST', `/limpezas/${guest.id}/atribuir`, { camareiraId: maid.uid })).status, 400);
  });
  await t.test('orientações são editáveis sem recriar, e em execução preservam relógio, fotos e atribuição', async () => {
    await room('notes');
    const created = await request({ quartoId: 'notes', servicoId: 'arrumacao', camareiraId: ordinary.uid, observacao: 'Arrumar a suíte' });
    assert.equal(created.status, 201);
    const id = created.body.limpeza.id, ref = tenant.collection('limpezas').doc(id), path = `/limpezas/${id}/atribuir`;
    const pending = await api(requester, 'POST', path, { observacao: 'Arrumar a suíte e trocar toalhas', orientacaoRevisaoEsperada: 0 });
    assert.equal(pending.status, 200, JSON.stringify(pending)); assert.equal(pending.body.orientacaoRevisao, 1);
    assert.equal(pending.body.camareiraId, ordinary.uid); assert.equal(pending.body.iniciadoEm, null);
    const map = await api(requester, 'GET', '/quartos?gestao=1');
    assert.equal(map.body.find(item => item.id === 'notes').limpezaAtiva.orientacaoRevisao, 1);
    assert.equal((await api(ordinary, 'POST', `/limpezas/${id}/iniciar`, {})).status, 200);
    await ref.update({ fotos: [{ id: 'photo', storagePath: 'emulator/photo' }], fotosCount: 1 });
    const before = (await ref.get()).data(), pointerBefore = (await tenant.collection('execucoes_camareiras').doc(ordinary.uid).get()).data();
    const countBefore = (await tenant.collection('limpezas').get()).size, pmsBefore = pmsCalls;
    const edited = await api(requester, 'POST', path, { observacao: 'Arrumar a suíte, trocar toalhas e repor papel', orientacaoRevisaoEsperada: 1,
      orientacaoAlteradaPor: 'forged', status: 'concluida', iniciadoEm: null, camareiraNome: 'forged' });
    assert.equal(edited.status, 200, JSON.stringify(edited)); assert.equal(edited.body.orientacaoRevisao, 2);
    assert.equal(edited.body.orientacaoAlteradaPor, requester.uid);
    const after = (await ref.get()).data();
    for (const key of Object.keys(before).filter(key => !['observacao', 'orientacaoRevisao', 'orientacaoAlteradaEm', 'orientacaoAlteradaPor'].includes(key))) assert.deepEqual(after[key], before[key], key);
    assert.deepEqual((await tenant.collection('execucoes_camareiras').doc(ordinary.uid).get()).data(), pointerBefore);
    assert.equal((await tenant.collection('quartos').doc('notes').get()).data().limpezaAtivaId, id);
    assert.equal((await tenant.collection('limpezas').get()).size, countBefore); assert.equal(pmsCalls, pmsBefore);
    assert.equal((await ref.collection('orientacoes').get()).size, 2);
    const audit = (await ref.collection('orientacoes').doc('2').get()).data();
    assert.equal(audit.anterior, before.observacao); assert.equal(audit.autorId, requester.uid);
    const read = await api(ordinary, 'GET', `/limpezas/${id}/orientacao`);
    assert.equal(read.status, 200); assert.equal(read.body.observacao, after.observacao);
    assert.deepEqual(Object.keys(read.body).sort(), ['id', 'observacao', 'orientacaoAlteradaEm', 'orientacaoRevisao']);
    for (const user of [maid, inactive]) assert.equal((await api(user, 'GET', `/limpezas/${id}/orientacao`)).status, 403);
    assert.equal((await api(foreign, 'GET', `/limpezas/${id}/orientacao`)).status, 404);
    for (const user of [ordinary, maid, foreign]) assert.equal((await api(user, 'POST', path, { observacao: 'Não autorizado', orientacaoRevisaoEsperada: 2 })).status, 403);
    assert.equal((await api(requester, 'POST', path, { observacao: 'Mesmo texto', orientacaoRevisaoEsperada: 2, servicoId: 'limpeza' })).status, 400);
    assert.equal((await ref.get()).data().observacao, after.observacao);
    // A retried identical save does not create another revision or push.
    assert.equal((await api(requester, 'POST', path, { observacao: after.observacao, orientacaoRevisaoEsperada: 1 })).status, 200);
    assert.equal((await ref.collection('orientacoes').get()).size, 2);
    const races = await Promise.all(['Pedido A', 'Pedido B'].map(observacao => api(requester, 'POST', path, { observacao, orientacaoRevisaoEsperada: 2 })));
    assert.deepEqual(races.map(item => item.status).sort(), [200, 409]);
    assert.equal((await ref.collection('orientacoes').get()).size, 3);
    for (const body of [{ observacao: 'Sem revisão' }, { observacao: {}, orientacaoRevisaoEsperada: 3 },
      { observacao: 'a'.repeat(1001), orientacaoRevisaoEsperada: 3 }, { observacao: 'Inválida', orientacaoRevisaoEsperada: -1 }]) assert.equal((await api(requester, 'POST', path, body)).status, 400);
    const clear = await api(manager, 'POST', path, { observacao: '', orientacaoRevisaoEsperada: 3 });
    assert.equal(clear.status, 200); assert.equal(clear.body.observacao, ''); assert.equal(clear.body.orientacaoRevisao, 4);
    await tenant.collection('quartos').doc('notes').update({ limpezaAtivaId: 'another-task' });
    assert.equal((await api(requester, 'POST', path, { observacao: 'Stale task', orientacaoRevisaoEsperada: 4 })).status, 409);
    await ref.update({ status: 'concluida' });
    assert.equal((await api(manager, 'POST', path, { observacao: 'Encerrado', orientacaoRevisaoEsperada: 4 })).status, 400);
  });
  await t.test('permissão de Serviços permite orientações, sem liberar roteamento nem sobreviver à revogação', async () => {
    await type.update({ gestao: { ativa: true, abas: ['servicos'] } });
    const id = active.body.limpeza.id, path = `/limpezas/${id}/atribuir`;
    assert.equal((await api(requester, 'POST', path, { observacao: 'Instrução pela aba Serviços', orientacaoRevisaoEsperada: 0 })).status, 200);
    assert.equal((await api(requester, 'POST', path, { servicoId: 'arrumacao' })).status, 403);
    const stale = { uid: requester.uid, role: 'camareira', empresaId: tenant.id, gestaoOperacional: true, gestao: { ativa: true, abas: ['servicos'] } };
    await type.update({ gestao: { ativa: false, abas: [] } });
    await assert.rejects(cleanings.atribuir(tenant.id, id, undefined, { observacao: 'Revogada', orientacaoRevisaoEsperada: 1, gestaoOperacionalPor: stale }), { status: 403 });
    await type.update({ gestao: { ativa: true, abas: ['solicitacoes'] } });
  });
  await t.test('tipo vivo e transação revalidam restrições mesmo com ator antigo de gestão ampla', async () => {
    const stale = { ...(await api(requester, 'GET', '/auth/me')).body.usuario, uid: requester.uid, gestaoOperacional: true,
      gestao: { ativa: true, abas: ['quartos', 'demandas'] } };
    await room('104');
    await assert.rejects(cleanings.solicitar(tenant.id, { quartoId: '104', origem: 'manual', servicoId: 'extra', camareiraId: requester.uid, gestaoOperacionalPor: stale }), { status: 403 });
    await type.update({ gestao: { ativa: false, abas: [] } });
    await assert.rejects(cleanings.solicitar(tenant.id, { quartoId: '104', origem: 'manual', servicoId: 'limpeza', camareiraId: maid.uid, gestaoOperacionalPor: stale }), { status: 403 });
    assert.equal((await request({ quartoId: '104' })).status, 403);
    assert.equal((await tenant.collection('quartos').doc('104').get()).data().limpezaAtivaId, null);
  });
  await t.test('gestor preserva fila pública, autoatribuição e catálogo completo', async () => {
    await room('105'); const publicRequest = await api(manager, 'POST', '/limpezas', { quartoId: '105', servicoId: 'extra' });
    assert.equal(publicRequest.status, 201); assert.equal(publicRequest.body.limpeza.camareiraId, null);
    assert.ok((await api(manager, 'GET', '/servicos')).body.some(item => item.id === 'extra'));
    await type.update({ gestao: { ativa: true, abas: ['solicitacoes', 'quartos'] } });
    await room('106'); const broad = await request({ quartoId: '106', servicoId: 'extra', camareiraId: requester.uid });
    assert.equal(broad.status, 201); assert.equal(broad.body.limpeza.camareiraId, requester.uid);
  });
});
