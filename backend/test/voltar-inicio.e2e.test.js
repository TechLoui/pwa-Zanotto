/** Pre-start navigation and required cancellation reasons: isolated local emulators only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
  client_email: `pending-back@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ENCRYPTION_KEY: 'pending-back-fixture', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1' });
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => { const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) { externalCalls++; throw Error('External HTTP forbidden'); }
  return originalFetch(input, ...args); };
const { db, auth } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('return before starting preserves pending work while started work requires justified cancellation', { timeout: 120000 }, async t => {
  const companies = [], users = [], server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve)); const base = `http://127.0.0.1:${server.address().port}/api`;
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await Promise.all(companies.map(ref => db.recursiveDelete(ref)));
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0); });
  async function actor(empresaId, name, role = 'camareira') {
    const email = `${name}-${randomUUID()}@pending-back.test`, user = await auth.createUser({ email, password: 'pending-back-fixture-123' }); users.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome: name, email, role, empresaId, ativo: true });
    const login = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'pending-back-fixture-123', returnSecureToken: true }) });
    assert.equal(login.status, 200); return { uid: user.uid, empresaId, role, token: (await login.json()).idToken };
  }
  async function fixture() {
    const empresa = db.collection('empresas').doc('pending-back-' + randomUUID()); companies.push(empresa);
    await empresa.set({ ativo: true, nome: 'Pending back fixture' });
    await empresa.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, tempoMinimoMin: 5, valorPadrao: 0 });
    await empresa.collection('config').doc('operacao').set({ minFotosConclusao: 1 });
    const [maid, other, manager] = await Promise.all([actor(empresa.id, 'Ana'), actor(empresa.id, 'Bia'), actor(empresa.id, 'Gestor', 'gestor')]);
    const guard = empresa.collection('execucoes_camareiras').doc(maid.uid);
    async function work(tipo, id, fields = {}) {
      const record = empresa.collection(tipo === 'limpeza' ? 'limpezas' : 'demandas').doc(id);
      await record.set({ status: 'pendente', camareiraId: maid.uid, camareiraNome: 'Ana', solicitadoEm: new Date(), iniciadoEm: null, fotos: [],
        ...(tipo === 'limpeza' ? { quartoId: id, quartoNumero: id, servicoId: 'limpeza', servicoNome: 'Limpeza', artaxPendente: false, artaxVersao: 0 }
          : { areaId: 'deck', areaNome: 'Deck', titulo: 'Organizar', descricao: 'Organizar cadeiras', tempoMinimoMin: 5, valorAplicado: 0 }), ...fields });
      if (tipo === 'limpeza') await empresa.collection('quartos').doc(id).set({ numero: id, tipo: 'Suite', ativo: true, artaxId: null, statusLimpeza: 'sujo', limpezaAtivaId: id, limpezaRevisao: 0 });
      return record;
    }
    async function focus(tipo, id) { await guard.set({ tipo: null, id: null, revisao: 0, trabalho: { tipo, id, status: 'pendente' } }); }
    return { empresa, maid, other, manager, guard, work, focus };
  }
  async function api(user, method, path, body, headers = {}) {
    const response = await fetch(base + path, { method, headers: { Authorization: `Bearer ${user.token}`, 'Content-Type': 'application/json', ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const state = async user => (await api(user, 'GET', '/auth/execucao-ativa')).body;
  const back = (user, tipo, id) => api(user, 'POST', '/auth/voltar-inicio', { tipo, id });
  const path = (tipo, id) => `/${tipo === 'limpeza' ? 'limpezas' : 'demandas'}/${id}`;

  await t.test('back clears only focus, survives login recovery, is idempotent and preserves room and assignment', async () => {
    const f = await fixture(), ref = await f.work('limpeza', '10'); await f.focus('limpeza', '10');
    const before = (await ref.get()).data(), roomRef = f.empresa.collection('quartos').doc('10'), roomBefore = (await roomRef.get()).data();
    const response = await back(f.maid, 'limpeza', '10'); assert.equal(response.status, 200); assert.deepEqual(response.body, { execucao: null, trabalho: null });
    assert.deepEqual((await ref.get()).data(), before); assert.deepEqual((await roomRef.get()).data(), roomBefore);
    assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    assert.deepEqual((await api(f.maid, 'GET', '/auth/me')).body.atendimentoAtual, { execucao: null, trabalho: null });
    const guardBefore = (await f.guard.get()).data(); assert.equal((await back(f.maid, 'limpeza', '10')).status, 200);
    assert.deepEqual((await f.guard.get()).data(), guardBefore);
    await f.work('limpeza', '02'); assert.equal((await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: '02' })).status, 200);
    assert.deepEqual((await state(f.maid)).trabalho, { tipo: 'limpeza', id: '02' });
    assert.equal((await ref.get()).data().camareiraId, f.maid.uid); assert.equal((await ref.get()).data().status, 'pendente');
  });
  await t.test('a returned job cannot start from a late request until explicitly selected again', async () => {
    const f = await fixture(); await f.work('limpeza', '10'); await f.focus('limpeza', '10');
    assert.equal((await back(f.maid, 'limpeza', '10')).status, 200);
    const delayed = await api(f.maid, 'POST', '/limpezas/10/iniciar', {}); assert.equal(delayed.status, 409); assert.equal(delayed.body.details.codigo, 'TRABALHO_NAO_SELECIONADO');
    assert.equal((await api(f.maid, 'POST', '/limpezas/assumir', { quartoId: '10' })).status, 200);
    assert.equal((await api(f.maid, 'POST', '/limpezas/10/iniciar', {})).status, 200);
    const before = (await f.empresa.collection('limpezas').doc('10').get()).data();
    assert.equal((await back(f.maid, 'limpeza', '10')).status, 409); assert.deepEqual((await f.empresa.collection('limpezas').doc('10').get()).data(), before);
  });
  await t.test('legacy pending focus gets an empty sentinel, and a legacy running service prevents returning', async () => {
    const f = await fixture(); await f.work('demanda', 'area');
    assert.equal((await back(f.maid, 'demanda', 'area')).status, 200); assert((await f.guard.get()).exists); assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    await f.guard.delete(); await f.work('limpeza', 'running', { status: 'em_andamento', iniciadoEm: new Date() });
    assert.equal((await back(f.maid, 'demanda', 'area')).status, 409); assert.equal((await f.guard.get()).exists, false);
  });
  await t.test('stale focus, wrong owner, tenant, profile and malformed identities cannot release work', async () => {
    const f = await fixture(); await f.work('limpeza', 'old'); await f.work('demanda', 'new'); await f.focus('demanda', 'new');
    const before = (await f.guard.get()).data(); assert.equal((await back(f.maid, 'limpeza', 'old')).status, 409); assert.deepEqual((await f.guard.get()).data(), before);
    assert.equal((await back(f.other, 'demanda', 'new')).status, 403); assert.equal((await back(f.manager, 'demanda', 'new')).status, 403);
    assert.equal((await api(f.maid, 'POST', '/auth/voltar-inicio', { tipo: 'toString', id: 'new' })).status, 400);
    assert.equal((await api(f.maid, 'POST', '/auth/voltar-inicio', { tipo: 'demanda', id: '../new' })).status, 400);
    const foreign = await fixture(); assert.equal((await back(foreign.maid, 'demanda', 'new')).status, 404);
    await db.collection('usuarios').doc(f.maid.uid).update({ ativo: false }); assert.equal((await back(f.maid, 'demanda', 'new')).status, 403);
    assert.deepEqual((await f.guard.get()).data(), before);
  });
  await t.test('in-progress work of either kind blocks returning another pending service', async () => {
    for (const runningType of ['limpeza', 'demanda']) {
      const f = await fixture(); await f.work(runningType, 'running', { status: 'em_andamento', iniciadoEm: new Date() });
      const ref = await f.work(runningType === 'limpeza' ? 'demanda' : 'limpeza', 'pending');
      const response = await back(f.maid, runningType === 'limpeza' ? 'demanda' : 'limpeza', 'pending'); assert.equal(response.status, 409); assert.equal(response.body.details.codigo, 'EXECUCAO_JA_EM_ANDAMENTO');
      assert.equal((await ref.get()).data().status, 'pendente');
    }
  });
  await t.test('simultaneous start versus back has only one winner and does not lose the running guard', async () => {
    const f = await fixture(); await f.work('limpeza', 'race'); await f.focus('limpeza', 'race');
    const [start, returned] = await Promise.all([api(f.maid, 'POST', '/limpezas/race/iniciar', {}), back(f.maid, 'limpeza', 'race')]);
    assert.deepEqual([start.status, returned.status].sort(), [200, 409]);
    const current = await state(f.maid), record = (await f.empresa.collection('limpezas').doc('race').get()).data();
    if (start.status === 200) { assert.equal(record.status, 'em_andamento'); assert.deepEqual(current.execucao, { tipo: 'limpeza', id: 'race' }); }
    else { assert.equal(record.status, 'pendente'); assert.deepEqual(current, { execucao: null, trabalho: null }); }
  });
  await t.test('own room and area cancellation reject four trimmed characters and accept five', async () => {
    for (const tipo of ['limpeza', 'demanda']) {
      const f = await fixture(), ref = await f.work(tipo, 'cancel'); await f.focus(tipo, 'cancel');
      assert.equal((await api(f.maid, 'POST', path(tipo, 'cancel') + '/iniciar', {})).status, 200);
      const before = (await ref.get()).data(), guardBefore = (await f.guard.get()).data();
      const invalid = await api(f.maid, 'POST', path(tipo, 'cancel') + '/cancelar', { motivo: '  abcd  ' }); assert.equal(invalid.status, 400);
      assert.deepEqual((await ref.get()).data(), before); assert.deepEqual((await f.guard.get()).data(), guardBefore);
      assert.equal((await api(f.maid, 'POST', path(tipo, 'cancel') + '/cancelar', { motivo: '  abcde  ' })).status, 200);
      const result = (await ref.get()).data(); assert.equal(result.status, 'cancelada'); assert.equal(result.motivoCancelamento, 'abcde');
      assert.deepEqual(await state(f.maid), { execucao: null, trabalho: null });
    }
  });
  await t.test('legacy cancellation requests also enforce the same five-character minimum', async () => {
    const f = await fixture(), ref = await f.work('demanda', 'request');
    const before = (await ref.get()).data(); assert.equal((await api(f.maid, 'POST', '/demandas/request/solicitar-cancelamento', { motivo: '1234' })).status, 400);
    assert.deepEqual((await ref.get()).data(), before); assert.equal((await api(f.maid, 'POST', '/demandas/request/solicitar-cancelamento', { motivo: ' 12345 ' })).status, 200);
    assert.equal((await ref.get()).data().pedidoCancelamento.motivo, '12345');
  });
});
