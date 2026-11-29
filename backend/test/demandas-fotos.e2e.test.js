/** Real local transactions, Storage in memory; no production transport. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
import admin from 'firebase-admin';

assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(127\.0\.0\.1|localhost):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `area-photos@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  FIREBASE_STORAGE_BUCKET: `${project}.appspot.com`, JOBS_ENABLED: 'false',
});
const { db } = await import('../src/config/firebase.js');
const { fotosDemandas: photos, createFotosService } = await import('../src/services/fotos.service.js');
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

test('provas de demandas são internas, privadas e imutáveis após encerramento', { timeout: 90000 }, async t => {
  const empresaId = 'area-photos-' + randomUUID(), tenant = db.collection('empresas').doc(empresaId);
  const owner = { uid: 'area-photo-owner', role: 'camareira' };
  const other = { uid: 'area-photo-other', role: 'camareira' };
  const manager = { uid: 'area-photo-manager', role: 'gestor' };
  const objects = new Map(); let afterSave = null, beforeTransaction = null;
  const storage = admin.storage(), originalBucket = storage.bucket, originalTransaction = db.runTransaction;
  storage.bucket = () => ({ file: path => ({
    async save(buffer) { objects.set(path, Buffer.from(buffer)); if (afterSave) { const change = afterSave; afterSave = null; await change(); } },
    async delete() { objects.delete(path); },
    async getSignedUrl() { return ['https://storage.invalid/' + path]; },
  }) });
  db.runTransaction = async function (...args) {
    if (beforeTransaction) { const change = beforeTransaction; beforeTransaction = null; await change(); }
    return originalTransaction.apply(this, args);
  };
  t.after(async () => { storage.bucket = originalBucket; db.runTransaction = originalTransaction; await db.recursiveDelete(tenant); });
  await tenant.set({ ativo: true });
  const room = tenant.collection('quartos').doc('same-id'), cleaning = tenant.collection('limpezas').doc('same-id');
  const originalRoom = { statusLimpeza: 'limpo', artaxId: 'preserved', limpezaAtivaId: null };
  const originalCleaning = { status: 'concluida', valor: 6, fotos: [] };
  await room.set(originalRoom); await cleaning.set(originalCleaning);
  async function fixture(id, status = 'em_andamento') {
    afterSave = beforeTransaction = null;
    const ref = tenant.collection('demandas').doc(id);
    await ref.set({ camareiraId: owner.uid, status, fotos: [], valor: 0 });
    return ref;
  }
  const rejects = (fn, code) => assert.rejects(fn, error => error.status === code);

  await t.test('somente coleções fixas são aceitas e IDs inválidos são rejeitados', async () => {
    assert.throws(() => createFotosService({ colecao: 'quartos' }), TypeError);
    await rejects(() => photos.listarFotos(empresaId, '../limpezas/x', manager), 400);
  });
  await t.test('não aceita comprovantes antes do início', async () => {
    const ref = await fixture('pending', 'pendente');
    await rejects(() => photos.adicionarFoto(empresaId, ref.id, owner, jpeg), 400);
    assert.deepEqual((await ref.get()).data().fotos, []);
  });
  await t.test('só responsável edita e outra camareira não acessa fotos', async () => {
    const ref = await fixture('permissions');
    for (const actor of [other, manager]) await rejects(() => photos.adicionarFoto(empresaId, ref.id, actor, jpeg), 403);
    await rejects(() => photos.listarFotos(empresaId, ref.id, other), 403);
  });
  await t.test('arquivo de área usa caminho próprio sem alterar quarto ou limpeza com mesmo ID', async () => {
    const ref = await fixture('same-id');
    const photo = await photos.adicionarFoto(empresaId, ref.id, owner, jpeg);
    assert.ok(photo.path.startsWith(`empresas/${empresaId}/demandas/same-id/`));
    assert.deepEqual((await ref.get()).data().fotos, [photo]);
    assert.deepEqual((await room.get()).data(), originalRoom);
    assert.deepEqual((await cleaning.get()).data(), originalCleaning);
    for (const actor of [manager, owner]) {
      const list = await photos.listarFotos(empresaId, ref.id, actor);
      assert.equal(list.length, 1); assert.ok(list[0].url); assert.equal(list[0].path, undefined);
    }
    await rejects(() => photos.listarFotos(empresaId + '-other', ref.id, manager), 404);
    await photos.removerFoto(empresaId, ref.id, owner, photo.id);
    assert.equal(objects.has(photo.path), false);
  });
  await t.test('conclusão concorrente limpa apenas o novo upload e não anexa prova tardia', async () => {
    const ref = await fixture('upload-complete');
    const before = new Set(objects.keys());
    afterSave = () => ref.update({ status: 'concluida' });
    await rejects(() => photos.adicionarFoto(empresaId, ref.id, owner, jpeg), 400);
    assert.deepEqual(new Set(objects.keys()), before);
    assert.deepEqual((await ref.get()).data().fotos, []);
  });
  await t.test('mudança da responsável durante upload impede anexação e limpa objeto', async () => {
    const ref = await fixture('upload-reassigned');
    const before = new Set(objects.keys());
    afterSave = () => ref.update({ camareiraId: other.uid });
    await rejects(() => photos.adicionarFoto(empresaId, ref.id, owner, jpeg), 403);
    assert.deepEqual(new Set(objects.keys()), before);
  });
  await t.test('conclusão durante remoção preserva prova e objeto', async () => {
    const ref = await fixture('delete-complete');
    const photo = await photos.adicionarFoto(empresaId, ref.id, owner, jpeg);
    beforeTransaction = () => ref.update({ status: 'concluida' });
    await rejects(() => photos.removerFoto(empresaId, ref.id, owner, photo.id), 400);
    assert.equal(objects.has(photo.path), true);
    assert.deepEqual((await ref.get()).data().fotos, [photo]);
  });
  await t.test('encerramento bloqueia novas edições e conserva evidências para gestor e responsável', async () => {
    const ref = await fixture('history');
    const photo = await photos.adicionarFoto(empresaId, ref.id, owner, jpeg);
    await ref.update({ status: 'cancelada' });
    await rejects(() => photos.adicionarFoto(empresaId, ref.id, owner, jpeg), 400);
    await rejects(() => photos.removerFoto(empresaId, ref.id, owner, photo.id), 400);
    assert.equal((await photos.listarFotos(empresaId, ref.id, manager)).length, 1);
    assert.deepEqual((await room.get()).data(), originalRoom);
    assert.deepEqual((await cleaning.get()).data(), originalCleaning);
  });
});
