/** Camareira Adm is scoped operational management, never an account/admin role. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
  client_email: `maid-admin@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1' });
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => { const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.port === '1') { externalCalls++; throw Error('External transport forbidden'); }
  return originalFetch(input, ...args); };
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('Camareira Adm gerencia a operação sem ganhar acessos de administração geral', { timeout: 120000 }, async t => {
  const suffix = randomUUID(), tenant = db.collection('empresas').doc('maid-admin-' + suffix), other = db.collection('empresas').doc('maid-admin-other-' + suffix), users = [];
  await Promise.all([tenant.set({ nome: 'Maid admin fixture', ativo: true }), other.set({ nome: 'Other fixture', ativo: true }),
    tenant.collection('tipos_funcionario').doc('jardineiro').set({ nome: 'Jardineiro', ativo: true }),
    tenant.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 6, tempoMinimoMin: 5 }),
    tenant.collection('tipos_funcionario').doc('governanta').set({ nome: 'Governanta', ativo: true, funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['demandas','quartos'] } }),
    other.collection('tipos_funcionario').doc('governanta').set({ nome: 'Governanta', ativo: true, funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['demandas','quartos'] } })]);
  async function actor(nome, { role = 'camareira', empresaId = tenant.id, ativo = true, tipoFuncionarioId = 'camareira', camareiraAdmin = false, forgedClaim = false } = {}) {
    if (camareiraAdmin && tipoFuncionarioId === 'camareira') tipoFuncionarioId = 'governanta';
    const email = randomUUID() + '@maid-admin.test', senha = 'maid-admin-fixture'; const user = await auth.createUser({ email, password: senha }); users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId, ...(forgedClaim ? { camareiraAdmin: true, gestaoOperacional: true } : {}) });
    await db.collection('usuarios').doc(user.uid).set({ nome, email, telefone: '+5561999991111', role, empresaId, ativo, tipoFuncionarioId, camareiraAdmin });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: senha, returnSecureToken: true }) });
    assert.equal(response.status, 200); return { uid: user.uid, token: (await response.json()).idToken };
  }
  const manager = await actor('Gestor', { role: 'gestor' }), maid = await actor('Camareira comum', { forgedClaim: true }), privileged = await actor('Camareira Adm', { camareiraAdmin: true });
  const gardener = await actor('Jardineiro', { tipoFuncionarioId: 'jardineiro', camareiraAdmin: true }), inactive = await actor('Inativa', { ativo: false, camareiraAdmin: true }), foreign = await actor('Outra propriedade', { empresaId: other.id, camareiraAdmin: true });
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await Promise.all([db.recursiveDelete(tenant), db.recursiveDelete(other)]);
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(user, method, path, body, headers = {}) { const response = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json', ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: response.status, body: await response.json() }; }
  async function room(id) { await tenant.collection('quartos').doc(id).set({ numero: id, tipo: 'Suíte Gold', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: null, artaxId: null }); }

  await t.test('perfil e roster live não aceitam claim adulterada, inativa, outro tipo ou tenant', async () => {
    for (const actor of [maid, gardener, inactive]) assert.equal((await api(actor, 'GET', '/usuarios/operacionais')).status, 403);
    const roster = await api(privileged, 'GET', '/usuarios/operacionais'); assert.equal(roster.status, 200);
    assert.deepEqual(roster.body.map(person => person.uid).sort(), [maid.uid, privileged.uid].sort());
    roster.body.forEach(person => { assert.equal(person.email, undefined); assert.equal(person.telefone, undefined); assert.equal(person.camareiraAdmin, undefined); });
    const foreignRoster = await api(foreign, 'GET', '/usuarios/operacionais', undefined, { 'X-Empresa-Id': tenant.id });
    assert.equal(foreignRoster.status, 200); assert.deepEqual(foreignRoster.body.map(person => person.uid), [foreign.uid]);
    assert.equal((await api(privileged, 'GET', '/auth/me')).body.usuario.camareiraAdmin, true);
    assert.equal((await api(gardener, 'GET', '/auth/me')).body.usuario.camareiraAdmin, false);
  });
  await t.test('permissão não dá finanças, integrações, configuração geral ou criação de usuários', async () => {
    for (const path of ['/financeiro/config', '/integracoes/artax/monitoramento', '/whatsapp/estado']) assert.equal((await api(privileged, 'GET', path)).status, 403, path);
    const support = await api(privileged, 'GET', '/usuarios'); assert.equal(support.status, 200); support.body.forEach(person => { assert.equal(person.email, undefined); assert.equal(person.telefone, undefined); });
    assert.equal((await api(privileged, 'PATCH', `/usuarios/${maid.uid}`, { camareiraAdmin: true })).status, 403);
    assert.equal((await api(privileged, 'POST', '/usuarios', { nome: 'Intrusão', email: 'blocked@test.invalid', senha: 'blocked', role: 'gestor' })).status, 403);
    assert.equal((await api(privileged, 'PUT', '/limpezas/regras', { minFotosConclusao: 0 })).status, 403);
    assert.equal((await api(privileged, 'POST', '/servicos', { nome: 'Intrusão' })).status, 403);
    assert.equal((await api(privileged, 'POST', '/tipos-funcionario', { nome: 'Intrusão' })).status, 403);
  });
  await t.test('Admin pode cadastrar área e direcionar quarto para outra camareira sem iniciar', async () => {
    assert.equal((await api(privileged, 'GET', '/servicos')).status, 200);
    assert.equal((await api(privileged, 'GET', '/tipos-funcionario')).body.length, 2);
    assert.equal((await api(privileged, 'POST', '/areas', { nome: 'Área local', tempoMinimoMin: 5 })).status, 201);
    await room('401'); const created = await api(privileged, 'POST', '/limpezas', { quartoId: '401', servicoId: 'limpeza', camareiraId: maid.uid });
    assert.equal(created.status, 201); assert.equal(created.body.limpeza.camareiraId, maid.uid); assert.equal(created.body.limpeza.status, 'pendente'); assert.equal(created.body.limpeza.iniciadoEm, null);
    await room('402'); assert.equal((await api(privileged, 'POST', '/limpezas', { quartoId: '402', camareiraId: gardener.uid })).status, 403);
  });
  await t.test('só gestão concede, e revogação ou troca de tipo vale com token anterior', async () => {
    assert.equal((await api(maid, 'PATCH', `/usuarios/${maid.uid}`, { camareiraAdmin: true })).status, 403);
    assert.equal((await api(manager, 'PATCH', `/usuarios/${maid.uid}`, { camareiraAdmin: 'on' })).status, 400);
    assert.equal((await api(manager, 'PATCH', `/usuarios/${maid.uid}`, { camareiraAdmin: true })).status, 400);
    assert.equal((await api(manager, 'PATCH', `/usuarios/${maid.uid}`, { tipoFuncionarioId: 'governanta' })).status, 200);
    assert.equal((await api(maid, 'GET', '/usuarios/operacionais')).status, 200);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/governanta', { gestao: { ativa: false, abas: [] } })).status, 200);
    assert.equal((await api(maid, 'GET', '/usuarios/operacionais')).status, 403);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/governanta', { gestao: { ativa: true, abas: ['demandas','quartos'] } })).status, 200);
    assert.equal((await api(manager, 'PATCH', `/usuarios/${privileged.uid}`, { tipoFuncionarioId: 'jardineiro' })).status, 200);
    assert.equal((await api(privileged, 'GET', '/auth/me')).body.usuario.camareiraAdmin, false);
    assert.equal((await api(privileged, 'GET', '/servicos')).status, 403);
  });
});
