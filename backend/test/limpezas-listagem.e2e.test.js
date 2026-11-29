/** Read-path regressions, isolated emulator fixtures; no PMS or production access. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Teste recusa Firebase real');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `history-test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  ENCRYPTION_KEY: 'history-emulator-only', JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console',
});
const originalFetch = globalThis.fetch;
let chamadasExternas = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) { chamadasExternas++; throw new Error('HTTP externo bloqueado'); }
  return originalFetch(input, ...args);
};
const { createApp } = await import('../src/app.js');
const { auth, db } = await import('../src/config/firebase.js');

test('histórico informa truncamento sem alterar resposta legada ou escopo do usuário', { timeout: 90_000 }, async t => {
  const suffix = randomUUID(), empresaId = `history-${suffix}`, outraId = `history-other-${suffix}`;
  const empresa = db.collection('empresas').doc(empresaId), outra = db.collection('empresas').doc(outraId);
  const uids = [];
  let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([db.recursiveDelete(empresa), db.recursiveDelete(outra)]);
    await Promise.all(uids.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch;
    assert.equal(chamadasExternas, 0);
  });
  await Promise.all([empresa.set({ nome: 'Histórico QA', ativo: true }), outra.set({ nome: 'Outra QA', ativo: true })]);
  async function usuario(role, tenant = empresaId) {
    const email = `${role}-${tenant}@history.test`, password = 'history-fixture-123';
    const user = await auth.createUser({ email, password }); uids.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId: tenant });
    await db.collection('usuarios').doc(user.uid).set({ role, empresaId: tenant, ativo: true, nome: role, email });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
    return { uid: user.uid, token: body.idToken };
  }
  const gestor = await usuario('gestor'), camareira = await usuario('camareira'), outroGestor = await usuario('gestor', outraId);
  const baseTime = new Date('2026-11-10T12:00:00Z').getTime();
  for (let start = 0; start < 1001; start += 400) {
    const batch = db.batch();
    for (let i = start; i < Math.min(start + 400, 1001); i++) {
      const alvo = i === 0 || i === 1000;
      batch.set(empresa.collection('limpezas').doc(`registro-${String(i).padStart(4, '0')}`), {
        solicitadoEm: new Date(baseTime - i * 1000), status: alvo ? 'concluida' : 'pendente',
        camareiraId: alvo ? camareira.uid : 'outra-camareira', quartoId: alvo ? 'quarto-alvo' : 'quarto-outro',
      });
    }
    await batch.commit();
  }
  await Promise.all([
    empresa.collection('limpezas').doc('fora-periodo').set({ solicitadoEm: new Date('2026-10-01T12:00:00Z'), status: 'cancelada', camareiraId: camareira.uid, quartoId: 'quarto-antigo' }),
    outra.collection('limpezas').doc('exclusiva-outra').set({ solicitadoEm: new Date('2026-11-10T12:00:00Z'), status: 'pendente', camareiraId: 'outra-camareira' }),
  ]);
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/limpezas`;
  async function api(query = '', user = gestor, headers = {}) {
    const response = await fetch(`${base}?${query}`, { headers: { ...(user ? { Authorization: `Bearer ${user.token}` } : {}), ...headers } });
    return { status: response.status, body: await response.json() };
  }
  const periodo = 'de=2026-11-10&ate=2026-11-10';

  await t.test('sem flag mantém array e limite de mil; somente meta=1 habilita o envelope', async () => {
    for (const meta of ['', '&meta=0', '&meta=true']) {
      const r = await api(periodo + meta); assert.equal(r.status, 200); assert.ok(Array.isArray(r.body)); assert.equal(r.body.length, 1000);
      assert.equal(r.body[0].id, 'registro-0000'); assert.equal(r.body.at(-1).id, 'registro-0999');
    }
    const r = await api(`${periodo}&meta=1`); assert.equal(r.status, 200); assert.equal(r.body.parcial, true); assert.equal(r.body.limite, 1000);
    assert.equal(r.body.itens.length, 1000); assert.equal(r.body.itens.at(-1).id, 'registro-0999');
  });

  await t.test('parcial é detectado antes de status, camareira ou quarto reduzirem a lista', async () => {
    for (const filtro of ['status=concluida', `camareiraId=${camareira.uid}`, 'quartoId=quarto-alvo', `status=concluida&camareiraId=${camareira.uid}&quartoId=quarto-alvo`]) {
      const r = await api(`${periodo}&meta=1&${filtro}`);
      assert.equal(r.body.parcial, true); assert.equal(r.body.itens.length, 1); assert.equal(r.body.itens[0].id, 'registro-0000');
    }
    const vazio = await api(`${periodo}&meta=1&status=cancelada`);
    assert.deepEqual(vazio.body, { itens: [], parcial: true, limite: 1000 });
  });

  await t.test('datas restringem a consulta antes do limite e período vazio nunca é parcial', async () => {
    const r = await api('de=2026-10-01&ate=2026-10-01&meta=1');
    assert.equal(r.body.parcial, false); assert.deepEqual(r.body.itens.map(l => l.id), ['fora-periodo']);
    assert.deepEqual((await api('de=2026-09-01&ate=2026-09-30&meta=1')).body, { itens: [], parcial: false, limite: 1000 });
  });

  await t.test('camareira segue restrita ao próprio UID e header não muda o tenant do gestor', async () => {
    assert.equal((await api('meta=1', null)).status, 401);
    const own = await api(`${periodo}&meta=1&camareiraId=outra-camareira`, camareira, { 'X-Empresa-Id': outraId });
    assert.equal(own.body.parcial, true); assert.equal(own.body.itens.length, 1);
    assert.ok(own.body.itens.every(l => l.camareiraId === camareira.uid));
    const local = await api(`${periodo}&meta=1`, gestor, { 'X-Empresa-Id': outraId });
    assert.ok(local.body.itens.every(l => l.id !== 'exclusiva-outra'));
    const foreign = await api(`${periodo}&meta=1`, outroGestor);
    assert.equal(foreign.body.parcial, false); assert.deepEqual(foreign.body.itens.map(l => l.id), ['exclusiva-outra']);
  });

  await t.test('exatamente mil registros não marca parcial e o envelope preserva os itens legados', async () => {
    await empresa.collection('limpezas').doc('registro-1000').delete();
    const [legado, meta] = await Promise.all([api(periodo), api(`${periodo}&meta=1`)]);
    assert.equal(meta.body.parcial, false); assert.equal(meta.body.itens.length, 1000);
    const withoutReadClock = items => items.map(({ servidorAgora, ...persisted }) => {
      assert.equal(typeof servidorAgora, 'string');
      const clock = Date.parse(servidorAgora);
      assert.ok(Number.isFinite(clock), 'cada resposta inclui um relógio de servidor válido');
      assert.equal(new Date(clock).toISOString(), servidorAgora);
      return persisted;
    });
    // Separate reads have separate clock samples; every persisted/timing field
    // must still be identical between the compatibility array and the envelope.
    assert.deepEqual(withoutReadClock(meta.body.itens), withoutReadClock(legado.body));
  });
});
