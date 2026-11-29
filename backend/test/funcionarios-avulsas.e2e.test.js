/** Directed one-off tasks and room permissions: local emulators, no PMS/WhatsApp. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
  client_email: `oneoffs@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', SERVICO_QUARTO_JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1' });
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => { const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.port === '1') { externalCalls++; throw Error('External transport forbidden'); }
  return originalFetch(input, ...args); };
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');

test('funcionários recebem tarefas avulsas em fila pessoal e só Camareira pega quartos/hóspedes', { timeout: 120000 }, async t => {
  const suffix = randomUUID(), tenant = db.collection('empresas').doc('oneoffs-' + suffix), users = [];
  await tenant.set({ nome: 'Avulsas locais', ativo: true });
  await tenant.collection('config').doc('operacao').set({ minFotosConclusao: 1 });
  await tenant.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, valorPadrao: 6, tempoMinimoMin: 5 });
  const type = tenant.collection('tipos_funcionario').doc('jardineiro');
  await type.set({ nome: 'Jardineiro', ativo: true, permissoes: { quartos: true, servicoQuarto: true } }); // Stored flags cannot bypass the fixed policy.
  async function actor(nome, tipoFuncionarioId) { const email = randomUUID() + '@oneoffs.test', role = nome === 'Gestor' ? 'gestor' : 'camareira';
    const u = await auth.createUser({ email, password: 'oneoffs-fixture-only' }); users.push(u.uid);
    await auth.setCustomUserClaims(u.uid, { role, empresaId: tenant.id });
    await db.collection('usuarios').doc(u.uid).set({ nome, email, role, empresaId: tenant.id, ativo: true, ...(tipoFuncionarioId ? { tipoFuncionarioId } : {}) });
    const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`,
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'oneoffs-fixture-only', returnSecureToken: true }) });
    assert.equal(r.status, 200); return { uid: u.uid, token: (await r.json()).idToken }; }
  const [manager, gardener, maid] = await Promise.all([actor('Gestor'), actor('Jardineiro', 'jardineiro'), actor('Camareira')]);
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await db.recursiveDelete(tenant);
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0); });
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(user, method, path, body) { const r = await fetch(base + path, { method, headers: { Authorization: 'Bearer ' + user.token, 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); return { status: r.status, body: await r.json() }; }
  const create = fields => api(manager, 'POST', '/demandas', { tipo: 'avulsa', titulo: 'Cuidar das plantas', descricao: 'Conferir vasos e regar.', camareiraId: gardener.uid, ...fields });
  const state = async actor => (await api(actor, 'GET', '/auth/execucao-ativa')).body;
  async function ready(ref) { const start = Date.now() - 600000; const raw = (await ref.get()).data();
    await ref.update({ iniciadoEm: new Date(start), conclusaoLiberadaEm: new Date(start + raw.tempoMinimoMinAplicado * 60000), fotos: [{ id: 'proof', path: 'fixture-only' }] }); }
  let first, second;
  await t.test('tipos personalizados não ganham quartos/hóspedes nem com flags antigas adulteradas', async () => {
    await tenant.collection('quartos').doc('dirty').set({ numero: '101', statusLimpeza: 'sujo', ativo: true, artaxId: null, limpezaAtivaId: null });
    const me = (await api(gardener, 'GET', '/auth/me')).body.usuario;
    assert.deepEqual(me.permissoesOperacionais, { quartos: false, servicoQuarto: false });
    assert.equal((await api(gardener, 'GET', '/quartos')).status, 403);
    assert.equal((await api(gardener, 'GET', '/servico-quarto/fila')).status, 403);
    assert.equal((await api(gardener, 'POST', '/limpezas/assumir', { quartoId: 'dirty' })).status, 403);
    assert.equal((await api(gardener, 'POST', '/servico-quarto/pedidos/unknown/aceitar', {})).status, 403);
    assert.equal((await api(manager, 'POST', '/tipos-funcionario', { nome: 'Cozinheira', permissoes: { quartos: true } })).status, 400);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/jardineiro', { permissoes: { servicoQuarto: true } })).status, 400);
    assert.equal((await api(manager, 'PATCH', '/tipos-funcionario/camareira', { permissoes: { quartos: false } })).status, 400);
    assert.equal((await api(maid, 'GET', '/quartos')).status, 200);
  });
  await t.test('avulsa é direcionada e independente de catálogo/área, preço opcional zero', async () => {
    for (const camareiraId of [null, '', manager.uid]) assert.equal((await create({ camareiraId })).status, 400);
    const result = await create({ local: 'Jardim lateral', valor: 12.5 }); assert.equal(result.status, 201); first = result.body;
    assert.equal(first.tipo, 'avulsa'); assert.equal(first.areaId, null); assert.equal(first.areaNome, null); assert.equal(first.local, 'Jardim lateral');
    assert.equal(first.valorAplicado, 12.5); assert.equal(first.valor, null); assert.equal(first.tempoMinimoMin, 5);
    assert.equal(first.tipoFuncionarioNome, 'Jardineiro'); assert.equal(first.pago, false);
    const zero = await create({ titulo: 'Outra tarefa sem adicional' }); assert.equal(zero.body.valorAplicado, 0);
    assert.equal((await tenant.collection('areas').get()).size, 0);
    assert.ok((await api(gardener, 'GET', '/demandas')).body.some(row => row.id === first.id));
    assert.ok(!(await api(maid, 'GET', '/demandas')).body.some(row => row.id === first.id));
    assert.equal((await api(maid, 'GET', '/demandas/' + first.id)).status, 403);
    assert.equal((await api(maid, 'GET', `/demandas/${first.id}/fotos`)).status, 403);
  });
  await t.test('nova atribuição entra em fila pessoal sem interromper a execução atual', async () => {
    const selected = await api(gardener, 'POST', `/demandas/${first.id}/assumir`, {}); assert.equal(selected.status, 200);
    const started = await api(gardener, 'POST', `/demandas/${first.id}/iniciar`, { tempoMinimoMin: 0 }); assert.equal(started.status, 200);
    assert.equal(started.body.tempoMinimoMinAplicado, 5); const before = (await tenant.collection('demandas').doc(first.id).get()).data();
    const next = await create({ titulo: 'Poda avulsa', valor: 8, tempoMinimoMin: 7 }); assert.equal(next.status, 201); second = next.body;
    assert.deepEqual((await state(gardener)).execucao, { tipo: 'demanda', id: first.id });
    assert.equal((await api(gardener, 'POST', `/demandas/${second.id}/iniciar`, {})).status, 409);
    assert.deepEqual((await tenant.collection('demandas').doc(first.id).get()).data(), before);
    assert.equal((await api(gardener, 'GET', `/demandas/${first.id}/fotos`)).status, 200);
  });
  await t.test('mínimo/fotos protegem conclusão e valor histórico ignora preço enviado pelo cliente', async () => {
    assert.equal((await api(gardener, 'POST', `/demandas/${first.id}/concluir`, { valor: 999, ignorarTempo: true })).status, 400);
    const ref = tenant.collection('demandas').doc(first.id); await ready(ref);
    const done = await api(gardener, 'POST', `/demandas/${first.id}/concluir`, { valor: 999 }); assert.equal(done.status, 200);
    assert.equal(done.body.valor, 12.5); assert.equal(done.body.valorAplicado, 12.5); assert.equal(done.body.status, 'concluida');
    assert.deepEqual(await state(gardener), { execucao: null, trabalho: null });
    assert.equal((await api(gardener, 'POST', `/demandas/${second.id}/assumir`, {})).status, 200);
    assert.deepEqual((await state(gardener)).trabalho, { tipo: 'demanda', id: second.id });
    assert.equal((await tenant.collection('quartos').doc('dirty').get()).data().statusLimpeza, 'sujo');
  });
  await t.test('trocar tipo durante quarto iniciado permite retomar e concluir somente o próprio trabalho', async () => {
    const claim = await api(maid, 'POST', '/limpezas/assumir', { quartoId: 'dirty' }); assert.equal(claim.status, 201);
    const id = claim.body.limpeza.id, ref = tenant.collection('limpezas').doc(id);
    assert.equal((await api(maid, 'POST', `/limpezas/${id}/iniciar`, {})).status, 200);
    assert.equal((await api(manager, 'PATCH', '/usuarios/' + maid.uid, { tipoFuncionarioId: 'jardineiro' })).status, 200);
    const rooms = await api(maid, 'GET', '/quartos'); assert.equal(rooms.status, 200); assert.equal(rooms.body.length, 1); assert.equal(rooms.body[0].id, 'dirty');
    assert.deepEqual((await state(maid)).execucao, { tipo: 'limpeza', id });
    assert.equal((await api(maid, 'GET', `/limpezas/${id}/fotos`)).status, 200);
    await ready(ref); assert.equal((await api(maid, 'POST', `/limpezas/${id}/concluir`, {})).status, 200);
    assert.equal((await api(maid, 'GET', '/quartos')).status, 403);
  });
  await t.test('pedido já em atendimento pode retomar com tipo alterado sem liberar nova fila', async () => {
    const id = 'already-started', cleaning = tenant.collection('limpezas').doc('pedido_' + id), request = tenant.collection('pedidos_quarto').doc(id);
    const start = Date.now() - 600000;
    await cleaning.set({ status: 'em_andamento', camareiraId: maid.uid, quartoId: 'dirty', quartoNumero: '101', pedidoQuartoId: id,
      iniciadoEm: new Date(start), tempoMinimoMinAplicado: 5, conclusaoLiberadaEm: new Date(start + 300000), servicoId: 'limpeza', valorAplicado: 6, fotos: [], artaxVersao: 0 });
    await request.set({ status: 'em_atendimento', camareiraId: maid.uid, limpezaId: cleaning.id, quartoId: 'dirty', agendadoPara: new Date(start), expiraEm: new Date(Date.now() + 3600000) });
    const before = (await cleaning.get()).data();
    assert.equal((await api(maid, 'POST', `/servico-quarto/pedidos/${id}/preparar`, {})).status, 200);
    assert.equal((await api(maid, 'POST', `/servico-quarto/pedidos/${id}/iniciar`, {})).status, 200);
    assert.deepEqual((await cleaning.get()).data(), before);
    const fila = await api(maid, 'GET', '/servico-quarto/fila'); assert.equal(fila.status, 200); assert.deepEqual(fila.body.itens.map(row => row.id), [id]);
  });
});
