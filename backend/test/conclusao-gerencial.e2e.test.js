/** Actual API + ledger, isolated demonstration Auth/Firestore only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';

const enabled = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].every(key => /^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] || ''));
test('management attests directed work once and credits only its responsible maid', { skip: !enabled, timeout: 120000 }, async t => {
  const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `management-completion@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
    JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', RECORRENCIAS_JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ENCRYPTION_KEY: '22'.repeat(32) });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, ...args) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'External transport forbidden');
    return originalFetch(input, ...args);
  };
  const { db, auth } = await import('../src/config/firebase.js');
  const { createApp } = await import('../src/app.js');
  const finances = await import('../src/services/financeiro.service.js');
  const tenant = db.collection('empresas').doc('management-completion-' + randomUUID()), col = name => tenant.collection(name), actors = [];
  await tenant.set({ nome: 'Completion fixture', ativo: true });
  await col('config').doc('operacao').set({ minFotosConclusao: 3 });
  await col('tipos_funcionario').doc('supervisao').set({ nome: 'Governanta', ativo: true, funcaoOperacional: 'camareira', gestao: { ativa: true, abas: ['solicitacoes'] } });
  for (const id of ['limpeza', 'arrumacao']) await col('servicos').doc(id).set({ nome: id, ativo: true, valorPadrao: 99, tempoMinimoMin: 5 });
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => {
    server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await db.recursiveDelete(tenant);
    await Promise.all(actors.map(async actor => { await auth.deleteUser(actor.uid); await db.collection('usuarios').doc(actor.uid).delete(); }));
    globalThis.fetch = originalFetch;
  });
  async function actor(role, tipoFuncionarioId = 'camareira', empresaId = tenant.id) {
    const email = randomUUID() + '@completion.test', account = await auth.createUser({ email, password: 'completion-fixture-123' });
    const user = { uid: account.uid, role, empresaId }; actors.push(user);
    await auth.setCustomUserClaims(user.uid, { role, empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome: role, role, empresaId, ativo: true, tipoFuncionarioId });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'completion-fixture-123', returnSecureToken: true }),
    }); assert.equal(response.status, 200); user.token = (await response.json()).idToken; return user;
  }
  const manager = await actor('gestor'), maid = await actor('camareira'), gov = await actor('camareira', 'supervisao');
  async function post(user, id, body = { camareiraIdEsperada: maid.uid }, action = 'concluir-gestao') {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/limpezas/${id}/${action}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + user.token }, body: JSON.stringify(body),
    }); return { status: response.status, body: await response.json() };
  }
  async function job(id, patch = {}) {
    await col('quartos').doc(id).set({ numero: id, ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: id, limpezaRevisao: 1 });
    await col('limpezas').doc(id).set({ quartoId: id, quartoNumero: id, servicoId: 'limpeza', servicoNome: 'Limpeza',
      origem: 'manual', atribuicao: 'manual', status: 'pendente', camareiraId: maid.uid, camareiraNome: 'Ana', solicitadoPor: manager.uid,
      solicitadoEm: new Date(), iniciadoEm: null, valorAplicado: 6, valor: null, pago: false, artaxPendente: false, artaxVersao: 0, ...patch });
  }
  await t.test('pending directed service closes without a fabricated start or photo and preserves the agreed price', async () => {
    await job('pending');
    const result = await post(manager, 'pending', { camareiraIdEsperada: maid.uid, valor: 1000, pago: true });
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.equal(result.body.status, 'concluida'); assert.equal(result.body.iniciadoEm, null); assert.equal(result.body.valor, 6);
    assert.equal(result.body.pago, false); assert.equal(result.body.concluidoPor, manager.uid); assert.equal(result.body.conclusaoModo, 'gestao');
    assert.equal((await col('quartos').doc('pending').get()).data().statusLimpeza, 'limpo');
    assert.equal((await col('quartos').doc('pending').get()).data().limpezaAtivaId, null);
    const ledger = await finances.lancamentos(tenant.id, { camareiraId: maid.uid });
    assert.equal(ledger.filter(record => record.id === 'pending').length, 1); assert.equal(ledger.find(record => record.id === 'pending').valor, 6);
    assert.equal(ledger.find(record => record.id === 'pending').pago, false);
    assert.equal((await finances.lancamentos(tenant.id, { camareiraId: manager.uid })).length, 0);
  });
  await t.test('concurrent submissions and a late retry never duplicate or change completion/payment', async () => {
    await job('concurrent', { servicoId: 'arrumacao', valorAplicado: 3 });
    const results = await Promise.all([post(manager, 'concurrent'), post(manager, 'concurrent')]);
    for (const result of results) assert.equal(result.status, 200, JSON.stringify(result));
    const ref = col('limpezas').doc('concurrent'), before = (await ref.get()).data();
    await ref.update({ pago: true }); await post(manager, 'concurrent');
    const after = (await ref.get()).data(); assert.deepEqual(after.concluidoEm, before.concluidoEm); assert.equal(after.pago, true);
    assert.equal((await finances.lancamentos(tenant.id, { camareiraId: maid.uid })).filter(record => record.id === 'concurrent').length, 1);
  });
  await t.test('regular maid cannot bypass her clock via endpoint or request flags', async () => {
    const started = new Date(); await job('clock', { status: 'em_andamento', iniciadoEm: started, tempoMinimoMinAplicado: 5, conclusaoLiberadaEm: new Date(+started + 300000) });
    assert.equal((await post(maid, 'clock')).status, 403);
    assert.equal((await post(maid, 'clock', { gestao: true, ignorarTempo: true }, 'concluir')).status, 400);
    assert.equal((await col('limpezas').doc('clock').get()).data().status, 'em_andamento');
  });
  await t.test('delegated governor closes running work and frees its own guard, preserving original start/photos', async () => {
    const started = new Date(); await job('running', { status: 'em_andamento', iniciadoEm: started, execucaoRevisao: 4, fotos: [{ id: 'proof' }] });
    await col('execucoes_camareiras').doc(maid.uid).set({ tipo: 'limpeza', id: 'running', revisao: 4, trabalho: { tipo: 'limpeza', id: 'running', status: 'em_andamento' } });
    const result = await post(gov, 'running'); assert.equal(result.status, 200, JSON.stringify(result));
    const record = (await col('limpezas').doc('running').get()).data(); assert.equal(record.iniciadoEm.toMillis(), +started); assert.deepEqual(record.fotos, [{ id: 'proof' }]);
    assert.equal((await col('execucoes_camareiras').doc(maid.uid).get()).data().id, null);
  });
  await t.test('accepted work from each operational origin closes and credits its maid once', async () => {
    for (const origem of ['manual', 'checkout', 'artax']) {
      const id = 'accepted-' + origem;
      await job(id, { origem, atribuicao: 'aceite', status: 'em_andamento', iniciadoEm: new Date() });
      const result = await post(manager, id);
      assert.equal(result.status, 200, JSON.stringify(result));
      assert.equal(result.body.status, 'concluida');
      assert.equal(result.body.conclusaoModo, 'gestao');
      assert.equal((await col('quartos').doc(id).get()).data().statusLimpeza, 'limpo');
      assert.equal((await post(manager, id)).status, 200);
      const ledger = await finances.lancamentos(tenant.id, { camareiraId: maid.uid });
      assert.equal(ledger.filter(record => record.id === id).length, 1);
      assert.equal(ledger.find(record => record.id === id).valor, 6);
    }
  });
  await t.test('closing queued work does not release a different running job', async () => {
    const guard = { tipo: 'demanda', id: 'other', revisao: 9, trabalho: { tipo: 'demanda', id: 'other', status: 'em_andamento' } };
    await col('execucoes_camareiras').doc(maid.uid).set(guard); await job('queued');
    assert.equal((await post(manager, 'queued')).status, 200); assert.deepEqual((await col('execucoes_camareiras').doc(maid.uid).get()).data(), guard);
  });
  await t.test('changed owner, guest, open queue, cancelled record and stale room pointer are rejected', async () => {
    for (const [id, patch] of [['changed', { camareiraId: gov.uid }], ['guest', { pedidoQuartoId: 'guest' }], ['team', { camareiraId: null }], ['cancelled', { status: 'cancelada' }]]) {
      await job(id, patch); const before = (await col('limpezas').doc(id).get()).data();
      assert.notEqual((await post(manager, id)).status, 200); assert.deepEqual((await col('limpezas').doc(id).get()).data(), before);
    }
    await job('stale'); await col('quartos').doc('stale').update({ limpezaAtivaId: 'newer' });
    assert.equal((await post(manager, 'stale')).status, 409);
  });
  await t.test('revoked delegated permission takes effect with the same token; foreign tenant has no access', async () => {
    await job('revoked'); await col('tipos_funcionario').doc('supervisao').update({ gestao: { ativa: false, abas: [] } });
    assert.equal((await post(gov, 'revoked')).status, 403);
    const foreignTenant = db.collection('empresas').doc('foreign-completion-' + randomUUID());
    await foreignTenant.set({ ativo: true });
    try {
      const foreign = await actor('gestor', 'camareira', foreignTenant.id);
      assert.equal((await post(foreign, 'revoked')).status, 404);
      assert.equal((await col('limpezas').doc('revoked').get()).data().status, 'pendente');
    } finally { await foreignTenant.delete(); }
  });
});
