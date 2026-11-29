/** Real Firestore transactions on emulator; Storage transport held in memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import admin from 'firebase-admin';

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/,
  'Teste exige Firestore local');
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Teste recusa Firebase real');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `photos-test@${project}.iam.gserviceaccount.com`,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  FIREBASE_STORAGE_BUCKET: `${project}.appspot.com`, JOBS_ENABLED: 'false',
});
const { db } = await import('../src/config/firebase.js');
const photos = await import('../src/services/fotos.service.js');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

test('fotos revalidam responsável e situação no snapshot da transação', { timeout: 90_000 }, async t => {
  const tenantId = `photo-races-${randomUUID()}`, tenant = db.collection('empresas').doc(tenantId);
  const maid = { uid: 'photo-owner', role: 'camareira' };
  const objects = new Map(), deleted = [];
  let afterSave = null, beforeTransaction = null;
  const storage = admin.storage(), originalBucket = storage.bucket, originalTransaction = db.runTransaction;
  storage.bucket = () => ({ file: path => ({
    async save(buffer) {
      objects.set(path, Buffer.from(buffer));
      if (afterSave) { const change = afterSave; afterSave = null; await change(); }
    },
    async delete() { deleted.push(path); objects.delete(path); },
  }) });
  db.runTransaction = async function (...args) {
    if (beforeTransaction) { const change = beforeTransaction; beforeTransaction = null; await change(); }
    return originalTransaction.apply(this, args);
  };
  t.after(async () => {
    storage.bucket = originalBucket; db.runTransaction = originalTransaction;
    await db.recursiveDelete(tenant);
  });
  await tenant.set({ ativo: true, nome: 'Photo race emulator fixture' });
  const proof = id => ({ id: 'proof', path: `empresas/${tenantId}/limpezas/${id}/proof.jpg`, tipo: 'image/jpeg' });
  async function fixture(id, existingProof = false) {
    objects.clear(); deleted.length = 0; afterSave = beforeTransaction = null;
    const ref = tenant.collection('limpezas').doc(id), foto = proof(id);
    await ref.set({ status: 'pendente', camareiraId: maid.uid, fotos: existingProof ? [foto] : [] });
    if (existingProof) objects.set(foto.path, jpeg);
    return { ref, foto };
  }
  async function rejectsStatus(action, status) {
    await assert.rejects(action, error => { assert.equal(error.status, status); return true; });
  }

  await t.test('upload e remoção normais preservam metadados e objeto', async () => {
    const { ref } = await fixture('normal');
    const photo = await photos.adicionarFoto(tenantId, ref.id, maid, jpeg);
    assert.deepEqual((await ref.get()).data().fotos, [photo]);
    assert.deepEqual(objects.get(photo.path), jpeg);
    assert.deepEqual(await photos.removerFoto(tenantId, ref.id, maid, photo.id), { removida: photo.id });
    assert.deepEqual((await ref.get()).data().fotos, []);
    assert.equal(objects.size, 0); assert.deepEqual(deleted, [photo.path]);
  });

  await t.test('reatribuição durante upload rejeita a responsável anterior e remove objeto novo', async () => {
    const { ref } = await fixture('upload-reassigned');
    afterSave = () => ref.update({ camareiraId: 'new-owner' });
    await rejectsStatus(() => photos.adicionarFoto(tenantId, ref.id, maid, jpeg), 403);
    assert.equal((await ref.get()).data().camareiraId, 'new-owner');
    assert.deepEqual((await ref.get()).data().fotos, []); assert.equal(objects.size, 0); assert.equal(deleted.length, 1);
  });

  await t.test('conclusão durante upload preserva prova anterior e remove somente o novo objeto', async () => {
    const { ref, foto } = await fixture('upload-completed', true);
    afterSave = () => ref.update({ status: 'concluida' });
    await rejectsStatus(() => photos.adicionarFoto(tenantId, ref.id, maid, jpeg), 400);
    assert.deepEqual((await ref.get()).data().fotos, [foto]);
    assert.deepEqual([...objects.keys()], [foto.path]); assert.equal(deleted.length, 1); assert.notEqual(deleted[0], foto.path);
  });

  await t.test('remoção do documento durante upload retorna 404 e limpa o novo objeto', async () => {
    const { ref } = await fixture('upload-missing');
    afterSave = () => ref.delete();
    await rejectsStatus(() => photos.adicionarFoto(tenantId, ref.id, maid, jpeg), 404);
    assert.equal((await ref.get()).exists, false); assert.equal(objects.size, 0); assert.equal(deleted.length, 1);
  });

  await t.test('limite atingido durante upload mantém o limite e limpa o novo objeto', async () => {
    const { ref } = await fixture('upload-full');
    const existing = Array.from({ length: photos.MAX_FOTOS }, (_, index) => ({ id: `existing-${index}` }));
    afterSave = () => ref.update({ fotos: existing });
    await rejectsStatus(() => photos.adicionarFoto(tenantId, ref.id, maid, jpeg), 400);
    assert.deepEqual((await ref.get()).data().fotos, existing); assert.equal(objects.size, 0); assert.equal(deleted.length, 1);
  });

  await t.test('conclusão entre pré-leitura e exclusão conserva prova e objeto', async () => {
    const { ref, foto } = await fixture('delete-completed', true);
    beforeTransaction = () => ref.update({ status: 'concluida' });
    await rejectsStatus(() => photos.removerFoto(tenantId, ref.id, maid, foto.id), 400);
    assert.equal((await ref.get()).data().status, 'concluida'); assert.deepEqual((await ref.get()).data().fotos, [foto]);
    assert.equal(objects.has(foto.path), true); assert.deepEqual(deleted, []);
  });

  await t.test('reatribuição entre pré-leitura e exclusão conserva prova e objeto', async () => {
    const { ref, foto } = await fixture('delete-reassigned', true);
    beforeTransaction = () => ref.update({ camareiraId: 'new-owner' });
    await rejectsStatus(() => photos.removerFoto(tenantId, ref.id, maid, foto.id), 403);
    assert.deepEqual((await ref.get()).data().fotos, [foto]); assert.equal(objects.has(foto.path), true); assert.deepEqual(deleted, []);
  });

  await t.test('documento removido entre pré-leitura e exclusão retorna 404 sem apagar objeto', async () => {
    const { ref, foto } = await fixture('delete-missing', true);
    beforeTransaction = () => ref.delete();
    await rejectsStatus(() => photos.removerFoto(tenantId, ref.id, maid, foto.id), 404);
    assert.equal(objects.has(foto.path), true); assert.deepEqual(deleted, []);
  });
});
