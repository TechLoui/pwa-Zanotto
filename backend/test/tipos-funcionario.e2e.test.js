/** Employee types and Auth bindings: isolated demonstration emulators only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
  client_email: `types@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console' });
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => { const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) { externalCalls++; throw Error('External transport forbidden'); }
  return originalFetch(input, ...args); };
const { db, auth } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('tipos de funcionário mantêm autorização, vínculos válidos e compatibilidade', { timeout: 120000 }, async t => {
  const suffix = randomUUID(), tenants = ['types-' + suffix, 'types-other-' + suffix], users = [];
  const tenant = db.collection('empresas').doc(tenants[0]), foreign = db.collection('empresas').doc(tenants[1]);
  await Promise.all([tenant.set({ nome: 'Tipos locais', ativo: true }), foreign.set({ nome: 'Outra propriedade', ativo: true })]);
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await Promise.all([db.recursiveDelete(tenant), db.recursiveDelete(foreign)]);
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid).catch(() => {}); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function signIn(email) { const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'fixture-types-only', returnSecureToken: true }) });
    assert.equal(response.status, 200); return (await response.json()).idToken; }
  async function actor(role, empresaId = tenant.id) { const email = randomUUID() + '@types.test', user = await auth.createUser({ email, password: 'fixture-types-only' }); users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId }); await db.collection('usuarios').doc(user.uid).set({ nome: role, email, role, empresaId, ativo: true });
    return { uid: user.uid, token: await signIn(email) }; }
  const [manager, maid, other] = await Promise.all([actor('gestor'), actor('camareira'), actor('gestor', foreign.id)]);
  async function api(user, method, path, body) { const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: response.status, body: await response.json() }; }
  let gardener, employee, employeeEmail;
  await t.test('fallback legado é somente leitura e CRUD exige gestão', async () => {
    const result = await api(manager, 'GET', '/tipos-funcionario'); assert.equal(result.status, 200);
    assert.deepEqual(result.body, [{ id: 'camareira', nome: 'Camareira', ativo: true, sistema: true, funcaoOperacional: 'camareira', gestao: { ativa: false, abas: [] }, permissoes: { quartos: true, servicoQuarto: true } }]);
    assert.equal((await tenant.collection('tipos_funcionario').get()).size, 0);
    assert.equal((await api(maid, 'GET', '/tipos-funcionario')).status, 403);
    assert.equal((await api(maid, 'POST', '/tipos-funcionario', { nome: 'Jardineiro' })).status, 403);
    const me = (await api(maid, 'GET', '/auth/me')).body.usuario;
    assert.equal(me.tipoFuncionarioId, 'camareira'); assert.equal(me.tipoFuncionarioNome, 'Camareira'); assert.equal(me.permissoesOperacionais.quartos, true);
  });
  await t.test('nomes reservados e duplicados não criam dois tipos, inclusive concorrente', async () => {
    assert.equal((await api(manager, 'POST', '/tipos-funcionario', { nome: 'camareira' })).status, 409);
    const results = await Promise.all([1, 2].map(() => api(manager, 'POST', '/tipos-funcionario', { nome: 'Jardineiro' })));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]); gardener = results.find(result => result.status === 201).body;
    assert.deepEqual(gardener.permissoes, { quartos: false, servicoQuarto: false });
    assert.equal((await api(other, 'GET', '/tipos-funcionario')).body.length, 1);
    assert.equal((await api(other, 'PATCH', '/tipos-funcionario/' + gardener.id, { nome: 'Outro' })).status, 404);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/camareira', { ativo: false })).status, 400);
  });
  await t.test('cadastro atribui tipo sem criar papel Firebase novo', async () => {
    employeeEmail = randomUUID() + '@types.test';
    const response = await api(manager, 'POST', '/usuarios', { nome: 'Funcionário de teste', email: employeeEmail, senha: 'fixture-types-only', role: 'camareira', tipoFuncionarioId: gardener.id });
    assert.equal(response.status, 201); employee = response.body; users.push(employee.uid);
    assert.equal(employee.tipoFuncionarioNome, 'Jardineiro'); assert.equal(employee.role, 'camareira');
    const account = await auth.getUser(employee.uid); assert.equal(account.customClaims.role, 'camareira');
    assert.equal((await api(manager, 'GET', '/usuarios')).body.find(row => row.uid === employee.uid).tipoFuncionarioId, gardener.id);
    const token = await signIn(employeeEmail), me = (await api({ token }, 'GET', '/auth/me')).body.usuario;
    assert.deepEqual(me.permissoesOperacionais, { quartos: false, servicoQuarto: false });
  });
  await t.test('tipo estrangeiro/inválido é recusado antes de criar ou reativar acesso', async () => {
    await foreign.collection('tipos_funcionario').doc('foreign-type').set({ nome: 'Estrangeiro', ativo: true });
    for (const tipoFuncionarioId of ['', 'foreign-type', '../outside']) {
      const email = randomUUID() + '@types.test';
      assert.equal((await api(manager, 'POST', '/usuarios', { nome: 'Teste inválido', email, senha: 'fixture-types-only', role: 'camareira', tipoFuncionarioId })).status, 400);
      await assert.rejects(auth.getUserByEmail(email), error => error.code === 'auth/user-not-found');
    }
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + employee.uid, { tipoFuncionarioId: 'foreign-type' })).status, 400);
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + employee.uid, { ativo: 'true' })).status, 400);
    assert.equal((await api(manager, 'POST', '/usuarios', { nome: 'Gestor', email: randomUUID() + '@types.test', senha: 'fixture-types-only', role: 'gestor', tipoFuncionarioId: gardener.id })).status, 400);
  });
  await t.test('tipo com funcionário ativo não desativa; histórico e vínculo permanecem', async () => {
    await tenant.collection('demandas').doc('historic').set({ camareiraId: employee.uid, camareiraNome: employee.nome, tipoFuncionarioNome: 'Jardineiro', status: 'concluida', valor: 0 });
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/' + gardener.id, { ativo: false })).status, 409);
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + employee.uid, { ativo: false })).status, 200);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/' + gardener.id, { ativo: false })).status, 200);
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + employee.uid, { ativo: true })).status, 400);
    assert.equal((await auth.getUser(employee.uid)).disabled, true);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/' + gardener.id, { nome: 'Cuidados do jardim', ativo: true })).status, 200);
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + employee.uid, { ativo: true })).status, 200);
    assert.equal((await tenant.collection('demandas').doc('historic').get()).data().tipoFuncionarioNome, 'Jardineiro');
    assert.equal((await api(manager, 'GET', '/usuarios')).body.find(row => row.uid === employee.uid).tipoFuncionarioNome, 'Cuidados do jardim');
  });
  await t.test('campos pessoais inválidos não alteram perfil nem conta Auth', async () => {
    const ref = db.collection('usuarios').doc(employee.uid), before = (await ref.get()).data(), authBefore = await auth.getUser(employee.uid);
    for (const payload of [{ nome: {} }, { nome: '' }, { telefone: {} }, { telefone: 'abc' }]) {
      assert.equal((await api(manager,'PATCH','/usuarios/'+employee.uid,payload)).status,400);
      assert.deepEqual((await ref.get()).data(),before); assert.equal((await auth.getUser(employee.uid)).displayName,authBefore.displayName);
    }
    assert.equal((await api(manager,'PATCH','/usuarios/'+employee.uid,{telefone:'+55 (62) 99999-0000'})).status,200);
    assert.equal((await api(manager,'PATCH','/usuarios/'+employee.uid,{telefone:null})).status,200);
  });
  await t.test('cadastro concorrente à desativação nunca cria vínculo ativo com tipo inativo', async () => {
    const type = (await api(manager, 'POST', '/tipos-funcionario', { nome: 'Apoio ' + randomUUID().slice(0, 5) })).body;
    const email = randomUUID() + '@types.test';
    const [created, disabled] = await Promise.all([
      api(manager, 'POST', '/usuarios', { nome: 'Concorrente', email, senha: 'fixture-types-only', role: 'camareira', tipoFuncionarioId: type.id }),
      api(manager, 'PATCH', '/tipos-funcionario/' + type.id, { ativo: false }),
    ]);
    const record = (await tenant.collection('tipos_funcionario').doc(type.id).get()).data();
    if (created.status === 201) { users.push(created.body.uid); assert.equal(disabled.status, 409); assert.equal(record.ativo, true); }
    else { assert.equal(created.status, 400); assert.equal(disabled.status, 200); assert.equal(record.ativo, false); await assert.rejects(auth.getUserByEmail(email), error => error.code === 'auth/user-not-found'); }
  });
});
