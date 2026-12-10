/** Emulator only; browser gateways are replaced before importing the real app. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, createECDH, randomBytes, randomUUID } from 'node:crypto';
import webpush from 'web-push';
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
assert.match(process.env.FIREBASE_AUTH_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = 'demo-zanotto-push';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.FIREBASE_SERVICE_ACCOUNT = JSON.stringify({ type: 'service_account', project_id: project, client_email: `push@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });
process.env.ENCRYPTION_KEY = randomBytes(32).toString('hex'); process.env.PUBLIC_APP_URL = 'https://app.fixture.test';
process.env.PUSH_JOBS_ENABLED = 'false';
const nativeFetch = globalThis.fetch;
globalThis.fetch = (url, options) => { assert.match(new URL(url).hostname, /^(127\.0\.0\.1|localhost)$/); return nativeFetch(url, options); };
const sent = []; webpush.sendNotification = async (subscription, payload) => { sent.push({ endpoint: subscription.endpoint, ...JSON.parse(payload) }); return { statusCode: 201 }; };
const { auth, db } = await import('../src/config/firebase.js');
const { createApp } = await import('../src/app.js');
const { processPushCompany } = await import('../src/services/push.service.js');
const { pushAccount } = await import('../src/services/push.policy.js');

test('real notification routes and durable Firebase deduplication without any external dispatch or PMS', async t => {
  const empresaId = 'push-' + randomUUID(), company = db.collection('empresas').doc(empresaId), docs = [], uids = [];
  await company.set({ nome: 'Casa fixture', ativo: true });
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(resolve => server.once('listening', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.close(); await db.recursiveDelete(company); for (const id of docs) await db.collection('push_aparelhos').doc(id).delete(); for (const uid of uids) { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); } });
  async function person(role, name) {
    const email = `${name}-${randomUUID()}@fixture.test`, password = 'Fixture-only-123';
    const user = await auth.createUser({ email, password }); uids.push(user.uid);
    await auth.setCustomUserClaims(user.uid, { role, empresaId });
    await db.collection('usuarios').doc(user.uid).set({ nome: name, role, empresaId, ativo: true });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fixture`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
    return { uid: user.uid, token: (await response.json()).idToken };
  }
  const fran = await person('camareira', 'fran'), dayane = await person('camareira', 'dayane'), manager = await person('gestor', 'gestor');
  async function api(user, method, path, body) {
    const response = await fetch(origin + '/api/notificacoes' + path, { method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: 'Bearer ' + user.token } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  }
  function subscription(name) { const key = createECDH('prime256v1'); key.generateKeys(); return { endpoint: 'https://fcm.googleapis.com/fcm/send/' + name, keys: { p256dh: key.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } }; }
  const fSub = subscription('fran-' + empresaId), dSub = subscription('dayane-' + empresaId);
  await t.test('authentication, live authorization, valid keys and persistent encrypted VAPID identity', async () => {
    assert.equal((await api(null, 'GET', '/config')).status, 401);
    const first = await api(fran, 'GET', '/config'), second = await api(dayane, 'GET', '/config');
    assert.equal(first.status, 200); assert.equal(first.body.publicKey, second.body.publicKey); assert.equal(first.body.account, pushAccount(fran.uid));
    assert.deepEqual(Object.keys(first.body).sort(), ['account', 'publicKey']);
    const stored = (await db.collection('sistema').doc('web_push').get()).data(); assert(stored.privateKeyEnc.includes('.')); assert(!stored.privateKey);
    assert.equal((await api(fran, 'POST', '/aparelhos', { subscription: { ...fSub, endpoint: 'https://127.0.0.1/admin' } })).status, 400);
    for (const [user, sub] of [[fran, fSub], [dayane, dSub]]) { const result = await api(user, 'POST', '/aparelhos', { subscription: sub }); assert.equal(result.status, 201); docs.push(result.body.id); }
    assert.equal(sent.length, 0);
  });
  await t.test('reception/API dirty availability reaches all eligible subscribed maids, scans do not repeat it', async () => {
    const ref = company.collection('quartos').doc('01'); await ref.set({ numero: '01', ativo: true, statusLimpeza: 'sujo', limpezaRevisao: 1 });
    await Promise.all([processPushCompany(empresaId), processPushCompany(empresaId)]); assert.equal(sent.length, 2); assert(sent.every(item => item.empresaId === empresaId));
    await ref.update({ sincronizadoEm: new Date() }); await processPushCompany(empresaId); assert.equal(sent.length, 2);
  });
  await t.test('a directed room service reaches only its owner, then only the new owner after reassignment', async () => {
    const room = company.collection('quartos').doc('02'), job = company.collection('limpezas').doc('l2');
    await room.set({ numero: '02', ativo: true, statusLimpeza: 'sujo', limpezaAtivaId: 'l2' });
    await job.set({ quartoId: '02', status: 'pendente', servicoId: 'arrumacao', servicoNome: 'Arrumação', camareiraId: fran.uid });
    let before = sent.length; await processPushCompany(empresaId); assert.equal(sent.length, before + 1); assert.equal(sent.at(-1).account, pushAccount(fran.uid));
    await job.update({ camareiraId: dayane.uid, atribuidaEm: new Date() }); before = sent.length; await processPushCompany(empresaId); assert.equal(sent.length, before + 1); assert.equal(sent.at(-1).account, pushAccount(dayane.uid));
  });
  await t.test('next check-in is a new event, unchanged arrival refresh is not', async () => {
    const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const ref = company.collection('config').doc('proximos_checkins'); await ref.set({ completa: true, inicio: date, fim: date, quartos: { '01': { data: date } }, atualizadoEm: new Date() });
    let before = sent.length; await processPushCompany(empresaId); assert.equal(sent.length, before + 2); assert.match(sent.at(-1).title, /check-in hoje/);
    await ref.update({ atualizadoEm: new Date() }); before = sent.length; await processPushCompany(empresaId); assert.equal(sent.length, before);
  });
  await t.test('a successful reception API write wakes notification delivery without waiting for the interval', async () => {
    await company.collection('quartos').doc('03').set({ numero: '03', ativo: true, statusLimpeza: 'limpo' });
    const before = sent.length; process.env.PUSH_JOBS_ENABLED = 'true';
    const response = await fetch(origin + '/api/limpezas', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + manager.token }, body: JSON.stringify({ quartoId: '03', servicoId: 'arrumacao' }) });
    assert.equal(response.status, 201, JSON.stringify(await response.json()));
    const deadline = Date.now() + 12000; while (sent.length < before + 2 && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
    process.env.PUSH_JOBS_ENABLED = 'false'; assert.equal(sent.length, before + 2); assert(sent.slice(before).every(item => item.body.includes('03')));
  });
  await t.test('another user cannot delete a device; explicit logout revokes only its own registration', async () => {
    assert.equal((await api(dayane, 'DELETE', '/aparelhos/' + docs[0])).status, 200); assert((await db.collection('push_aparelhos').doc(docs[0]).get()).exists);
    assert.equal((await api(fran, 'DELETE', '/aparelhos/' + docs[0])).status, 200); assert(!(await db.collection('push_aparelhos').doc(docs[0]).get()).exists);
    await db.collection('usuarios').doc(dayane.uid).update({ ativo: false }); assert.equal((await api(dayane, 'GET', '/config')).status, 403);
  });
});
