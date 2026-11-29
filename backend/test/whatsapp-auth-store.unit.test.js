import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv } from 'node:crypto';
import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { createFirestoreAuthStore } from '../src/services/whatsapp/auth-store.js';

// Real AES-GCM and real SDK codecs; this fixed key exists only in these tests.
const key = Buffer.alloc(32, 0x51);
let sequence = 0;
const encrypt = text => {
  const iv = Buffer.alloc(12); iv.writeUInt32BE(++sequence, 8);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map(part => part.toString('base64')).join('.');
};
const decrypt = value => {
  const [iv, tag, data] = value.split('.').map(part => Buffer.from(part, 'base64'));
  const decipher = createDecipheriv('aes-256-gcm', key, iv); decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
};

function fakeFirestore() {
  const records = new Map(), writes = [];
  let beforeWrite = async () => {};
  const snapshot = ref => ({ id: ref.path.split('/').at(-1), ref, exists: records.has(ref.path), data: () => structuredClone(records.get(ref.path)) });
  const collection = path => ({
    doc: id => document(path + '/' + id),
    limit: count => ({ get: async () => ({ docs: [...records.keys()].filter(p => p.startsWith(path + '/') && p.slice(path.length + 1).split('/').length === 1).slice(0, count).map(p => snapshot(document(p))) }) }),
  });
  const document = path => ({
    path,
    collection: name => collection(path + '/' + name),
    get: async () => snapshot(document(path)),
    set: async (fields, options) => {
      await beforeWrite([{ type: 'set', path, fields }]);
      records.set(path, { ...(options?.merge ? records.get(path) : {}), ...structuredClone(fields) });
      writes.push({ type: 'set', path });
    },
    delete: async () => { await beforeWrite([{ type: 'delete', path }]); records.delete(path); writes.push({ type: 'delete', path }); },
  });
  const db = {
    collection,
    getAll: async (...refs) => refs.map(snapshot),
    batch: () => {
      const changes = [];
      return {
        set: (ref, fields) => { changes.push({ type: 'set', path: ref.path, fields }); },
        delete: ref => { changes.push({ type: 'delete', path: ref.path }); },
        commit: async () => {
          assert.ok(changes.length <= 400, 'Lotes limitados'); await beforeWrite(changes);
          for (const change of changes) {
            if (change.type === 'delete') records.delete(change.path);
            else records.set(change.path, structuredClone(change.fields));
            writes.push({ type: change.type, path: change.path });
          }
        },
      };
    },
  };
  return { db, records, writes, beforeWrite(fn) { beforeWrite = fn; } };
}
const deps = fixture => ({ db: fixture.db, encrypt, decrypt, initAuthCreds, BufferJSON, proto });
const root = id => `empresas/${id}/config/whatsapp_auth`;

test('credenciais reais do SDK sobrevivem roundtrip criptografado e reabertura sem escrever ao consultar', async () => {
  const fixture = fakeFirestore();
  const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  assert.equal(store.hasCredentials, false); assert.equal(fixture.writes.length, 0);
  const noisePrivate = Buffer.from(store.state.creds.noiseKey.private);
  await store.saveCreds(); assert.equal(store.hasCredentials, true);
  assert.deepEqual(Object.keys(fixture.records.get(root('tenant-a'))), ['dataEnc']);
  assert.doesNotMatch(fixture.records.get(root('tenant-a')).dataEnc, /noiseKey|registrationId/);
  await store.close();
  const count = fixture.writes.length;
  const reopened = await createFirestoreAuthStore('tenant-a', deps(fixture));
  assert.equal(reopened.hasCredentials, true); assert.equal(fixture.writes.length, count);
  assert.ok(Buffer.isBuffer(reopened.state.creds.noiseKey.private));
  assert.deepEqual(reopened.state.creds.noiseKey.private, noisePrivate);
  assert.equal(reopened.state.creds.registrationId, store.state.creds.registrationId);
});

test('Signal keys preservam Buffer/Uint8Array, IDs com barras e proto app-state-sync-key', async () => {
  const fixture = fakeFirestore(); const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  const appState = proto.Message.AppStateSyncKeyData.fromObject({ keyData: Buffer.from([4, 5, 6]), fingerprint: { rawId: 7, currentIndex: 1, deviceIndexes: [1, 2] }, timestamp: '1234' });
  await store.state.keys.set({ session: { 'jid/with:punctuation': { buffer: Buffer.from([1, 2, 3]), typed: new Uint8Array([9, 8]) } }, 'app-state-sync-key': { app: appState } });
  const restored = await store.state.keys.get('session', ['jid/with:punctuation', 'missing']);
  assert.ok(Buffer.isBuffer(restored['jid/with:punctuation'].buffer));
  assert.deepEqual([...restored['jid/with:punctuation'].buffer], [1, 2, 3]);
  assert.deepEqual([...restored['jid/with:punctuation'].typed], [9, 8]);
  assert.equal(restored.missing, undefined);
  const value = (await store.state.keys.get('app-state-sync-key', ['app'])).app;
  assert.ok(value instanceof proto.Message.AppStateSyncKeyData);
  assert.deepEqual([...value.keyData], [4, 5, 6]);
  assert.equal(value.timestamp.toString(), '1234');
  for (const path of fixture.records.keys()) assert.match(path, /^empresas\/tenant-a\/config\/whatsapp_auth\/keys\/[a-f0-9]{64}$/);
});

test('null exclui chave, undefined não grava e categorias/tenants não se confundem', async () => {
  const fixture = fakeFirestore();
  const a = await createFirestoreAuthStore('tenant-a', deps(fixture)), b = await createFirestoreAuthStore('tenant-b', deps(fixture));
  await a.state.keys.set({ session: { same: { data: Buffer.from([1]) } }, 'sender-key': { same: { data: Buffer.from([2]) } } });
  await b.state.keys.set({ session: { same: { data: Buffer.from([3]) } } });
  await a.state.keys.set({ session: { same: null, ignored: undefined } });
  assert.equal((await a.state.keys.get('session', ['same'])).same, undefined);
  assert.deepEqual([...(await a.state.keys.get('sender-key', ['same'])).same.data], [2]);
  assert.deepEqual([...(await b.state.keys.get('session', ['same'])).same.data], [3]);
  assert.equal(fixture.records.size, 2);
});

test('fila preserva ordem, captura valores antes de mutação e keys.set aguarda persistência', async () => {
  const fixture = fakeFirestore(); let release, started;
  const began = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  fixture.beforeWrite(async () => { started(); await gate; });
  const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  store.state.creds.testCounter = 1;
  const one = store.saveCreds();
  store.state.creds.testCounter = 2;
  const two = store.saveCreds();
  let persisted = false;
  const buffer = Buffer.from([6]);
  const keys = store.state.keys.set({ session: { key: { data: buffer } } }).then(() => { persisted = true; });
  buffer[0] = 99;
  await began; assert.equal(persisted, false); assert.equal(fixture.records.size, 0);
  release(); await Promise.all([one, two, keys]);
  assert.equal(JSON.parse(decrypt(fixture.records.get(root('tenant-a')).dataEnc), BufferJSON.reviver).testCounter, 2);
  assert.deepEqual([...(await store.state.keys.get('session', ['key'])).key.data], [6]);
});

test('close drena fila aceita e impede chamadas atrasadas; clear não ressuscita auth nem apaga vizinhos', async () => {
  const fixture = fakeFirestore(); let release, started;
  const began = new Promise(resolve => { started = resolve; });
  const gate = new Promise(resolve => { release = resolve; });
  fixture.beforeWrite(async () => { started(); await gate; });
  const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  const first = store.saveCreds();
  const queued = store.state.keys.set({ session: { old: { data: Buffer.from([1]) } } });
  await began;
  const closing = store.close();
  assert.equal(await store.saveCreds(), false); assert.equal(await store.state.keys.set({ session: { late: {} } }), false);
  const clearing = store.clear(); assert.equal(store.clear(), clearing);
  fixture.records.set('empresas/tenant-a/config/whatsapp', { ativo: true });
  fixture.records.set('empresas/tenant-a/config/artax', { preserved: true });
  fixture.records.set('empresas/tenant-a/branding/logo', { preserved: true });
  fixture.records.set(root('tenant-b'), { preserved: true });
  release(); await Promise.all([first, queued, closing, clearing, store.close(), store.clear()]);
  assert.equal(store.hasCredentials, false);
  assert.deepEqual([...fixture.records.keys()].sort(), ['empresas/tenant-a/branding/logo', 'empresas/tenant-a/config/artax', 'empresas/tenant-a/config/whatsapp', root('tenant-b')].sort());
  assert.equal(await store.saveCreds(), false);
  assert.equal((await store.state.keys.get('session', ['old'])).old, undefined);
  assert.ok(!fixture.records.has(root('tenant-a')));
});

test('clear remove mais de um lote de keys e mantém o outro tenant', async () => {
  const fixture = fakeFirestore(); const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  const entries = Object.fromEntries(Array.from({ length: 405 }, (_, i) => [`key-${i}`, { data: Buffer.from([i % 255]) }]));
  await store.saveCreds(); await store.state.keys.set({ session: entries });
  fixture.records.set(root('tenant-b') + '/keys/another', { dataEnc: 'untouched' });
  assert.equal(fixture.records.size, 407);
  await store.clear();
  assert.deepEqual([...fixture.records.keys()], [root('tenant-b') + '/keys/another']);
});

test('falhas de armazenamento/criptografia são sanitizadas e não transformam auth corrompida em sessão nova', async () => {
  const fixture = fakeFirestore();
  fixture.records.set(root('tenant-a'), { dataEnc: 'corrupted-private-secret' });
  await assert.rejects(createFirestoreAuthStore('tenant-a', deps(fixture)), error => error.code === 'WHATSAPP_AUTH_STORE_FAILED' && !/secret|decrypt|auth tag/i.test(error.message));
  assert.equal(fixture.writes.length, 0);
  fixture.records.clear();
  const store = await createFirestoreAuthStore('tenant-a', deps(fixture));
  fixture.beforeWrite(async () => { throw new Error('private-secret-in-driver-error'); });
  await assert.rejects(store.saveCreds(), error => error.code === 'WHATSAPP_AUTH_STORE_FAILED' && !error.message.includes('private-secret'));
  fixture.beforeWrite(async () => {});
  await store.saveCreds(); assert.equal(store.hasCredentials, true);
  await assert.rejects(createFirestoreAuthStore('../tenant-b', deps(fixture)));
});
