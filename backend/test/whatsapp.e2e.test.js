/** WhatsApp QR routes + real emulator Auth/Firestore, injected socket and no network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { EventEmitter } from 'node:events';
import https from 'node:https';
import dns from 'node:dns/promises';
import { syncBuiltinESMExports } from 'node:module';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.match(process.env[key] || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Teste recusa Firebase real');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project, client_email: `qr-test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  ENCRYPTION_KEY: 'qr-emulator-only', JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console',
});

test('sessão QR pela API: permissões, criptografia, lease entre instâncias e ciclo completo', { timeout: 90_000 }, async t => {
  const suffix = randomUUID(), empresaId = `qr-${suffix}`, outraId = `qr-other-${suffix}`;
  const uids = [], sockets = [], enviados = [];
  const owners = new WeakMap();
  let server, service, secondService, db, auth;
  let externas = 0;
  const originalFetch = globalThis.fetch, originalDns = dns.lookup, originalHttps = https.request;
  globalThis.fetch = (input, ...args) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) { externas++; throw new Error('HTTP externo bloqueado'); }
    return originalFetch(input, ...args);
  };
  dns.lookup = async (hostname, ...args) => {
    if (!['127.0.0.1', 'localhost', '::1'].includes(hostname)) { externas++; throw new Error('DNS externo bloqueado'); }
    return originalDns(hostname, ...args);
  };
  https.request = () => { externas++; throw new Error('HTTPS externo bloqueado'); };
  syncBuiltinESMExports();
  t.after(async () => {
    try {
      await service?.shutdown(); await secondService?.shutdown();
      if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
      if (db) await Promise.all([empresaId, outraId].map(id => db.recursiveDelete(db.collection('empresas').doc(id))));
      if (auth) await Promise.all(uids.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    } finally {
      globalThis.fetch = originalFetch; dns.lookup = originalDns; https.request = originalHttps; syncBuiltinESMExports();
    }
    assert.equal(externas, 0);
  });
  ({ db, auth } = await import('../src/config/firebase.js'));
  const { encrypt, decrypt } = await import('../src/utils/crypto.js');
  const { createWhatsappService } = await import('../src/services/whatsapp.service.js');
  const { createWhatsappRouter } = await import('../src/routes/whatsapp.routes.js');
  const { createFirestoreAuthStore } = await import('../src/services/whatsapp/auth-store.js');
  const { errorHandler } = await import('../src/middlewares/errorHandler.js');
  const { BufferJSON } = await import('@whiskeysockets/baileys');
  const dependencies = {
    createAuthStore: async id => { const store = await createFirestoreAuthStore(id, { db, encrypt, decrypt }); owners.set(store.state, id); return store; },
    createSocket: async options => {
      const socket = { options, empresaId: owners.get(options.auth), ev: new EventEmitter(), logouts: 0, ended: 0,
        user: { id: '5511987654321:3@s.whatsapp.net', name: 'Conta QA' },
        async sendMessage(jid, body) { enviados.push({ empresaId: socket.empresaId, jid, body }); return { key: { id: `qa-message-${enviados.length}` } }; },
        async logout() { socket.logouts++; }, end() { socket.ended++; },
      };
      sockets.push(socket); return socket;
    },
  };
  service = createWhatsappService({ ...dependencies, ownerId: `runtime-a-${suffix}` });
  secondService = createWhatsappService({ ...dependencies, ownerId: `runtime-b-${suffix}` });
  await Promise.all([empresaId, outraId].map(id => db.collection('empresas').doc(id).set({ nome: 'QR fixture', ativo: true })));
  async function usuario(role, tenant = empresaId) {
    const email = `${role}-${tenant}@qr.test`, password = 'qr-fixture-123';
    const record = await auth.createUser({ email, password }); uids.push(record.uid);
    const claims = { role, ...(role === 'super_admin' ? {} : { empresaId: tenant }) };
    await auth.setCustomUserClaims(record.uid, claims);
    await db.collection('usuarios').doc(record.uid).set({ ...claims, email, nome: role, ativo: true, telefone: null });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const body = await response.json(); assert.equal(response.status, 200, JSON.stringify(body));
    return { uid: record.uid, token: body.idToken };
  }
  const gestor = await usuario('gestor'), camareira = await usuario('camareira'), admin = await usuario('super_admin'), outroGestor = await usuario('gestor', outraId);
  const app = express(); app.use(express.json()); app.use('/api/whatsapp', createWhatsappRouter(service)); app.use(errorHandler);
  server = app.listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api/whatsapp`;
  async function api(path, { method = 'GET', body, user = gestor, headers = {} } = {}) {
    const response = await fetch(`${base}${path}`, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user.token}` } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    return { status: response.status, body: await response.json() };
  }
  const config = (tenant = empresaId) => db.collection('empresas').doc(tenant).collection('config');
  const secretQr = `mock-pairing-secret-${suffix}`;
  async function until(check) { const end = Date.now() + 5_000; while (!await check()) { assert.ok(Date.now() < end, 'Estado não convergiu'); await new Promise(resolve => setTimeout(resolve, 10)); } }

  await t.test('GET não cria socket nem dados; rotas exigem gestão e tenant', async () => {
    for (const path of ['/config', '/estado']) { const r = await api(path); assert.equal(r.status, 200); assert.equal(r.body.status, 'desconectado'); assert.equal(r.body.driver, 'web'); }
    assert.equal(sockets.length, 0); assert.equal((await config().get()).size, 0);
    for (const [path, method, body] of [['/config', 'GET'], ['/config', 'PUT', { ativo: false }], ['/conectar', 'POST'], ['/desconectar', 'POST'], ['/teste', 'POST', { telefone: '11999999999' }]]) {
      assert.equal((await api(path, { method, body, user: null })).status, 401);
      assert.equal((await api(path, { method, body, user: camareira })).status, 403);
      assert.equal((await api(path, { method, body, user: admin })).status, 400);
    }
    assert.equal((await api('/config', { user: admin, headers: { 'X-Empresa-Id': '../bad' } })).status, 400);
    assert.equal(sockets.length, 0);
  });

  await t.test('conectar é idempotente; QR só em memória e protocolos sem histórico', async () => {
    const responses = await Promise.all(Array.from({ length: 4 }, () => api('/conectar', { method: 'POST' })));
    responses.forEach(r => assert.equal(r.status, 200)); assert.equal(sockets.length, 1);
    assert.equal(sockets[0].options.syncFullHistory, false); assert.equal(sockets[0].options.shouldSyncHistoryMessage({}), false);
    sockets[0].ev.emit('connection.update', { qr: secretQr });
    await until(async () => (await api('/estado')).body.status === 'aguardando_qr');
    const r = (await api('/estado')).body; assert.match(r.qrDataUrl, /^data:image\/png;base64,/); assert.ok(r.qrExpiraEm);
    const cfg = await config().get(); assert.ok(!JSON.stringify(cfg.docs.map(d => d.data())).includes(secretQr));
    assert.equal(enviados.length, 0); assert.equal(externas, 0);
  });

  await t.test('segunda instância não abre socket nem limpa a autenticação do proprietário', async () => {
    const conflict = await secondService.conectar(empresaId); assert.equal(conflict.status, 'ocupado'); assert.equal(sockets.length, 1);
    assert.equal((await secondService.desconectar(empresaId)).status, 'ocupado'); assert.equal(sockets[0].ended, 0);
    const foreign = await api('/estado', { user: outroGestor }); assert.equal(foreign.body.status, 'desconectado'); assert.equal(foreign.body.qrDataUrl, null);
    await api('/conectar', { method: 'POST', headers: { 'X-Empresa-Id': outraId } }); assert.equal(sockets.length, 1);
  });

  await t.test('open persiste credenciais criptografadas, limpa QR e expõe só número/perfil', async () => {
    const socket = sockets[0]; socket.options.auth.creds.registered = true;
    socket.options.auth.creds.me = { id: '5511987654321@s.whatsapp.net', name: 'Conta QA' };
    socket.ev.emit('creds.update', {}); socket.ev.emit('connection.update', { connection: 'open' });
    await until(async () => (await config().doc('whatsapp_auth').get()).exists && (await config().doc('whatsapp').get()).data()?.numero);
    const authDoc = (await config().doc('whatsapp_auth').get()).data();
    assert.deepEqual(Object.keys(authDoc), ['dataEnc']);
    const creds = JSON.parse(decrypt(authDoc.dataEnc), BufferJSON.reviver); assert.equal(creds.registered, true);
    assert.ok(!authDoc.dataEnc.includes('registered')); assert.ok(!authDoc.dataEnc.includes('5511987654321'));
    const r = (await api('/estado')).body; assert.equal(r.status, 'conectado'); assert.equal(r.qrDataUrl, null); assert.equal(r.numero, '5511987654321');
    assert.ok(!JSON.stringify(r).includes('dataEnc')); assert.ok(!JSON.stringify(r).includes('noiseKey'));
  });

  await t.test('teste envia só pelo socket fake, aplica cooldown e pausa respeita propriedade', async () => {
    const r = await api('/teste', { method: 'POST', body: { telefone: '11999999999' } }); assert.equal(r.status, 200, JSON.stringify(r.body)); assert.equal(r.body.enviado, true);
    assert.equal(enviados.length, 1); assert.equal(enviados[0].jid, '5511999999999@s.whatsapp.net'); assert.equal(enviados[0].empresaId, empresaId);
    assert.equal((await api('/teste', { method: 'POST', body: { telefone: '11999999999' } })).status, 429);
    const paused = await api('/config', { method: 'PUT', body: { ativo: false } }); assert.equal(paused.body.ativo, false);
    assert.equal((await service.enviar(empresaId, '11999999999', 'Não enviar')).enviado, false);
    assert.equal(enviados.length, 1);
    await api('/config', { method: 'PUT', body: { ativo: false }, user: outroGestor });
    assert.equal((await api('/teste', { method: 'POST', body: { telefone: '11999999999' }, user: outroGestor })).status, 502);
    assert.equal(enviados.length, 1); assert.equal(externas, 0);
  });

  await t.test('desconectar limpa somente auth/lease próprios e pausa avisos sem callbacks tardios', async () => {
    const r = await api('/desconectar', { method: 'POST' }); assert.equal(r.status, 200); assert.equal(r.body.status, 'desconectado');
    assert.equal(r.body.sessionEnabled, false); assert.equal(r.body.ativo, false); assert.equal(r.body.qrDataUrl, null);
    assert.equal((await config().doc('whatsapp_auth').get()).exists, false); assert.equal((await config().doc('whatsapp_runtime').get()).exists, false);
    assert.equal(sockets[0].logouts, 1); sockets[0].ev.emit('creds.update', {}); sockets[0].ev.emit('connection.update', { qr: 'late-secret' });
    await new Promise(resolve => setImmediate(resolve)); assert.equal((await config().doc('whatsapp_auth').get()).exists, false);
    assert.equal((await api('/estado')).body.qrDataUrl, null); assert.equal((await config(outraId).doc('whatsapp').get()).data().ativo, false);
  });
});
