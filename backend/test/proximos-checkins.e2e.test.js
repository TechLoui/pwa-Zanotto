/** Snapshot joins are local-only. Never import production credentials or call PMS. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(?:localhost|127\.0\.0\.1):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ type: 'service_account', project_id: project, client_email: `checkins@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
const originalFetch = globalThis.fetch; let forbiddenRequests = 0;
globalThis.fetch = async () => { forbiddenRequests++; throw new Error('HTTP transport is forbidden for local room listing'); };
const { db } = await import('../src/config/firebase.js');
const quartos = await import('../src/services/quartos.service.js');
const { diaBrasilia } = await import('../src/services/proximosCheckins.js');

test('local check-in snapshot updates atomically, invalidates partial scans and never calls Artax from room listings', { timeout: 60000 }, async t => {
  const tenant = db.collection('empresas').doc('checkins-' + randomUUID()), snapshot = tenant.collection('config').doc('proximos_checkins');
  await tenant.set({ nome: 'Local arrival fixtures', ativo: true });
  t.after(async () => { await db.recursiveDelete(tenant); globalThis.fetch = originalFetch; assert.equal(forbiddenRequests, 0); });
  for (const [id, numero] of [['bangalo', 'Bangalô Colonial'], ['room23', 'Suíte Master (23)'], ['room2', '02']]) {
    await tenant.collection('quartos').doc(id).set({ numero, ativo: true, statusLimpeza: 'sujo' });
  }
  const day = diaBrasilia(Date.now()), field = { data: day, precisao: 'dia', origem: 'artax' };
  await t.test('complete snapshot joins a minimal date to own room and sorts room labels numerically', async () => {
    await quartos.salvarProximosCheckins(tenant.id, { completa: true, inicio: day, fim: day, incluiPreReservas: true, quartos: { room23: field, bangalo: { ...field, preReserva: true } } }, { observadoEm: 1000 });
    const result = await quartos.listar(tenant.id, { camareira: true });
    assert.deepEqual(result.map(room => room.id), ['room2', 'room23', 'bangalo']);
    assert.equal(result.find(room => room.id === 'room23').proximoCheckin.data, day);
    assert.equal(result.find(room => room.id === 'room2').proximoCheckin, null);
    assert.equal(result.find(room => room.id === 'bangalo').proximoCheckin.preReserva, true);
    assert.equal((await snapshot.get()).data().incluiPreReservas, true);
    assert.deepEqual(Object.keys(result.find(room => room.id === 'room23').proximoCheckin).sort(), ['atualizadoEm', 'data', 'origem', 'precisao']);
  });
  await t.test('partial scan preserves prior storage but does not advertise it as current priority', async () => {
    const previous = (await snapshot.get()).data();
    await quartos.salvarProximosCheckins(tenant.id, { completa: false, quartos: {} }, { observadoEm: 2000 });
    const stored = (await snapshot.get()).data();
    assert.deepEqual(stored.quartos, previous.quartos);
    assert.equal(stored.atualizadoEm.toMillis(), previous.atualizadoEm.toMillis());
    assert.equal(stored.completa, false);
    assert.ok((await quartos.listar(tenant.id)).every(room => room.proximoCheckin === null));
  });
  await t.test('a delayed older refresh cannot overwrite a newer failed observation', async () => {
    await quartos.salvarProximosCheckins(tenant.id, { completa: true, inicio: day, fim: day, quartos: {} }, { observadoEm: 1500 });
    assert.equal((await snapshot.get()).data().completa, false);
  });
  await t.test('a later complete refresh removes absent arrivals in one commit', async () => {
    await quartos.salvarProximosCheckins(tenant.id, { completa: true, inicio: day, fim: day, quartos: {} }, { observadoEm: 3000 });
    assert.deepEqual((await snapshot.get()).data().quartos, {});
    assert.ok((await quartos.listar(tenant.id)).every(room => room.proximoCheckin === null));
  });
});
