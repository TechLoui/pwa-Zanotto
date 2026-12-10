/** Real browser auth module, injected Firebase SDK and API; no network or credentials. */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const authSource = await readFile(new URL('../../frontend/public/assets/js/auth.js', import.meta.url), 'utf8');
const choiceKey = 'zanotto:pending-login-choice';
const sdkUserKey = 'fixture-sdk-user';
const storage = (values = new Map()) => ({
  values,
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => { values.set(key, String(value)); },
  removeItem: key => { values.delete(key); },
});

async function fixture({local = storage(), session = storage(), rejectCredentials = false, status = 200, failPersistence = null} = {}) {
  const calls = [], events = [];
  let persistence = session.getItem(sdkUserKey) ? 'SESSION' : 'LOCAL';
  const makeUser = uid => ({uid, getIdToken: async force => { calls.push(['token', force]); return 'fixture-token'; }});
  const restored = session.getItem(sdkUserKey) || local.getItem(sdkUserKey);
  const auth = {currentUser: restored ? makeUser(restored) : null, authStateReady: async () => { calls.push(['ready']); }};
  const persist = () => {
    local.removeItem(sdkUserKey); session.removeItem(sdkUserKey);
    if (auth.currentUser) (persistence === 'LOCAL' ? local : session).setItem(sdkUserKey, auth.currentUser.uid);
  };
  const sdk = {
    browserLocalPersistence: 'LOCAL', browserSessionPersistence: 'SESSION',
    getAuth: () => auth,
    async setPersistence(_auth, value) {
      calls.push(['persistence', value]);
      if (failPersistence?.(value)) throw new Error('fixture persistence unavailable');
      persistence = value; persist();
    },
    async signInWithEmailAndPassword() {
      calls.push(['signin']);
      if (rejectCredentials) throw Object.assign(new Error('fixture invalid'), {code: 'auth/invalid-credential'});
      auth.currentUser = makeUser('fixture-user'); persist();
      return {user: auth.currentUser};
    },
    async signOut() { calls.push(['signout']); auth.currentUser = null; persist(); },
    connectAuthEmulator() {},
  };
  const key = '__loginFixture' + randomUUID().replaceAll('-', '');
  globalThis[key] = {
    appSdk: {initializeApp: config => config}, sdk,
    window: {APP_CONFIG: {firebase: {apiKey: 'fixture', projectId: 'demo-fixture'}, sdkVersion: 'fixture', apiUrl: '/fixture-api', requestSignalModuleUrl: new URL('../../frontend/public/assets/js/request-signal.js', import.meta.url).href}, dispatchEvent: event => { events.push(event); }},
    fetch: async () => {
      calls.push(['profile']);
      return {ok: status === 200, status, json: async () => status === 200 ? {usuario: {uid: 'fixture-user', role: 'camareira'}} : {error: 'Perfil temporariamente indisponível'}};
    },
    sessionStorage: session, localStorage: local, location: {},
    CustomEvent: class extends Event {constructor(type, options) {super(type); this.detail = options?.detail;}},
  };
  const moduleSource = `const {window, fetch, sessionStorage, localStorage, location, CustomEvent} = globalThis.${key};\n` + authSource
    .replace('import(`${base}/firebase-app.js`)', `Promise.resolve(globalThis.${key}.appSdk)`)
    .replace('import(`${base}/firebase-auth.js`)', `Promise.resolve(globalThis.${key}.sdk)`);
  let module;
  try { module = await import('data:text/javascript;base64,' + Buffer.from(moduleSource).toString('base64')); }
  finally { delete globalThis[key]; }
  return {module, auth, calls, events, local, session, get persistence() { return persistence; }};
}

test('normal restoration preserves SDK persistence and never starts the question', async () => {
  for (const type of ['LOCAL', 'SESSION']) {
    const local = storage(), session = storage();
    (type === 'LOCAL' ? local : session).setItem(sdkUserKey, 'fixture-user');
    const f = await fixture({local, session});
    assert.equal((await f.module.currentUser()).uid, 'fixture-user');
    assert.equal(await f.module.resumePendingLogin(), null);
    assert.equal(f.module.getLoginPending(), false);
    assert.equal(f.persistence, type);
    assert.deepEqual(f.calls.filter(call => ['persistence', 'profile'].includes(call[0])), []);
  }
});

test('explicit login validates once before the question; a choice never repeats credentials or API calls', async () => {
  const f = await fixture();
  const result = await f.module.login('fixture@example.test', 'fixture-password');
  assert.equal(result.destination, '/demandas');
  assert.equal(result.usuario.uid, 'fixture-user');
  assert.equal(f.module.getLoginPending(), true);
  assert.equal(f.session.getItem(choiceKey), 'fixture-user');
  assert.deepEqual(f.calls.map(call => call[0]), ['ready', 'persistence', 'signin', 'token', 'profile']);
  assert.equal(f.persistence, 'SESSION');
  await assert.rejects(f.module.login('fixture@example.test', 'fixture-password'), /Conclua/);
  await f.module.confirmStayConnected(true);
  assert.equal(f.module.getLoginPending(), false);
  assert.equal(f.persistence, 'LOCAL');
  assert.equal(f.session.getItem(choiceKey), null);
  assert.equal(f.calls.filter(call => call[0] === 'profile').length, 1);
  assert.equal(f.calls.filter(call => call[0] === 'signin').length, 1);
  assert.ok(!JSON.stringify([...f.local.values, ...f.session.values]).includes('fixture-password'));
  assert.ok(!JSON.stringify([...f.local.values, ...f.session.values]).includes('fixture-token'));
  await assert.rejects(f.module.confirmStayConnected(false), /Entre novamente/);
});

test('incorrect credentials never validate a profile or leave a pending question', async () => {
  const f = await fixture({rejectCredentials: true});
  await assert.rejects(f.module.login('fixture@example.test', 'wrong'), /E-mail ou senha inválidos/);
  assert.equal(f.module.getLoginPending(), false);
  assert.equal(f.session.getItem(choiceKey), null);
  assert.equal(f.calls.filter(call => call[0] === 'profile').length, 0);
  await assert.rejects(f.module.confirmStayConnected(true), /Entre novamente/);
});

test('yes survives reload, a new tab, and a fresh browser session through SDK local persistence', async () => {
  const first = await fixture();
  await first.module.login('fixture@example.test', 'fixture-password');
  await first.module.confirmStayConnected(true);
  for (const session of [first.session, storage(), storage()]) {
    const restored = await fixture({local: first.local, session});
    assert.equal((await restored.module.currentUser()).uid, 'fixture-user');
    assert.equal(await restored.module.resumePendingLogin(), null);
    assert.equal(restored.module.getLoginPending(), false);
    assert.equal(restored.calls.filter(call => call[0] === 'persistence').length, 0);
  }
});

test('no survives reload in the current session and does not create a local identity for another tab/browser', async () => {
  const first = await fixture();
  await first.module.login('fixture@example.test', 'fixture-password');
  await first.module.confirmStayConnected(false);
  const reload = await fixture({local: first.local, session: first.session});
  assert.equal((await reload.module.currentUser()).uid, 'fixture-user');
  assert.equal(reload.persistence, 'SESSION');
  assert.equal(await reload.module.resumePendingLogin(), null);
  for (const session of [storage(), storage()]) {
    const fresh = await fixture({local: first.local, session});
    assert.equal(await fresh.module.currentUser(), null);
  }
});

test('every successful manual credential login asks again, including the same user after lost session', async () => {
  const f = await fixture();
  await f.module.login('fixture@example.test', 'fixture-password');
  await f.module.confirmStayConnected(true);
  await f.module.login('fixture@example.test', 'fixture-password');
  assert.equal(f.module.getLoginPending(), true);
  assert.equal(f.persistence, 'SESSION');
  await f.module.confirmStayConnected(false);
  const fresh = await fixture({local: f.local, session: storage()});
  assert.equal(await fresh.module.currentUser(), null);
  await fresh.module.login('fixture@example.test', 'fixture-password');
  assert.equal(fresh.module.getLoginPending(), true);
  assert.equal(fresh.session.getItem(choiceKey), 'fixture-user');
});

test('persistence failure retains validated choice for retry without false success or another profile call', async () => {
  let fail = true;
  const f = await fixture({failPersistence: mode => mode === 'LOCAL' && fail});
  await f.module.login('fixture@example.test', 'fixture-password');
  await assert.rejects(f.module.confirmStayConnected(true), /Não foi possível aplicar/);
  assert.equal(f.module.getLoginPending(), true);
  assert.equal(f.session.getItem(choiceKey), 'fixture-user');
  assert.equal(f.persistence, 'SESSION');
  fail = false;
  await f.module.confirmStayConnected(true);
  assert.equal(f.module.getLoginPending(), false);
  assert.equal(f.calls.filter(call => call[0] === 'profile').length, 1);
});

test('reload before choosing restores only the unfinished explicit flow and validates it again', async () => {
  const first = await fixture();
  await first.module.login('fixture@example.test', 'fixture-password');
  const reload = await fixture({local: first.local, session: first.session});
  assert.equal(reload.module.getLoginPending(), true);
  const [one, two] = await Promise.all([reload.module.resumePendingLogin(), reload.module.resumePendingLogin()]);
  assert.equal(one.usuario.uid, 'fixture-user');
  assert.equal(two, one);
  assert.equal(reload.calls.filter(call => call[0] === 'profile').length, 1);
  assert.equal(reload.calls.filter(call => call[0] === 'signin').length, 0);
  assert.equal(reload.calls.filter(call => call[0] === 'persistence').length, 0);
  await reload.module.confirmStayConnected(false);
  assert.equal(reload.module.getLoginPending(), false);
});

test('temporary profile failure keeps the explicit flow pending instead of allowing an automatic bypass', async () => {
  const first = await fixture({status: 503});
  await assert.rejects(first.module.login('fixture@example.test', 'fixture-password'), /temporariamente/);
  assert.equal(first.module.getLoginPending(), true);
  assert.ok(first.auth.currentUser);
  await assert.rejects(first.module.confirmStayConnected(true), /Entre novamente/);
  const reload = await fixture({local: first.local, session: first.session});
  assert.equal((await reload.module.resumePendingLogin()).usuario.uid, 'fixture-user');
  assert.equal(reload.module.getLoginPending(), true);
});

test('a stale pending marker cannot ask for another user or remain as an automatic-login guard', async () => {
  const local = storage(), session = storage();
  local.setItem(sdkUserKey, 'different-user');
  session.setItem(choiceKey, 'fixture-user');
  const f = await fixture({local, session});
  assert.equal(f.module.getLoginPending(), true);
  assert.equal(await f.module.resumePendingLogin(), null);
  assert.equal(f.module.getLoginPending(), false);
  assert.equal(session.getItem(choiceKey), null);
  assert.equal(f.calls.filter(call => call[0] === 'profile').length, 0);
  assert.ok(f.events.some(event => event.type === 'zanotto:login-restored'));
});

test('failure to prepare session persistence never submits credentials or shows a successful login', async () => {
  const f = await fixture({failPersistence: mode => mode === 'SESSION'});
  await assert.rejects(f.module.login('fixture@example.test', 'fixture-password'), /Falha no login|persistence unavailable/);
  assert.equal(f.module.getLoginPending(), false);
  assert.equal(f.calls.filter(call => call[0] === 'signin').length, 0);
  assert.equal(f.calls.filter(call => call[0] === 'profile').length, 0);
});
