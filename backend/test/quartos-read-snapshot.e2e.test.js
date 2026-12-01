/** Local emulator + an intentionally hung fake PMS. Production reads/writes are forbidden. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) {
  assert.match(process.env[key] || '', /^(?:127\.0\.0\.1|localhost):\d+$/);
}
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const pmsCalls = [], pms = createServer((req, _res) => { pmsCalls.push(req.url); /* Deliberately never respond. */ });
await new Promise(resolve => pms.listen(0, '127.0.0.1', resolve));
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `snapshot-map@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  ARTAX_BASE_URL: `http://127.0.0.1:${pms.address().port}/pms-api/v1`, ENCRYPTION_KEY: 'snapshot-map-emulator-only',
  JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console',
});
const originalFetch = globalThis.fetch; let externalCalls = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)) { externalCalls++; throw Error('External HTTP forbidden'); }
  return originalFetch(input, ...args);
};
const { auth, db } = await import('../src/config/firebase.js');
const { encrypt } = await import('../src/utils/crypto.js');
const { createApp } = await import('../src/app.js');
const { listarDaExecucao } = await import('../src/services/quartos.service.js');
const { diaBrasilia } = await import('../src/services/proximosCheckins.js');

test('room reads serve shared snapshots without waiting for PMS and keep occupancy fences', { timeout: 90000 }, async t => {
  const suffix = randomUUID(), company = db.collection('empresas').doc('snapshot-map-' + suffix), col = name => company.collection(name);
  const email = suffix + '@snapshot-map.test', password = 'snapshot-map-emulator-only';
  const user = await auth.createUser({ email, password }); let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    pms.closeAllConnections(); await new Promise(resolve => pms.close(resolve));
    await db.recursiveDelete(company); await auth.deleteUser(user.uid); await db.collection('usuarios').doc(user.uid).delete();
    globalThis.fetch = originalFetch; assert.equal(externalCalls, 0); assert.equal(pmsCalls.length, 0, 'GET never asks the slow PMS to refresh');
  });
  const now = Date.now(), source = { ativo: true, authMode: 'api_key', apiKeyEnc: encrypt('local-fake-pms'), atualizadoEm: new Date(now) };
  const sourceId = createHash('sha256').update(JSON.stringify(['api_key', source.apiKeyEnc, null, null])).digest('hex');
  const occupancy = { completa: true, dia: diaBrasilia(now), observadoEm: new Date(now - 100), atualizadoEm: new Date(now),
    fonteIdentidade: sourceId, fonteAtualizadaEm: now, proximaTentativaEm: new Date(now - 1),
    unidades: { occupied: '17', available: '24' }, quartos: {
      occupied: { estado: 'ocupado', saidaPrevista: diaBrasilia(now + 86400000) }, available: { estado: 'livre', saidaPrevista: null },
    } };
  const arrivalDate = diaBrasilia(now + 86400000), arrival = { completa: true, inicio: diaBrasilia(now), fim: diaBrasilia(now + 6 * 86400000),
    observadoEm: new Date(now - 3600000), atualizadoEm: new Date(now - 3600000), proximaTentativaEm: new Date(now - 1),
    quartos: { available: { data: arrivalDate, precisao: 'dia', origem: 'artax' } } };
  await auth.setCustomUserClaims(user.uid, { role: 'camareira', empresaId: company.id });
  await Promise.all([
    company.set({ ativo: true, nome: 'Snapshot fixture' }),
    db.collection('usuarios').doc(user.uid).set({ nome: 'Ana', role: 'camareira', empresaId: company.id, ativo: true }),
    col('integracoes').doc('artax').set(source), col('config').doc('ocupacao_atual').set(occupancy),
    col('config').doc('proximos_checkins').set(arrival),
    col('quartos').doc('occupied').set({ numero: '17', artaxId: '17', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: 'running', qrToken: 'never-public' }),
    col('quartos').doc('available').set({ numero: '24', artaxId: '24', ativo: true, statusLimpeza: 'sujo' }),
    col('quartos').doc('local').set({ numero: '99', artaxId: null, ativo: true, statusLimpeza: 'sujo' }),
    col('limpezas').doc('running').set({ quartoId: 'occupied', status: 'em_andamento', camareiraId: user.uid, camareiraNome: 'Ana',
      servicoId: 'arrumacao', servicoNome: 'Arrumação', origem: 'manual', observacao: 'Recepção: atender após as 14h.', solicitadoEm: new Date(now - 600000),
      iniciadoEm: new Date(now - 60000), tempoMinimoMinAplicado: 5, fotos: [{ id: 'preserved-photo' }] }),
  ]);
  const login = await originalFetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  assert.equal(login.status, 200); const { idToken } = await login.json();
  server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const url = `http://127.0.0.1:${server.address().port}/api/quartos`;
  const get = async () => { const start = performance.now(), response = await fetch(url, { headers: { Authorization: 'Bearer ' + idToken }, signal: AbortSignal.timeout(2000) });
    assert.equal(response.status, 200); const rooms = await response.json(); assert(performance.now() - start < 2000); return rooms; };
  const tracked = [company, col('integracoes').doc('artax'), col('config').doc('ocupacao_atual'), col('config').doc('proximos_checkins'),
    col('quartos').doc('occupied'), col('quartos').doc('available'), col('limpezas').doc('running')];
  const unchanged = async action => {
    const before = (await db.getAll(...tracked)).map(doc => ({ data: doc.data(), version: doc.updateTime.toMillis() }));
    const result = await action();
    assert.deepEqual((await db.getAll(...tracked)).map(doc => ({ data: doc.data(), version: doc.updateTime.toMillis() })), before, 'GET never writes snapshots or active work');
    return result;
  };
  await t.test('complete persisted room and arrival data returns while the fake PMS never responds', async () => {
    const rooms = await unchanged(get), available = rooms.find(room => room.id === 'available'), occupied = rooms.find(room => room.id === 'occupied');
    assert.equal(available.ocupacao.estado, 'livre'); assert.equal(available.proximoCheckin.data, arrivalDate);
    assert.equal(occupied.ocupacao.estado, 'ocupado'); assert.equal(occupied.limpezaAtiva.servicoId, 'arrumacao');
    assert.equal(occupied.limpezaAtiva.observacao, 'Recepção: atender após as 14h.'); assert.equal(occupied.limpezaAtiva.camareiraId, user.uid);
    assert.equal(Object.hasOwn(occupied, 'qrToken'), false); assert.equal(Object.hasOwn(occupied.limpezaAtiva, 'fotos'), false);
    assert.equal(rooms.find(room => room.id === 'local').ocupacao.aplicavel, false); assert.equal(pmsCalls.length, 0);
  });
  await t.test('stale, incomplete and missing occupancy stay unavailable without slowing or writing the GET', async () => {
    for (const patch of [{ completa: false }, { observadoEm: new Date(Date.now() - 90001) }, { unidades: {} }]) {
      await col('config').doc('ocupacao_atual').set({ ...occupancy, ...patch });
      const rooms = await unchanged(get); assert(rooms.filter(room => room.ocupacao.aplicavel).every(room => room.ocupacao.estado === 'indisponivel'));
    }
    await col('config').doc('ocupacao_atual').delete();
    const rooms = await get(); assert(rooms.filter(room => room.ocupacao.aplicavel).every(room => room.ocupacao.estado === 'indisponivel'));
    await col('config').doc('ocupacao_atual').set(occupancy);
  });
  await t.test('current integration credentials and activation fence a previously fresh vacancy', async () => {
    for (const patch of [{ ativo: false }, { apiKeyEnc: encrypt('other-account') }, { atualizadoEm: new Date(now + 1) }]) {
      await col('integracoes').doc('artax').set({ ...source, ...patch });
      const rooms = await unchanged(get); assert(rooms.filter(room => room.ocupacao.aplicavel).every(room => room.ocupacao.estado === 'indisponivel'));
      const resumed = await listarDaExecucao(company.id, user.uid); assert.equal(resumed[0].ocupacao.estado, 'indisponivel');
      assert.equal(resumed[0].limpezaAtiva.status, 'em_andamento');
    }
    await col('integracoes').doc('artax').set(source);
  });
  await t.test('expired arrivals disappear and existing work remains intact', async () => {
    await col('config').doc('proximos_checkins').update({ atualizadoEm: new Date(now - 86400001) });
    const rooms = await unchanged(get); assert.equal(rooms.find(room => room.id === 'available').proximoCheckin, null);
    assert.equal(rooms.find(room => room.id === 'occupied').limpezaAtiva.status, 'em_andamento');
    assert.equal((await listarDaExecucao(company.id, user.uid))[0].limpezaAtiva.observacao, 'Recepção: atender após as 14h.');
  });
});
