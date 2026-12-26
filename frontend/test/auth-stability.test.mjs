import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/assets/js/auth.js', import.meta.url), 'utf8');
const signalSource = await fs.readFile(new URL('../public/assets/js/request-signal.js', import.meta.url), 'utf8');
const flush = async () => { for (let count = 0; count < 4; count++) await new Promise(resolve => setImmediate(resolve)); };
async function harness({ importsPending = false, readinessPending = false, persisted = false, tokenPending = false, tokenError = null, localUnsupported = false, signInPending = false, localPending = false, localStorageBlocked = false, legacySignals = false, profilePending = false, bodyPending = false } = {}) {
  const calls = { ready: 0, signIn: 0, signOut: 0, persistence: [], tokens: [], profile: 0 }, tasks = new Map(), session = new Map(); let clock = 0, taskId = 0;
  let completeSignIn, completePersistence, completeRestoration;
  const events = [];
  const restorationGate = new Promise(resolve => { completeRestoration = resolve; });
  const signInGate = new Promise(resolve => { completeSignIn = resolve; }), persistenceGate = new Promise(resolve => { completePersistence = resolve; });
  const setTimeout = (fn, delay = 0) => { const id = ++taskId; tasks.set(id, { fn, at: clock + delay }); return id; }, clearTimeout = id => tasks.delete(id);
  const storage = { getItem: key => session.get(key) ?? null, setItem: (key, value) => session.set(key, String(value)), removeItem: key => session.delete(key) };
  const user = { uid: 'fixture-user', email: 'fixture@example.test', async getIdToken(force = false) { calls.tokens.push(force); if (tokenError) throw Object.assign(new Error('Fixture token failure'), { code: tokenError }); if (tokenPending) return new Promise(() => {}); return 'fixture-token'; } };
  const auth = { currentUser: persisted ? user : null, authStateReady() { calls.ready++; return readinessPending ? restorationGate : Promise.resolve(); } };
  class BrowserEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } }
  const window = { APP_CONFIG: { firebase: { apiKey: 'fixture-key', projectId: 'fixture-project' }, sdkVersion: 'fixture', apiUrl: 'https://api.fixture.test', requestSignalModuleUrl: 'fixture:request-signal' }, dispatchEvent(event) { events.push(event.type); } };
  const location = { href: '/demandas' };
  const context = vm.createContext({ window, sessionStorage: storage, localStorage: { removeItem() { if (localStorageBlocked) throw Error('Storage blocked'); } }, location, CustomEvent: BrowserEvent, Event: BrowserEvent,
    setTimeout, clearTimeout, Promise, AbortController, AbortSignal: legacySignals ? undefined : AbortSignal, console, fetch: async url => { assert.equal(url, 'https://api.fixture.test/auth/me'); calls.profile++; if (profilePending) return new Promise(() => {}); return { ok: true, status: 200, json: async () => bodyPending ? new Promise(() => {}) : ({ usuario: { uid: user.uid, role: 'camareira' } }) }; } });
  const exports = {
    getAuth: () => auth, browserSessionPersistence: 'SESSION', browserLocalPersistence: 'LOCAL', indexedDBLocalPersistence: 'INDEXEDDB',
    async setPersistence(_auth, persistence) { calls.persistence.push(persistence); if (localUnsupported && persistence === 'LOCAL') throw Object.assign(new Error('Storage unavailable'), { code: 'auth/web-storage-unsupported' }); if (localPending && persistence === 'LOCAL') await persistenceGate; },
    async signInWithEmailAndPassword() { calls.signIn++; if (signInPending) await signInGate; auth.currentUser = user; return { user }; },
    async signOut() { calls.signOut++; auth.currentUser = null; }, onAuthStateChanged(_auth, listener) { queueMicrotask(() => listener(auth.currentUser)); return () => {}; }, connectAuthEmulator() {},
  };
  const appModule = new vm.SyntheticModule(['initializeApp'], function() { this.setExport('initializeApp', () => ({})); }, { context });
  const authModule = new vm.SyntheticModule(Object.keys(exports), function() { for (const [key, value] of Object.entries(exports)) this.setExport(key, value); }, { context });
  const signalModule = new vm.SourceTextModule(signalSource, { context });
  for (const module of [appModule, authModule, signalModule]) { await module.link(() => { throw Error('Unexpected import'); }); await module.evaluate(); }
  const module = new vm.SourceTextModule(source, { context, identifier: 'auth.js', importModuleDynamically: specifier => importsPending ? new Promise(() => {}) : Promise.resolve(specifier === 'fixture:request-signal' ? signalModule : specifier.endsWith('/firebase-app.js') ? appModule : authModule) });
  await module.link(() => { throw Error('Unexpected static import'); }); const evaluation = module.evaluate(); await flush();
  const advance = async milliseconds => { const end = clock + milliseconds; for (;;) { const next = [...tasks].filter(([, value]) => value.at <= end).sort((a, b) => a[1].at - b[1].at)[0]; if (!next) break; clock = next[1].at; tasks.delete(next[0]); next[1].fn(); await flush(); } clock = end; await flush(); };
  return { calls, auth, user, session, tasks, events, evaluation, advance, completeSignIn, completePersistence, completeRestoration, location, namespace: module.namespace };
}

test('a stalled Firebase module import becomes a recoverable initialization error instead of an infinite bootstrap', async () => {
  const h = await harness({ importsPending: true }); await h.advance(18000); await h.evaluation;
  await assert.rejects(h.namespace.currentUser(), error => error.authInitializationFailed === true);
  assert.equal(h.calls.signOut, 0); assert.equal(h.calls.profile, 0);
});
test('a device whose Firebase restoration never settles gets one bounded waiter and can retry without deleting its session', async () => {
  const h = await harness({ readinessPending: true }); await h.evaluation;
  const first = h.namespace.currentUser(), second = h.namespace.currentUser(); assert.equal(first, second);
  const rejection = assert.rejects(first, error => error.code === 'auth/network-request-failed' && !error.authInitializationFailed); await h.advance(12000); await rejection;
  assert.equal(h.calls.ready, 1); assert.equal(h.calls.signOut, 0);
  h.auth.currentUser = h.user; assert.equal(await h.namespace.currentUser(), h.user); assert.equal(h.calls.ready, 1);
});

test('retry reuses a slow restore and its late completion resumes the app without reload or sign-out', async () => {
  const h = await harness({ readinessPending: true }); await h.evaluation;
  const first = assert.rejects(h.namespace.currentUser(), error => !error.authInitializationFailed);
  await h.advance(12000); await first;
  const retry = h.namespace.currentUser();
  assert.equal(h.calls.ready, 1);
  h.auth.currentUser = h.user; h.completeRestoration(); await flush();
  assert.equal(await retry, h.user);
  assert.deepEqual(h.events, ['zanotto:auth-restored']);
  assert.equal(h.calls.signOut, 0); assert.equal(h.tasks.size, 0);
  assert.equal(h.location.href, '/demandas');
});

test('late restore completion also wakes recovery without a manual retry', async () => {
  const h = await harness({ readinessPending: true }); await h.evaluation;
  const timeout = assert.rejects(h.namespace.currentUser()); await h.advance(12000); await timeout;
  h.auth.currentUser = h.user; h.completeRestoration(); await flush();
  assert.deepEqual(h.events, ['zanotto:auth-restored']);
  assert.equal(await h.namespace.currentUser(), h.user);
  assert.equal(h.calls.ready, 1); assert.equal(h.calls.signOut, 0);
});
test('a token renewal timeout preserves the already restored employee and never becomes an authorization failure', async () => {
  const h = await harness({ persisted: true, tokenPending: true }); await h.evaluation;
  const rejection = assert.rejects(h.namespace.getToken(), error => error.code === 'auth/network-request-failed' && error.status !== 401);
  await h.advance(20000); await rejection; assert.equal(h.auth.currentUser, h.user); assert.equal(h.calls.signOut, 0);
});
test('concurrent forced renewal shares one SDK request while a rejected token still signs out', async () => {
  const h = await harness({ persisted: true }); await h.evaluation;
  assert.deepEqual(await Promise.all([h.namespace.getToken(true), h.namespace.getToken(true)]), ['fixture-token', 'fixture-token']); assert.equal(h.calls.tokens.length, 1);
  const invalid = await harness({ persisted: true, tokenError: 'auth/user-token-expired' }); await invalid.evaluation;
  await assert.rejects(invalid.namespace.getToken(), error => error.status === 401); assert.equal(invalid.calls.signOut, 1);
});
test('keep connected uses a LOCAL Firebase fallback only on storage rejection and retains the mandatory explicit choice', async () => {
  const h = await harness({ localUnsupported: true }); await h.evaluation;
  const result = await h.namespace.login('fixture@example.test', 'synthetic-not-a-real-password'); assert.equal(result.destination, '/demandas'); assert.equal(h.namespace.getLoginPending(), true);
  await h.namespace.confirmStayConnected(true);
  assert.deepEqual(h.calls.persistence, ['SESSION', 'LOCAL', 'INDEXEDDB']); assert.equal(h.namespace.getLoginPending(), false); assert.equal(h.calls.signOut, 0);
  assert.equal([...h.session.values()].some(value => value.includes('password') || value.includes('fixture-token')), false);
});
test('slow SDK mutations remain serialized and cannot sign in late after a custom timeout or skip the persistence question', async () => {
  const h = await harness({ signInPending: true, localPending: true }); await h.evaluation;
  const login = h.namespace.login('fixture@example.test', 'synthetic-not-a-real-password'); await flush();
  await h.advance(40000); assert.equal(h.calls.signIn, 1); assert.equal(h.namespace.getLoginPending(), true);
  await assert.rejects(h.namespace.login('other@example.test', 'another-synthetic-password'), /Conclua o acesso/);
  h.completeSignIn(); await login; assert.equal(h.session.get('zanotto:pending-login-choice'), h.user.uid);
  const choice = h.namespace.confirmStayConnected(true); await flush(); await h.advance(40000);
  assert.equal(h.namespace.getLoginPending(), true); await assert.rejects(h.namespace.confirmStayConnected(false), /Aguarde a confirmação/);
  h.completePersistence(); await choice; assert.equal(h.namespace.getLoginPending(), false); assert.equal(h.calls.signIn, 1);
});
test('blocked UI preference storage does not prevent explicit Firebase sign-out', async () => {
  const h = await harness({ persisted: true, localStorageBlocked: true }); await h.evaluation;
  await h.namespace.logout(); assert.equal(h.calls.signOut, 1); assert.equal(h.auth.currentUser, null); assert.equal(h.location.href, '/login');
});

test('login profile validation works without modern AbortSignal static methods and releases its deadline', async () => {
  const h = await harness({ legacySignals: true }); await h.evaluation;
  const result = await h.namespace.login('fixture@example.test', 'synthetic-not-a-real-password');
  assert.equal(result.destination, '/demandas'); assert.equal(h.calls.profile, 1); assert.equal(h.calls.signOut, 0);
  assert.equal(h.namespace.getLoginPending(), true); assert.equal(h.tasks.size, 0);
});

test('stalled login profile fetch and response body remain bounded without erasing the Firebase session', async () => {
  for (const stalled of [{ profilePending: true }, { bodyPending: true }]) {
    const h = await harness({ legacySignals: true, ...stalled }); await h.evaluation;
    const login = h.namespace.login('fixture@example.test', 'synthetic-not-a-real-password');
    const rejected = assert.rejects(login, /Não foi possível conectar/); await flush(); await h.advance(20000); await rejected;
    assert.equal(h.calls.signIn, 1); assert.equal(h.calls.profile, 1); assert.equal(h.calls.signOut, 0);
    assert.equal(h.auth.currentUser, h.user); assert.equal(h.namespace.getLoginPending(), true); assert.equal(h.tasks.size, 0);
  }
});
