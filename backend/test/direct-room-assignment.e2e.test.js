/** Direct room requests use emulator tenants and a loopback notification stub only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
import { createServer } from 'node:http';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const notifications = [];
const transport = createServer(async (req, res) => { let raw = ''; for await (const chunk of req) raw += chunk; notifications.push(JSON.parse(raw)); res.writeHead(200); res.end('{}'); });
transport.listen(0, '127.0.0.1'); await new Promise(resolve => transport.once('listening', resolve));
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `direct-rooms@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  ENCRYPTION_KEY: 'direct-rooms-emulator-only', JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false',
  WHATSAPP_DRIVER: 'webhook', WHATSAPP_WEBHOOK_URL: `http://127.0.0.1:${transport.address().port}/notify`,
  ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1', PUBLIC_APP_URL: 'https://frontend.test',
});
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.port === '1') { externalCalls++; throw Error('External transport forbidden'); }
  return originalFetch(input, ...args);
};
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('gestão direciona quartos com disponibilidade real e fila pessoal protegida', { timeout: 120000 }, async t => {
  const suffix = randomUUID(), tenant = db.collection('empresas').doc('direct-' + suffix), other = db.collection('empresas').doc('direct-other-' + suffix), uids = [];
  let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    transport.closeAllConnections(); await new Promise(resolve => transport.close(resolve));
    await Promise.all([db.recursiveDelete(tenant), db.recursiveDelete(other)]);
    await Promise.all(uids.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0);
  });
  await Promise.all([tenant.set({ nome: 'Direct fixtures', ativo: true }), other.set({ nome: 'Other fixtures', ativo: true })]);
  await tenant.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 6, tempoMinimoMin: 5 });
  await tenant.collection('tipos_funcionario').doc('jardineiro').set({ nome: 'Jardineiro', ativo: true });
  async function actor(nome, { role = 'camareira', empresaId = tenant.id, ativo = true, tipoFuncionarioId, telefone } = {}) {
    const email = randomUUID() + '@direct.test', password = 'direct-fixture-only';
    const user = await auth.createUser({ email, password }); uids.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId: role === 'super_admin' ? null : empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome, email, role, empresaId, ativo, ...(tipoFuncionarioId ? { tipoFuncionarioId } : {}), ...(telefone ? { telefone } : {}) });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const data = await response.json(); assert.equal(response.status, 200, JSON.stringify(data));
    return { uid: user.uid, token: data.idToken };
  }
  const manager = await actor('Gestor', { role: 'gestor' }), admin = await actor('Administrador', { role: 'super_admin' });
  const free = await actor('Livre', { telefone: '5561999990011' }), cleaning = await actor('Limpando', { tipoFuncionarioId: 'camareira' }), busy = await actor('Em área'), otherMaid = await actor('Outra livre');
  const inactive = await actor('Inativa', { ativo: false }), foreign = await actor('Outra propriedade', { empresaId: other.id }), gardener = await actor('Jardineiro', { tipoFuncionarioId: 'jardineiro' });
  await Promise.all([
    tenant.collection('limpezas').doc('current-room').set({ camareiraId: cleaning.uid, status: 'em_andamento', quartoNumero: '101', servicoNome: 'Limpeza', iniciadoEm: new Date(), observacao: 'Private note' }),
    tenant.collection('limpezas').doc('pending-room').set({ camareiraId: cleaning.uid, status: 'pendente', quartoNumero: '102' }),
    tenant.collection('demandas').doc('current-area').set({ camareiraId: busy.uid, status: 'em_andamento', tipo: 'area', titulo: 'Cuidar do deck', areaNome: 'Deck', iniciadoEm: new Date() }),
    tenant.collection('demandas').doc('queued-oneoff').set({ camareiraId: busy.uid, status: 'pendente', tipo: 'avulsa', titulo: 'Próximo cuidado' }),
    tenant.collection('limpezas').doc('old-completed').set({ camareiraId: free.uid, status: 'concluida' }),
    other.collection('limpezas').doc('foreign-running').set({ camareiraId: free.uid, status: 'em_andamento' }),
  ]);
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(user, method, path, body, headers = {}) {
    const response = await fetch(base + path, { method, headers: { ...(user ? { Authorization: 'Bearer ' + user.token } : {}), 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const room = async id => tenant.collection('quartos').doc(id).set({ numero: id, tipo: 'Gold', statusLimpeza: 'sujo', ativo: true, artaxId: null, limpezaAtivaId: null });
  const request = fields => api(manager, 'POST', '/limpezas', { servicoId: 'limpeza', ...fields });

  await t.test('disponibilidade usa quartos e áreas, não expõe contatos e respeita tenant/perfil', async () => {
    assert.equal((await api(null, 'GET', '/limpezas/responsaveis')).status, 401);
    assert.equal((await api(free, 'GET', '/limpezas/responsaveis')).status, 403);
    const result = await api(manager, 'GET', '/limpezas/responsaveis', undefined, { 'X-Empresa-Id': other.id });
    assert.equal(result.status, 200); assert.ok(Number.isFinite(Date.parse(result.body.atualizadoEm)));
    assert.deepEqual(new Set(result.body.itens.map(item => item.uid)), new Set([free.uid, cleaning.uid, busy.uid, otherMaid.uid]));
    const byId = new Map(result.body.itens.map(item => [item.uid, item]));
    assert.equal(byId.get(free.uid).status, 'livre'); assert.equal(byId.get(free.uid).emAtendimento, null);
    assert.equal(byId.get(cleaning.uid).status, 'em_atendimento'); assert.equal(byId.get(cleaning.uid).pendentes, 1);
    assert.deepEqual(byId.get(cleaning.uid).emAtendimento, { tipo: 'limpeza', id: 'current-room', servicoNome: 'Limpeza', local: '101' });
    assert.deepEqual(byId.get(busy.uid).emAtendimento, { tipo: 'demanda', id: 'current-area', servicoNome: 'Cuidar do deck', local: 'Deck' });
    assert.equal(byId.get(busy.uid).pendentes, 1);
    for (const item of result.body.itens) assert.deepEqual(Object.keys(item).sort(), ['uid', 'nome', 'status', 'pendentes', 'emAtendimento'].sort());
    const empty = await api(admin, 'GET', '/limpezas/responsaveis', undefined, { 'X-Empresa-Id': other.id });
    assert.deepEqual(empty.body.itens.map(item => item.uid), [foreign.uid]);
    assert.equal(notifications.length, 0);
  });

  let assignedId;
  await t.test('solicitação direta nasce pendente, não inicia contador e notifica uma vez', async () => {
    await room('direct');
    const result = await request({ quartoId: 'direct', camareiraId: free.uid, observacao: 'Conferir toalhas' });
    assert.equal(result.status, 201); assert.equal(result.body.criada, true); assignedId = result.body.limpeza.id;
    assert.equal(result.body.limpeza.camareiraId, free.uid); assert.equal(result.body.limpeza.camareiraNome, 'Livre');
    assert.equal(result.body.limpeza.atribuicao, 'manual'); assert.equal(result.body.limpeza.status, 'pendente'); assert.equal(result.body.limpeza.iniciadoEm, null);
    assert.deepEqual((await api(free, 'GET', '/auth/execucao-ativa')).body, { execucao: null, trabalho: null });
    assert.equal(notifications.length, 1); assert.match(notifications[0].mensagem, /Conferir toalhas/);
    assert.equal((await api(otherMaid, 'POST', '/limpezas/assumir', { quartoId: 'direct' })).status, 409);
    const duplicate = await request({ quartoId: 'direct', camareiraId: otherMaid.uid });
    assert.equal(duplicate.status, 200); assert.equal(duplicate.body.criada, false); assert.equal(duplicate.body.limpeza.id, assignedId);
    assert.equal(duplicate.body.limpeza.camareiraId, free.uid); assert.equal(notifications.length, 1);
  });

  await t.test('destinos inválidos e funcionário desativado após consulta não criam serviço', async () => {
    await room('invalid-target');
    for (const uid of [inactive.uid, foreign.uid, gardener.uid, manager.uid, 'does-not-exist']) {
      assert.equal((await request({ quartoId: 'invalid-target', camareiraId: uid })).status, 403);
    }
    for (const uid of [42, [], {}, 'bad/id']) assert.equal((await request({ quartoId: 'invalid-target', camareiraId: uid })).status, 400);
    await db.collection('usuarios').doc(otherMaid.uid).update({ ativo: false });
    assert.equal((await request({ quartoId: 'invalid-target', camareiraId: otherMaid.uid })).status, 403);
    assert.equal((await tenant.collection('quartos').doc('invalid-target').get()).data().limpezaAtivaId, null);
    await db.collection('usuarios').doc(otherMaid.uid).update({ ativo: true });
    assert.equal(notifications.length, 1);
  });

  await t.test('camareira ocupada recebe fila sem mudar a execução nem poder iniciar duas', async () => {
    await room('queue');
    const before = (await tenant.collection('demandas').doc('current-area').get()).data();
    const result = await request({ quartoId: 'queue', camareiraId: busy.uid }); assert.equal(result.status, 201);
    assert.equal(result.body.limpeza.status, 'pendente'); assert.equal(result.body.limpeza.iniciadoEm, null);
    const current = (await api(busy, 'GET', '/auth/execucao-ativa')).body;
    assert.deepEqual(current.execucao, { tipo: 'demanda', id: 'current-area' });
    assert.equal((await api(busy, 'POST', `/limpezas/${result.body.limpeza.id}/iniciar`, {})).status, 409);
    assert.deepEqual((await tenant.collection('demandas').doc('current-area').get()).data(), before);
    assert.equal((await api(otherMaid, 'POST', `/limpezas/${result.body.limpeza.id}/iniciar`, {})).status, 403);
  });

  await t.test('sem seleção preserva fila pública; concorrência cria e notifica só uma atribuição', async () => {
    await room('public'); const publicRequest = await request({ quartoId: 'public' });
    assert.equal(publicRequest.status, 201); assert.equal(publicRequest.body.limpeza.camareiraId, null);
    assert.equal((await api(otherMaid, 'POST', '/limpezas/assumir', { quartoId: 'public' })).status, 200);
    await room('race'); const before = notifications.length;
    const results = await Promise.all([request({ quartoId: 'race', camareiraId: free.uid }), request({ quartoId: 'race', camareiraId: free.uid })]);
    assert.deepEqual(results.map(result => result.status).sort(), [200, 201]);
    assert.equal(results[0].body.limpeza.id, results[1].body.limpeza.id); assert.equal(notifications.length, before + 1);
    assert.equal((await tenant.collection('limpezas').where('quartoId', '==', 'race').get()).size, 1);
  });
});
