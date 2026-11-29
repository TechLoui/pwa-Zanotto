import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFirestoreLease } from '../src/services/whatsapp/lease.js';

function fixture() {
  const data = new Map();
  const reference = path => ({ path, collection: part => reference(`${path}/${part}`), doc: part => reference(`${path}/${part}`) });
  let time = 100_000, tail = Promise.resolve();
  const db = {
    collection: name => reference(name),
    runTransaction: callback => {
      const result = tail.then(() => callback({
        get: async ref => ({ data: () => data.get(ref.path) }),
        set: (ref, value) => data.set(ref.path, value), delete: ref => data.delete(ref.path),
      }));
      tail = result.catch(() => {}); return result;
    },
  };
  return { lease: createFirestoreLease({ db, now: () => time }), data, advance: () => { time += 120_001; } };
}
const local = { ownerId: 'local', generation: 1 }, cloud = { ownerId: 'railway', generation: 1 };

test('uma propriedade tem apenas um dono; propriedades distintas são independentes', async () => {
  const { lease } = fixture();
  const results = await Promise.all([lease.acquire('casa', local), lease.acquire('casa', cloud)]);
  assert.deepEqual(results, [true, false]);
  assert.equal(await lease.acquire('outra', cloud), true);
  assert.equal(await lease.acquire('casa', local), true);
  assert.equal(await lease.acquire('casa', { ...local, generation: 2 }), false);
});

test('expiração permite retomar; processo antigo não renova nem remove o novo dono', async () => {
  const { lease, advance } = fixture();
  await lease.acquire('casa', local); advance();
  assert.equal(await lease.renew('casa', local), false);
  assert.equal(await lease.acquire('casa', cloud), true);
  await lease.release('casa', local);
  assert.equal(await lease.renew('casa', cloud), true);
  assert.equal(await lease.renew('casa', local), false);
  await lease.release('casa', cloud);
  assert.equal(await lease.acquire('casa', local), true);
});

test('geração anterior não encerra outra sessão e IDs inválidos não alcançam Firestore', async () => {
  const { lease, data } = fixture();
  await lease.acquire('casa', local); await lease.release('casa', local);
  const next = { ...local, generation: 2 }; await lease.acquire('casa', next);
  await lease.release('casa', local);
  assert.equal(await lease.renew('casa', next), true);
  for (const id of ['../outra', 'a/b', '', null]) await assert.rejects(lease.acquire(id, local));
  assert.equal(data.size, 1);
});
