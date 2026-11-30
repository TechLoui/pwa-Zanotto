/** Live, tenant-scoped employee-type authorization; demonstration emulators only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `type-management@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', RECORRENCIAS_JOBS_ENABLED: 'false',
  WHATSAPP_DRIVER: 'console', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1', ENCRYPTION_KEY: '11'.repeat(32),
});
const nativeFetch = globalThis.fetch;
let forbiddenTransport = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.port === '1') {
    forbiddenTransport++; throw Error('Real Firebase, PMS and messaging transports are forbidden');
  }
  return nativeFetch(input, ...args);
};
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');
const { ABAS_GESTAO } = await import('../src/services/tiposFuncionario.validation.js');
const demands = await import('../src/services/demandas.service.js');
const cleanings = await import('../src/services/limpezas.service.js');
const finances = await import('../src/services/financeiro.service.js');

test('Gestão é herdada do tipo e cada aba é conferida com o mesmo token', { timeout: 150000 }, async t => {
  const tenant = db.collection('empresas').doc('type-management-' + randomUUID());
  const profiles = new Set();
  await Promise.all([
    tenant.set({ nome: 'Type management fixture', ativo: true }),
    tenant.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 6, valoresPorTipo: {}, tempoMinimoMin: 5 }),
  ]);
  async function actor(nome, { role = 'camareira', tipoFuncionarioId = 'camareira', camareiraAdmin = false, forgedClaims = false } = {}) {
    const email = randomUUID() + '@type-management.test', senha = 'type-management-fixture';
    const account = await auth.createUser({ email, password: senha }); profiles.add(account.uid);
    await auth.setCustomUserClaims(account.uid, { role, empresaId: tenant.id,
      ...(forgedClaims ? { camareiraAdmin: true, gestaoOperacional: true, gestao: { ativa: true, abas: ABAS_GESTAO } } : {}) });
    await db.collection('usuarios').doc(account.uid).set({ nome, email, role, empresaId: tenant.id, ativo: true, telefone: '+5561999991111', tipoFuncionarioId, camareiraAdmin });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return { uid: account.uid, token: (await response.json()).idToken, email, role, empresaId: tenant.id };
  }
  const manager = await actor('Gestor', { role: 'gestor' });
  const ordinary = await actor('Camareira comum', { camareiraAdmin: true, forgedClaims: true });
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const apiBase = `http://127.0.0.1:${server.address().port}/api`;
  async function api(user, method, path, body) {
    const response = await fetch(apiBase + path, { method, headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  async function createType(nome, funcaoOperacional, abas = []) {
    const response = await api(manager, 'POST', '/tipos-funcionario', { nome, funcaoOperacional, gestao: { ativa: abas.length > 0, abas } });
    assert.equal(response.status, 201, JSON.stringify(response)); return response.body;
  }
  async function changeTabs(type, abas) {
    const response = await api(manager, 'PATCH', '/tipos-funcionario/' + type.id, { gestao: { ativa: abas.length > 0, abas } });
    assert.equal(response.status, 200, JSON.stringify(response)); return response.body;
  }
  async function room(id) {
    await tenant.collection('quartos').doc(id).set({ numero: id, tipo: 'Suíte Gold', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: null, artaxId: null });
  }
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await db.recursiveDelete(tenant);
    await Promise.all([...profiles].map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = nativeFetch;
    assert.equal(forbiddenTransport, 0);
  });

  const governanceType = await createType('Governanta', 'camareira', ['demandas', 'quartos']);
  const generalType = await createType('Supervisão geral', 'geral', ['quartos']);
  const governance = await actor('Governanta', { tipoFuncionarioId: governanceType.id });
  const general = await actor('Supervisão geral', { tipoFuncionarioId: generalType.id });
  const gardenerType = await createType('Jardineiro', 'geral');
  const gardener = await actor('Jardineiro', { tipoFuncionarioId: gardenerType.id });

  await t.test('flag individual e claims forjadas nunca concedem gestão', async () => {
    const me = await api(ordinary, 'GET', '/auth/me'); assert.equal(me.status, 200);
    assert.deepEqual(me.body.usuario.gestao, { ativa: false, abas: [] }); assert.equal(me.body.usuario.camareiraAdmin, false);
    for (const path of ['/usuarios/operacionais', '/servicos', '/financeiro/config', '/integracoes/artax/monitoramento']) {
      assert.equal((await api(ordinary, 'GET', path)).status, 403, path);
    }
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + ordinary.uid, { camareiraAdmin: true })).status, 400);
  });
  await t.test('Governanta personalizada herda função Camareira e gestão; alvos usam a função', async () => {
    const me = await api(governance, 'GET', '/auth/me'); assert.equal(me.status, 200);
    assert.equal(me.body.usuario.tipoFuncionarioId, governanceType.id);
    assert.equal(me.body.usuario.funcaoOperacional, 'camareira'); assert.equal(me.body.usuario.permissoesOperacionais.quartos, true);
    assert.equal(me.body.usuario.camareiraAdmin, true); assert.deepEqual(me.body.usuario.gestao.abas, ['quartos', 'demandas']);
    const roster = await api(governance, 'GET', '/usuarios/operacionais'); assert.equal(roster.status, 200);
    assert.ok(roster.body.some(person => person.uid === governance.uid)); assert.ok(roster.body.some(person => person.uid === ordinary.uid));
    assert.ok(!roster.body.some(person => person.uid === gardener.uid));
    for (const person of roster.body) { assert.equal(person.email, undefined); assert.equal(person.telefone, undefined); }
    await room('301');
    const directed = await api(governance, 'POST', '/limpezas', { quartoId: '301', servicoId: 'limpeza', camareiraId: governance.uid });
    assert.equal(directed.status, 201, JSON.stringify(directed)); assert.equal(directed.body.limpeza.camareiraId, governance.uid);
    await room('302');
    assert.equal((await api(governance, 'POST', '/limpezas', { quartoId: '302', camareiraId: gardener.uid })).status, 403);
  });
  await t.test('aba de quartos da gestão geral não concede execução nem pedidos dos hóspedes', async () => {
    const ownMap = await api(general, 'GET', '/quartos'); assert.equal(ownMap.status, 403);
    const map = await api(general, 'GET', '/quartos?gestao=1'); assert.equal(map.status, 200); assert.ok(map.body.some(item => item.id === '302'));
    assert.equal((await api(general, 'POST', '/limpezas/assumir', { quartoId: '302' })).status, 403);
    const me = await api(general, 'GET', '/auth/me'); assert.equal(me.body.usuario.permissoesOperacionais.servicoQuarto, false);
  });
  await t.test('abas ausentes negam leituras e mutações, com apoio redigido', async () => {
    for (const path of ['/financeiro/lancamentos?gestao=1', '/relatorios/produtividade', '/whatsapp/estado', '/servico-quarto/pedidos', '/empresas']) {
      assert.equal((await api(governance, 'GET', path)).status, 403, path);
    }
    assert.equal((await api(governance, 'GET', '/servicos')).status, 200);
    assert.equal((await api(governance, 'POST', '/servicos', { nome: 'Não autorizado' })).status, 403);
    assert.equal((await api(governance, 'PUT', '/limpezas/regras', { minFotosConclusao: 0 })).status, 403);
    await tenant.collection('demandas').doc('garden-review').set({ tipo: 'avulsa', status: 'pendente', camareiraId: gardener.uid, tipoFuncionarioId: gardenerType.id, pedidoCancelamento: { status: 'pendente' } });
    assert.equal((await api(governance, 'POST', '/demandas/garden-review/recusar-cancelamento', {})).status, 403);
    const support = await api(governance, 'GET', '/usuarios'); assert.equal(support.status, 200);
    support.body.forEach(person => { assert.equal(person.email, undefined); assert.equal(person.telefone, undefined); });
  });
  await t.test('revogar abas vale no mesmo JWT e dentro das transações com ator antigo', async () => {
    const stale = (await api(governance, 'GET', '/auth/me')).body.usuario;
    const staleActor = { ...stale, uid: governance.uid, gestaoOperacional: true };
    await changeTabs(governanceType, ['quartos']);
    assert.equal((await api(governance, 'GET', '/demandas?gestao=1')).status, 403);
    await assert.rejects(demands.criar(tenant.id, { tipo: 'avulsa', titulo: 'Teste revogação', descricao: 'Não deve criar', camareiraId: ordinary.uid }, staleActor), { status: 403 });
    await room('303');
    const created = await api(governance, 'POST', '/limpezas', { quartoId: '303', camareiraId: ordinary.uid }); assert.equal(created.status, 201, JSON.stringify(created));
    await changeTabs(governanceType, []);
    assert.equal((await api(governance, 'POST', '/limpezas', { quartoId: '302', camareiraId: ordinary.uid })).status, 403);
    await assert.rejects(cleanings.atribuir(tenant.id, created.body.limpeza.id, governance.uid, { gestaoOperacionalPor: staleActor }), { status: 403 });
    assert.equal((await tenant.collection('limpezas').doc(created.body.limpeza.id).get()).data().camareiraId, ordinary.uid);
    const me = await api(governance, 'GET', '/auth/me'); assert.equal(me.body.usuario.gestao.ativa, false); assert.equal(me.body.usuario.camareiraAdmin, false);
    await changeTabs(governanceType, ['demandas', 'quartos']);
  });
  await t.test('Equipe delegada cria funcionários comuns sem promover gestores nem tipos superiores', async () => {
    const teamType = await createType('Encarregada', 'camareira', ['equipe']);
    const strongType = await createType('Gestão financeira', 'camareira', ['equipe', 'financeiro']);
    const team = await actor('Encarregada', { tipoFuncionarioId: teamType.id });
    const payload = { nome: 'Funcionária nova', email: randomUUID() + '@type-management.test', senha: 'type-management-fixture', telefone: '+5561999991111', role: 'camareira', tipoFuncionarioId: 'camareira' };
    assert.equal((await api(team, 'POST', '/usuarios', { ...payload, role: 'gestor' })).status, 403);
    assert.equal((await api(team, 'PATCH', '/usuarios/' + manager.uid, { telefone: '+5561999992222' })).status, 403);
    assert.equal((await api(team, 'POST', '/usuarios', { ...payload, tipoFuncionarioId: strongType.id })).status, 403);
    assert.equal((await api(team, 'PATCH', '/usuarios/' + ordinary.uid, { tipoFuncionarioId: strongType.id })).status, 403);
    assert.equal((await api(team, 'PATCH', '/usuarios/' + ordinary.uid, { camareiraAdmin: true })).status, 403);
    assert.equal((await api(team, 'PATCH', '/tipos-funcionario/' + teamType.id, { gestao: { ativa: true, abas: ['equipe', 'financeiro'] } })).status, 403);
    const created = await api(team, 'POST', '/usuarios', payload); assert.equal(created.status, 201, JSON.stringify(created));
    profiles.add(created.body.uid); assert.equal(created.body.role, 'camareira'); assert.equal(created.body.gestao.ativa, false);
    const edited = await api(team, 'PATCH', '/usuarios/' + created.body.uid, { telefone: '+5561999992222' }); assert.equal(edited.status, 200, JSON.stringify(edited));
    await changeTabs(teamType, []);
    assert.equal((await api(team, 'PATCH', '/usuarios/' + created.body.uid, { telefone: '+5561999993333' })).status, 403);
  });
  await t.test('todas as abas continuam sem acesso a empresas e credenciais Artax', async () => {
    const allType = await createType('Gestão da propriedade', 'camareira', [...ABAS_GESTAO]);
    const all = await actor('Gestão da propriedade', { tipoFuncionarioId: allType.id });
    for (const path of ['/financeiro/config', '/whatsapp/estado', '/integracoes/artax/monitoramento', '/servico-quarto/config']) {
      assert.equal((await api(all, 'GET', path)).status, 200, path);
    }
    assert.equal((await api(all, 'GET', '/empresas')).status, 403);
    assert.equal((await api(all, 'PUT', '/integracoes/artax', { apiKey: 'blocked' })).status, 403);
    assert.equal((await api(all, 'POST', '/integracoes/artax/sincronizar', {})).status, 403);
    assert.equal((await api(all, 'POST', '/tipos-funcionario', { nome: 'Elevação' })).status, 403);
    assert.equal((await api(manager, 'POST', '/tipos-funcionario', { nome: 'Escopo inválido', gestao: { ativa: true, abas: ['empresas'] } })).status, 400);
    assert.equal((await api(all, 'PUT', '/limpezas/regras', { minFotosConclusao: 0 })).status, 200);
    assert.equal((await api(all, 'PUT', '/financeiro/config', { valorPadrao: 6 })).status, 200);
    const catalog = await api(all, 'POST', '/servicos', { nome: 'Serviço adicional', ativo: true, valorPadrao: 0, tempoMinimoMin: 5 });
    assert.equal(catalog.status, 201, JSON.stringify(catalog));
    assert.equal((await api(all, 'PATCH', '/servicos/' + catalog.body.id, { nome: 'Serviço revisado' })).status, 200);
    assert.equal((await api(all, 'PUT', '/servico-quarto/config', { habilitado: true })).status, 200);
    const createdRoom = await api(all, 'POST', '/quartos', { numero: '888' }); assert.equal(createdRoom.status, 201, JSON.stringify(createdRoom));
    assert.equal((await api(all, 'PATCH', '/quartos/' + createdRoom.body.id, { nome: 'Quarto de teste' })).status, 200);
    assert.equal((await api(all, 'POST', '/quartos/' + createdRoom.body.id + '/qr/regenerar', {})).status, 200);
    const paidId = 'payment-type-scope'; await tenant.collection('limpezas').doc(paidId).set({ status: 'concluida', valor: 6, valorAplicado: 6, pago: false, camareiraId: ordinary.uid });
    assert.equal((await api(all, 'POST', '/financeiro/pagamentos', { itens: [{ tipo: 'limpeza', id: paidId }], pago: true })).status, 200);
    assert.equal((await api(all, 'POST', '/limpezas/pagamento', { ids: [paidId], pago: false })).status, 200);
    const staleFinance = { ...(await api(all, 'GET', '/auth/me')).body.usuario, uid: all.uid, gestaoOperacional: true };
    await changeTabs(allType, ABAS_GESTAO.filter(aba => aba !== 'financeiro'));
    await assert.rejects(finances.marcarPagamentoRegistros(tenant.id, [{ tipo: 'limpeza', id: paidId }], true, all.uid, staleFinance), { status: 403 });
    await assert.rejects(cleanings.marcarPagamento(tenant.id, [paidId], true, all.uid, staleFinance), { status: 403 });
    assert.equal((await tenant.collection('limpezas').doc(paidId).get()).data().pago, false);
    await tenant.collection('tipos_funcionario').doc(allType.id).update({ ativo: false });
    assert.ok([400, 403].includes((await api(all, 'GET', '/financeiro/config')).status));
  });
});
