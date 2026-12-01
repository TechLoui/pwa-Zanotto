/** Monitoring GET uses emulator metadata and memory only; no PMS or synchronization. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Monitoring tests refuse production projects');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `monitoring-test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  ENCRYPTION_KEY: 'monitoring-emulator-only', JOBS_ENABLED: 'false', SYNC_INTERVAL_MIN: '5', ARTAX_REQUESTS_PER_MINUTE: '30', WHATSAPP_DRIVER: 'console',
});
const originalFetch = globalThis.fetch;
let externalAttempts = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) { externalAttempts++; throw new Error('External HTTP blocked'); }
  return originalFetch(input, ...args);
};
const { createApp } = await import('../src/app.js');
const { auth, db } = await import('../src/config/firebase.js');
const { ArtaxClient } = await import('../src/services/artax/client.js');
const { artaxMonitoring } = await import('../src/services/artax/monitoring.js');

test('GET monitoramento é isolado, sanitizado e não consulta Artax nem modifica configuração', { timeout: 90_000 }, async t => {
  const suffix = randomUUID(), empresaId = `monitor-${suffix}`, otherId = `monitor-other-${suffix}`;
  const empresa = db.collection('empresas').doc(empresaId), other = db.collection('empresas').doc(otherId);
  const config = empresa.collection('integracoes').doc('artax');
  const uids = [];
  let server, fakeHttp = 0;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([db.recursiveDelete(empresa), db.recursiveDelete(other)]);
    await Promise.all(uids.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch;
    assert.equal(externalAttempts, 0);
  });
  await Promise.all([empresa.set({ nome: 'Monitoring fixture', ativo: true }), other.set({ nome: 'Other fixture', ativo: true })]);
  const privateText = 'private-remote-key-booking-payload';
  const attemptedAt = '2026-11-29T12:00:00.000Z';
  // Invalid ciphertext deliberately proves the GET does not decrypt credentials.
  await config.set({ ativo: true, authMode: 'legacy', clientIdEnc: privateText, clientSecretEnc: privateText,
    ultimoSyncEm: new Date(attemptedAt), ultimoErro: `Remote error ${privateText}`, webhookSecret: privateText });
  const originalConfig = (await config.get()).data();
  async function usuario(role, tenant = empresaId) {
    const email = `${role}-${tenant}@monitoring.test`, password = 'monitoring-fixture-123';
    const record = await auth.createUser({ email, password }); uids.push(record.uid);
    const claims = { role, ...(role === 'super_admin' ? {} : { empresaId: tenant }) };
    await auth.setCustomUserClaims(record.uid, claims);
    await db.collection('usuarios').doc(record.uid).set({ ...claims, ativo: true, nome: role, email });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
    return { uid: record.uid, token: body.idToken };
  }
  const gestor = await usuario('gestor'), camareira = await usuario('camareira'), foreign = await usuario('gestor', otherId), admin = await usuario('super_admin');
  const client = new ArtaxClient({ empresaId, apiKey: 'private-client-test-key', baseUrl: 'https://pms.invalid', budgets: new Map(),
    fetchImpl: async () => { fakeHttp++; return Response.json({ privatePayload: privateText }); },
  });
  await client.get('/housekeeping', { secretQuery: privateText });
  await client.get('/housekeeping', { secretQuery: privateText });
  const otherClient = new ArtaxClient({ empresaId: otherId, apiKey: 'private-other-test-key', baseUrl: 'https://pms.invalid', budgets: new Map(),
    fetchImpl: async () => { fakeHttp++; return Response.json({ error: privateText }, { status: 503 }); },
  });
  await assert.rejects(otherClient.post('/housekeeping/private-unit', { privateBody: privateText }));
  assert.equal(fakeHttp, 2);
  const initialTelemetry = artaxMonitoring.snapshot(empresaId);
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/integracoes/artax/monitoramento`;
  async function get(user = gestor, headers = {}) {
    const response = await fetch(base, { headers: { ...(user ? { Authorization: `Bearer ${user.token}` } : {}), ...headers } });
    return { status: response.status, body: await response.json() };
  }

  await t.test('estado distingue configuração ativa e jobs desligados, sem revelar dados privados', async () => {
    const result = await get(); assert.equal(result.status, 200, JSON.stringify(result.body));
    const body = result.body;
    assert.equal(body.configurado, true); assert.equal(body.ativo, true); assert.equal(body.jobsEnabled, false); assert.equal(body.sincronizacaoAutomatica, false);
    assert.equal(body.intervaloSyncMin, 5); assert.equal(body.limiteReqMin, 30); assert.equal(body.ultimoSyncEm, attemptedAt);
    assert.deepEqual(body.operacaoCompartilhada, { habilitada: true, intervaloSegundos: 30, independeDosPaineis: true,
      atualizadoEm: null, sucesso: false, completa: false, paginas: 0, quartosAlterados: 0, erro: null });
    assert.match(body.ultimoErro, /última tentativa/);
    assert.equal(body.telemetria.totais.requisicoes, 1); assert.equal(body.telemetria.totais.cacheHits, 1); assert.equal(body.telemetria.serie.length, 24);
    assert.equal(body.telemetria.escopo, 'processo_pwa'); assert.equal(body.telemetria.armazenamento, 'memoria'); assert.equal(body.telemetria.reiniciaAoReiniciar, true);
    const serialized = JSON.stringify(body);
    for (const value of [privateText, 'private-client-test-key', 'clientIdEnc', 'clientSecretEnc', 'privatePayload', 'secretQuery', 'webhookSecret']) assert.ok(!serialized.includes(value));
  });

  await t.test('GET repetido não dispara HTTP, cria documentos ou altera métricas/configuração', async () => {
    await get(); await get();
    assert.equal(fakeHttp, 2); assert.equal(externalAttempts, 0);
    assert.deepEqual((await config.get()).data(), originalConfig);
    assert.deepEqual(artaxMonitoring.snapshot(empresaId).totais, initialTelemetry.totais);
    assert.deepEqual(artaxMonitoring.snapshot(empresaId).logs, initialTelemetry.logs);
    assert.equal((await empresa.collection('quartos').get()).size, 0);
    assert.equal((await empresa.collection('limpezas').get()).size, 0);
  });

  await t.test('permissões mantêm UID/tenant e empresa desconhecida não ganha configuração', async () => {
    assert.equal((await get(null)).status, 401); assert.equal((await get(camareira)).status, 403); assert.equal((await get(admin)).status, 400);
    const forged = await get(gestor, { 'X-Empresa-Id': otherId }); assert.equal(forged.body.telemetria.totais.sucessos, 1); assert.equal(forged.body.telemetria.totais.falhas, 0);
    const otherResult = await get(foreign); assert.equal(otherResult.status, 200); assert.equal(otherResult.body.configurado, false); assert.equal(otherResult.body.ativo, false);
    assert.equal(otherResult.body.ultimoSyncEm, null); assert.equal(otherResult.body.ultimoErro, null);
    assert.equal(otherResult.body.telemetria.totais.requisicoes, 1); assert.equal(otherResult.body.telemetria.totais.falhas, 1); assert.equal(otherResult.body.telemetria.totais.cacheHits, 0);
    assert.equal((await other.collection('integracoes').doc('artax').get()).exists, false);
    const switched = await get(admin, { 'X-Empresa-Id': otherId }); assert.equal(switched.body.telemetria.totais.falhas, 1);
  });
});
