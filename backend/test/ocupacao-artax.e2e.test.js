/** Isolated Firestore fixture + read-only fake PMS. No production credentials/transports. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
  client_email: `occupancy-fixtures@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console', ARTAX_BASE_URL: 'http://127.0.0.1:1/pms-api/v1' });
const originalFetch = globalThis.fetch; let forbidden = 0;
globalThis.fetch = () => { forbidden++; throw Error('Real transport forbidden'); };
const { db } = await import('../src/config/firebase.js');
const { createOccupancyMirrorService, ocupacaoFonteValida } = await import('../src/services/ocupacaoArtax.service.js');
const { ocupacaoDoSnapshot } = await import('../src/services/ocupacaoQuartos.js');

test('shared occupancy claims, source fences, failure invalidation and privacy preserve every room/work document', { timeout: 90000 }, async t => {
  const tenant = db.collection('empresas').doc('occupancy-mirror-' + randomUUID()), state = tenant.collection('config').doc('ocupacao_atual'), source = tenant.collection('integracoes').doc('artax');
  t.after(async () => { await db.recursiveDelete(tenant); globalThis.fetch = originalFetch; assert.equal(forbidden, 0); });
  let now = Date.now(), fail = false, hold = false, release, oldLease = false; const calls = [];
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(now));
  const before = new Date(Date.parse(today + 'T12:00:00Z') - 86400000).toISOString().slice(0, 10);
  const after = new Date(Date.parse(today + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);
  const client = { budget: {}, async getFresh(path, query) {
    assert.equal(path, '/bookings'); assert.equal(query.status, 3); calls.push(query);
    if (hold) await new Promise(resolve => { release = resolve; });
    if (fail) throw Error('private upstream failure');
    return { current_page: 1, total_pages: 1, total_bookings: 1, bookings: [{ booking_id: 12345, status: 3, checkin: before, checkout: after,
      units: 'Suíte GOLD(17)', holder_guest: { name: 'PRIVATE GUEST', email: 'private@example.org' } }] };
  }, get() { throw Error('Cache forbidden'); }, post() { throw Error('PMS write forbidden'); }, put() { throw Error('PMS write forbidden'); }, patch() { throw Error('PMS write forbidden'); } };
  const make = () => createOccupancyMirrorService({ now: () => now, integration: async () => ({ client, config: (await source.get()).data() }) });
  const mirror = make();
  await tenant.set({ ativo: true }); await source.set({ ativo: true, authMode: 'api_key', apiKeyEnc: 'injected-fixture', atualizadoEm: new Date(now) });
  const room17 = tenant.collection('quartos').doc('r17'), room24 = tenant.collection('quartos').doc('r24'), job = tenant.collection('limpezas').doc('running'), lock = tenant.collection('execucoes_camareiras').doc('maid');
  await Promise.all([room17.set({ artaxId: '17', numero: 'Suíte GOLD(17)', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: 'running', limpezaRevisao: 7 }),
    room24.set({ artaxId: '24', numero: 'Suíte Gold Master(24)', ativo: true, statusLimpeza: 'limpo' }),
    job.set({ status: 'em_andamento', camareiraId: 'maid', quartoId: 'r17', iniciadoEm: new Date(now - 60000), fotos: [{ id: 'photo' }] }),
    lock.set({ tipo: 'limpeza', id: 'running', revisao: 1 })]);
  const preserved = (await db.getAll(room17, room24, job, lock)).map(doc => doc.data());
  const result = await Promise.all([mirror(tenant.id), mirror(tenant.id), mirror(tenant.id, { awaitCompletion: true })]);
  assert.equal(calls.length, 1); assert.equal(result[0].completa, true); assert.deepEqual(result[0], result[2]);
  assert.equal(ocupacaoDoSnapshot(result[0], 'r17', Date.now()).estado, 'ocupado'); assert.equal(ocupacaoDoSnapshot(result[0], 'r24', Date.now()).estado, 'livre');
  assert.equal(ocupacaoFonteValida(result[0], { ativo: true }, (await source.get()).data()), true);
  assert.equal(/PRIVATE GUEST|private@example|12345|booking_id|units/.test(JSON.stringify(result[0])), false);
  await make()(tenant.id); assert.equal(calls.length, 1, 'persisted lease/cooldown survives a new controller');
  assert.deepEqual((await db.getAll(room17, room24, job, lock)).map(doc => doc.data()), preserved);

  await t.test('failure immediately invalidates old free occupancy and persists a three-minute backoff', async () => {
    now += 30001; fail = true; const result = await mirror(tenant.id); assert.equal(result.completa, false); assert.equal(calls.length, 2);
    assert.equal(ocupacaoDoSnapshot(result, 'r24', now).estado, 'indisponivel');
    await mirror(tenant.id); await make()(tenant.id); assert.equal(calls.length, 2);
    assert.equal((await state.get()).data().proximaTentativaEm.toMillis(), now + 180000); fail = false;
  });
  await t.test('credential changes invalidate snapshots inside the work transaction', async () => {
    const stored = (await state.get()).data(), original = (await source.get()).data();
    assert.equal(ocupacaoFonteValida(stored, { ativo: false }, original), false);
    assert.equal(ocupacaoFonteValida(stored, { ativo: true }, { ...original, ativo: false }), false);
    assert.equal(ocupacaoFonteValida(stored, { ativo: true }, { ...original, apiKeyEnc: 'new-fixture' }), false);
    assert.equal(ocupacaoFonteValida(stored, { ativo: true }, { ...original, atualizadoEm: new Date(now + 1) }), false);
  });
  await t.test('credential edits while HTTP is pending discard the old-account answer', async () => {
    now += 180001; hold = true; const pending = mirror(tenant.id, { awaitCompletion: true });
    for (let i = 0; i < 100 && !release; i++) await new Promise(resolve => setTimeout(resolve, 10)); assert(release);
    await source.update({ apiKeyEnc: 'changed-fixture', atualizadoEm: new Date(now) }); hold = false; release(); release = null;
    assert.equal((await pending).completa, false);
  });
  await t.test('a replaced lease cannot overwrite a newer snapshot', async () => {
    now += 180001; hold = true; const pending = mirror(tenant.id, { awaitCompletion: true });
    for (let i = 0; i < 100 && !release; i++) await new Promise(resolve => setTimeout(resolve, 10)); assert(release);
    await state.update({ leaseId: 'newer-worker', completa: false }); oldLease = true; hold = false; release(); release = null;
    assert.equal((await pending).leaseId, 'newer-worker'); assert.equal(oldLease, true);
  });
  await t.test('integration deactivation without HTTP invalidates old stored occupancy', async () => {
    await state.update({ completa: true });
    const inactive = createOccupancyMirrorService({ integration: async () => null }); await inactive(tenant.id);
    assert.equal((await state.get()).data().completa, false);
  });
  assert.deepEqual((await db.getAll(room17, room24, job, lock)).map(doc => doc.data()), preserved);
});
