import test from 'node:test';
import assert from 'node:assert/strict';
import { createLoginAutofill, rememberedLoginEmailKey } from '../public/assets/js/login-autofill.js';

function harness({ storedEmail, native = false, credential, blockedStorage = false, throws = false } = {}) {
  const records = new Map(storedEmail ? [[rememberedLoginEmailKey, storedEmail]] : []), stores = [], gets = [], email = { value: '' }, password = { value: '' };
  const form = { elements: { namedItem: name => name === 'email' ? email : password } };
  const storage = { getItem: key => { if (blockedStorage) throw Error('Blocked'); return records.get(key) ?? null; }, setItem: (key, value) => { if (blockedStorage) throw Error('Blocked'); records.set(key, String(value)); }, removeItem: key => { if (blockedStorage) throw Error('Blocked'); records.delete(key); } };
  class PasswordCredential { constructor(data) { Object.assign(this, data, { type: 'password' }); } }
  const credentials = { store(value) { if (throws) throw Error('Manager unavailable'); stores.push(value); return Promise.resolve(value); }, get(value) { if (throws) throw Error('Manager unavailable'); gets.push(value); return Promise.resolve(credential); } };
  return { records, stores, gets, email, password, autofill: createLoginAutofill({ form, storage, credentials, PasswordCredential: native ? PasswordCredential : undefined, secure: true }) };
}
test('iPhone/Safari without PasswordCredential remembers only the opted-in email and leaves password autocomplete native', async () => {
  const h = harness(); h.autofill.capture('camareira@example.test', 'synthetic-secret'); await h.autofill.confirm(true);
  assert.deepEqual([...h.records], [[rememberedLoginEmailKey, 'camareira@example.test']]); assert.equal(h.stores.length, 0);
  await h.autofill.restore(); assert.equal(h.email.value, 'camareira@example.test'); assert.equal(h.password.value, ''); assert.equal(h.gets.length, 0);
});
test('opt-in can hand a successful credential to the native manager without placing its password in app storage', async () => {
  const h = harness({ native: true }); h.autofill.capture('camareira@example.test', 'synthetic-secret'); await h.autofill.confirm(true);
  assert.equal(h.stores.length, 1); assert.equal(h.stores[0].password, 'synthetic-secret'); assert.equal([...h.records.values()].some(value => value.includes('synthetic-secret')), false);
});
test('No clears the remembered email and never asks a native manager to save the password', async () => {
  const h = harness({ native: true, storedEmail: 'old@example.test' }); h.autofill.capture('new@example.test', 'synthetic-secret'); await h.autofill.confirm(false);
  assert.equal(h.records.size, 0); assert.equal(h.stores.length, 0);
});
test('silent autofill fills only the matching opted-in account and never overwrites fields already typed', async () => {
  const matching = harness({ native: true, storedEmail: 'camareira@example.test', credential: { type: 'password', id: 'camareira@example.test', password: 'native-manager-value' } });
  await matching.autofill.restore(); assert.equal(matching.password.value, 'native-manager-value'); assert.deepEqual(matching.gets, [{ password: true, mediation: 'silent' }]);
  for (const options of [{ credential: { type: 'password', id: 'another@example.test', password: 'wrong' } }, { typed: true }]) {
    const h = harness({ native: true, storedEmail: 'camareira@example.test', ...options }); if (options.typed) { h.email.value = 'typed@example.test'; h.password.value = 'typed'; }
    await h.autofill.restore(); assert.equal(h.password.value, options.typed ? 'typed' : '');
  }
});
test('blocked storage and rejected native managers never prevent the login flow', async () => {
  const h = harness({ native: true, blockedStorage: true, throws: true }); h.autofill.capture('camareira@example.test', 'synthetic-secret'); await h.autofill.confirm(true); assert.equal(await h.autofill.restore(), false);
  const saved = harness({ native: true, storedEmail: 'camareira@example.test', throws: true }); await saved.autofill.restore(); assert.equal(saved.email.value, 'camareira@example.test'); assert.equal(saved.password.value, '');
});
