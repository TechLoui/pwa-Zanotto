/** Pagamentos reais via API + emuladores; fixtures isoladas, sem reset global. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  assert.ok(process.env[key], `${key} ausente: execute com os emuladores Firebase`);
}
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
    type: 'service_account', project_id: project,
    client_email: `financial-test@${project}.iam.gserviceaccount.com`,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  }),
  JOBS_ENABLED: 'false',
  ENCRYPTION_KEY: 'financial-audit-emulator-only',
});
const { createApp } = await import('../src/app.js');
const { auth, db } = await import('../src/config/firebase.js');

test('pagamentos com validação atômica, reversão e trilha de auditoria', { timeout: 90_000 }, async t => {
  const suffix = randomUUID();
  const empresaId = `financial-${suffix}`;
  const outraEmpresaId = `foreign-financial-${suffix}`;
  const empresaRef = db.collection('empresas').doc(empresaId);
  const outraRef = db.collection('empresas').doc(outraEmpresaId);
  const collection = empresaRef.collection('limpezas');
  const usuarios = [];
  let server;
  t.after(async () => {
    if (server) {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
    await Promise.all([db.recursiveDelete(empresaRef), db.recursiveDelete(outraRef)]);
    await Promise.all(usuarios.map(async uid => {
      await auth.deleteUser(uid);
      await db.collection('usuarios').doc(uid).delete();
    }));
  });
  await Promise.all([
    empresaRef.set({ nome: 'Fixture financeira', ativo: true }),
    outraRef.set({ nome: 'Outra fixture', ativo: true }),
  ]);
  async function usuario(role) {
    const email = `${role}-${suffix}@financial.test`;
    const record = await auth.createUser({ email, password: 'financial-test-123' });
    usuarios.push(record.uid);
    await auth.setCustomUserClaims(record.uid, { role, empresaId });
    await db.collection('usuarios').doc(record.uid).set({ role, empresaId, ativo: true, nome: role, email });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: 'financial-test-123', returnSecureToken: true }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return { uid: record.uid, token: body.idToken };
  }
  const gestor = await usuario('gestor');
  const camareira = await usuario('camareira');
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function pagamento(body, user = gestor) {
    const response = await fetch(`${base}/limpezas/pagamento`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }
  const criar = (id, fields = {}) => collection.doc(id).set({ status: 'concluida', pago: false, valor: 25, ...fields });
  const eventos = async id => (await collection.doc(id).collection('pagamentos').get()).docs.map(doc => doc.data());

  await t.test('registra pagamento, ignora repetição e preserva evento na reversão', async () => {
    await criar('reversivel');
    const paid = await pagamento({ ids: ['reversivel', 'reversivel'], pago: true, autorId: 'forjado' });
    assert.equal(paid.status, 200, JSON.stringify(paid.body));
    assert.deepEqual(paid.body, { atualizadas: 1, inalteradas: 0 });
    const original = (await collection.doc('reversivel').get()).data();
    assert.equal(original.pago, true);
    assert.equal(original.pagamentoAtualizadoPor, gestor.uid);
    assert.ok(original.pagoEm.toMillis() > 0);
    let history = await eventos('reversivel');
    assert.equal(history.length, 1);
    assert.deepEqual({ ...history[0], registradoEm: undefined }, {
      autorId: gestor.uid, registradoEm: undefined, pagoAnterior: false, pagoNovo: true,
    });
    assert.ok(history[0].registradoEm.toMillis() > 0);

    assert.deepEqual((await pagamento({ ids: ['reversivel'], pago: true })).body, { atualizadas: 0, inalteradas: 1 });
    assert.equal((await eventos('reversivel')).length, 1);
    assert.equal((await collection.doc('reversivel').get()).data().pagoEm.toMillis(), original.pagoEm.toMillis());

    assert.equal((await pagamento({ ids: ['reversivel'], pago: false })).status, 200);
    const reverted = (await collection.doc('reversivel').get()).data();
    assert.equal(reverted.pago, false);
    assert.equal(reverted.pagoEm, null);
    history = await eventos('reversivel');
    assert.equal(history.length, 2);
    assert.ok(history.some(event => event.pagoAnterior === false && event.pagoNovo === true));
    assert.ok(history.some(event => event.pagoAnterior === true && event.pagoNovo === false && event.autorId === gestor.uid));
  });

  await t.test('lote com execução pendente ou inexistente não altera nenhum item', async () => {
    await Promise.all([criar('atomico'), criar('pendente', { status: 'pendente' })]);
    assert.equal((await pagamento({ ids: ['atomico', 'pendente'], pago: true })).status, 400);
    assert.equal((await collection.doc('atomico').get()).data().pago, false);
    assert.equal((await eventos('atomico')).length, 0);
    assert.equal((await pagamento({ ids: ['atomico', 'inexistente'], pago: true })).status, 404);
    assert.equal((await collection.doc('atomico').get()).data().pago, false);
    assert.equal((await eventos('atomico')).length, 0);
  });

  await t.test('exige boolean real e identificadores válidos, sem coerção', async () => {
    for (const pago of ['false', 'true', 0, 1, null]) {
      assert.equal((await pagamento({ ids: ['atomico'], pago })).status, 400);
    }
    assert.equal((await pagamento({ ids: ['atomico'] })).status, 400);
    for (const ids of [[], ['../outro'], [null], [''], ['.'], ['..'], 'atomico']) {
      assert.equal((await pagamento({ ids, pago: true })).status, 400);
    }
    assert.equal((await eventos('atomico')).length, 0);
  });

  await t.test('camareira não altera pagamento; gestor não alcança outra propriedade', async () => {
    assert.equal((await pagamento({ ids: ['atomico'], pago: true }, camareira)).status, 403);
    await outraRef.collection('limpezas').doc('exclusiva-outra-empresa').set({ status: 'concluida', pago: false });
    assert.equal((await pagamento({ ids: ['exclusiva-outra-empresa'], pago: true })).status, 404);
    assert.equal((await outraRef.collection('limpezas').doc('exclusiva-outra-empresa').get()).data().pago, false);
  });

  await t.test('requisições concorrentes iguais produzem um único evento', async () => {
    await criar('concorrente');
    const responses = await Promise.all(Array.from({ length: 5 }, () => pagamento({ ids: ['concorrente'], pago: true })));
    responses.forEach(response => assert.equal(response.status, 200, JSON.stringify(response.body)));
    assert.equal(responses.reduce((total, response) => total + response.body.atualizadas, 0), 1);
    assert.equal((await eventos('concorrente')).length, 1);
  });

  await t.test('aceita 200 alterações auditadas e rejeita lote maior', async () => {
    const ids = Array.from({ length: 200 }, (_, index) => `lote-${index}`);
    const batch = db.batch();
    ids.forEach(id => batch.set(collection.doc(id), { status: 'concluida', pago: false, valor: 10 }));
    await batch.commit();
    assert.equal((await pagamento({ ids: [...ids, 'extra'], pago: true })).status, 400);
    const response = await pagamento({ ids, pago: true });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.deepEqual(response.body, { atualizadas: 200, inalteradas: 0 });
    const records = await db.getAll(...ids.map(id => collection.doc(id)));
    assert.ok(records.every(record => record.data().pago === true));
    assert.equal((await eventos(ids[0])).length, 1);
    assert.equal((await eventos(ids.at(-1))).length, 1);
  });
});
