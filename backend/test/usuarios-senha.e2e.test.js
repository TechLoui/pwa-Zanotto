import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, generateKeyPairSync } from 'node:crypto';
const enabled = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].every(key => /^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] || ''));
test('administrator changes passwords through the API without leaking credentials or touching work', { skip: !enabled, timeout: 120000 }, async t => {
  const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project, client_email: `password-test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }), JOBS_ENABLED: 'false', ENCRYPTION_KEY: '22'.repeat(32), WHATSAPP_DRIVER: 'console' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, ...args) => { const u = new URL(typeof input === 'string' || input instanceof URL ? input : input.url); assert(['127.0.0.1','localhost','[::1]'].includes(u.hostname)); return originalFetch(input, ...args); };
  const { db, auth } = await import('../src/config/firebase.js');
  const { createApp } = await import('../src/app.js');
  const company = db.collection('empresas').doc('password-' + randomUUID()), other = db.collection('empresas').doc('password-other-' + randomUUID());
  await Promise.all([company.set({ ativo: true }), other.set({ ativo: true })]);
  const users = [], initial = 'fixture-old-123', next = 'fixture-new-456';
  const server = createApp().listen(0, '127.0.0.1'); await new Promise(r => server.once('listening', r));
  t.after(async () => { server.closeAllConnections(); await new Promise(r => server.close(r)); await Promise.all([db.recursiveDelete(company),db.recursiveDelete(other)]); for (const uid of users) { await auth.deleteUser(uid); await db.recursiveDelete(db.collection('usuarios').doc(uid)); } globalThis.fetch = originalFetch; });
  async function signin(email, password) {
    const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({email,password,returnSecureToken:true}) }); return { status:r.status, body:await r.json() };
  }
  async function actor(role, empresaId = company.id, extra = {}) {
    const email = randomUUID() + '@password.test', a = await auth.createUser({ email, password:initial }); users.push(a.uid);
    await auth.setCustomUserClaims(a.uid, { role, empresaId });
    await db.collection('usuarios').doc(a.uid).set({ nome:role, email, role, empresaId, ativo:true, ...extra });
    return { uid:a.uid, email, token:(await signin(email,initial)).body.idToken };
  }
  const manager = await actor('gestor'), worker = await actor('camareira', company.id, { criadoPor:manager.uid }), foreign = await actor('camareira',other.id), peer = await actor('gestor'), ownedManager = await actor('gestor',company.id,{criadoPor:manager.uid});
  const job = company.collection('limpezas').doc('active'); await job.set({ camareiraId:worker.uid,status:'em_andamento',iniciadoEm:new Date(),valorAplicado:6 }); const before = (await job.get()).data();
  async function post(who, uid, body = { senha:next,confirmacao:next }) {
    const r = await fetch(`http://127.0.0.1:${server.address().port}/api/usuarios/${uid}/senha`, { method:'POST',headers:{Authorization:'Bearer '+who.token,'Content-Type':'application/json'},body:JSON.stringify(body) }); return {status:r.status,body:await r.json()};
  }
  await t.test('invalid input and unauthorized targets make no credential changes', async () => {
    assert.equal((await post(manager,worker.uid,{senha:'123',confirmacao:'123'})).status,400);
    assert.equal((await post(manager,worker.uid,{senha:next,confirmacao:initial})).status,400);
    for (const target of [foreign,peer,manager]) assert.equal((await post(manager,target.uid)).status,403);
    assert.equal((await post(worker,manager.uid)).status,403);
    await db.collection('usuarios').doc(manager.uid).update({ativo:false}); assert.equal((await post(manager,worker.uid)).status,403); await db.collection('usuarios').doc(manager.uid).update({ativo:true});
    assert.equal((await signin(worker.email,initial)).status,200);
  });
  await t.test('successful change requires new password, records its actor, and preserves active work', async () => {
    const r = await post(manager,worker.uid); assert.equal(r.status,200); assert.deepEqual(r.body,{ok:true});
    assert.notEqual((await signin(worker.email,initial)).status,200); assert.equal((await signin(worker.email,next)).status,200);
    assert.deepEqual((await job.get()).data(),before);
    const profile=(await db.collection('usuarios').doc(worker.uid).get()).data(); assert.equal(profile.senhaAlteradaPor,manager.uid);
    const audit=await db.collection('usuarios').doc(worker.uid).collection('auditoria_acesso').get(); assert.equal(audit.size,1);
    const stored=JSON.stringify({profile,audit:audit.docs.map(d=>d.data())}); assert(!stored.includes(next)); assert(!stored.includes(initial));
  });
  await t.test('administrator can also change the password of a manager he created', async () => { assert.equal((await post(manager,ownedManager.uid)).status,200); });
});
