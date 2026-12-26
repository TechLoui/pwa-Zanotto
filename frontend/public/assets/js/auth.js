// Firebase Auth no navegador: login, logout e ID token para chamar a API.
const { firebase: fbConfig, sdkVersion, authEmulatorUrl } = window.APP_CONFIG;
const base = `https://www.gstatic.com/firebasejs/${sdkVersion}`;

let sdk, initializationError, requestSignals;
let refreshPending = null, restorationPending = null;
let restorationSource = null, restorationDelayed = false;
const schedule = globalThis.setTimeout.bind(globalThis), cancelScheduled = globalThis.clearTimeout.bind(globalThis);
function authDeadline(operation, milliseconds, message, initialization = false) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = schedule(() => {
    const error = new Error(message); error.code = 'auth/network-request-failed';
    if (initialization) error.authInitializationFailed = true;
    reject(error);
  }, milliseconds); });
  return Promise.race([Promise.resolve(operation), timeout]).finally(() => cancelScheduled(timer));
}
const pendingChoiceKey = 'zanotto:pending-login-choice';
let pendingChoiceUid;
try { pendingChoiceUid = sessionStorage.getItem(pendingChoiceKey); } catch { pendingChoiceUid = null; }
let loginPending = Boolean(pendingChoiceUid), loginInFlight = false, loginValidated = false;
let loginUser = null, loginResult = null, persistencePending = null, resumePending = null;
const rejectedCodes = new Set(['auth/user-disabled', 'auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-not-found', 'auth/invalid-refresh-token']);
export let auth = null;
try {
  if (!fbConfig.apiKey || !fbConfig.projectId) throw new Error('O acesso ainda não foi configurado. Fale com o administrador.');
  const [{ initializeApp }, authSdk, signals] = await authDeadline(Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
    import(window.APP_CONFIG.requestSignalModuleUrl || new URL('./request-signal.js', import.meta.url).href),
  ]), 18000, 'O acesso demorou para carregar. Confira sua conexão e tente novamente.', true);
  sdk = authSdk;
  requestSignals = signals;
  auth = sdk.getAuth(initializeApp(fbConfig));
  if (authEmulatorUrl) sdk.connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  // Firebase restores the user's existing persistence choice. Changing it here
  // would turn a session-only login into a saved login on the next page.
} catch (e) {
  initializationError = e.message?.includes('configurado') ? e : new Error('Não foi possível conectar ao acesso. Confira sua conexão e atualize a página.');
  initializationError.authInitializationFailed = true;
}

const MENSAGENS = {
  'auth/invalid-credential': 'E-mail ou senha inválidos',
  'auth/invalid-email': 'E-mail inválido',
  'auth/user-disabled': 'Usuário desativado',
  'auth/too-many-requests': 'Muitas tentativas. Tente novamente em instantes',
  'auth/network-request-failed': 'Sem conexão com a internet',
};

export async function login(email, senha) {
  if (initializationError) throw initializationError;
  if (loginInFlight || loginValidated) throw new Error('Conclua o acesso em andamento antes de tentar novamente.');
  loginInFlight = true;
  setLoginPending(true);
  try {
    await currentUser();
    // An explicit login stays in this session until its owner chooses otherwise.
    // SDK mutations are deliberately not raced against a timer: the SDK cannot
    // cancel them, and a late sign-in must never bypass the persistence question.
    await sdk.setPersistence(auth, sdk.browserSessionPersistence);
    const cred = await sdk.signInWithEmailAndPassword(auth, email, senha);
    loginUser = cred.user;
    try {
      // This is only a Firebase-confirmed UID, never a password or token. It lets
      // a reload finish the question after validating the profile again.
      sessionStorage.setItem(pendingChoiceKey, cred.user.uid);
      pendingChoiceUid = cred.user.uid;
    } catch {
      await sdk.signOut(auth);
      throw new Error('Não foi possível preparar sua sessão. Confira as permissões do navegador e tente novamente.');
    }
    loginResult = await validateLoginUser(cred.user);
    loginValidated = true;
    return loginResult;
  } catch (e) {
    // A profile/network retry must remain an explicit login flow: an automatic
    // resume must not skip the persistence question while Firebase has a user.
    if (!auth?.currentUser) { clearPendingChoice(); setLoginPending(false); }
    throw new Error(MENSAGENS[e.code] || (e.code ? 'Falha no login' : e.message));
  } finally {
    loginInFlight = false;
  }
}

async function validateLoginUser(user) {
  const token = await tokenForUser(user, true);
  let response, data;
  const transport = requestSignals.createRequestSignal(20000);
  try {
    // Some mobile transports do not settle when aborted, including while
    // reading the body. Bound this read without racing Firebase sign-in or
    // persistence mutations, which cannot safely be retried in the background.
    ({ response, data } = await authDeadline((async () => {
      const response = await fetch(window.APP_CONFIG.apiUrl + '/auth/me', {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: transport.signal,
      });
      return { response, data: await response.json().catch(() => null) };
    })(), 20000, 'Não foi possível conectar ao sistema. Tente novamente em instantes.'));
  } catch { throw new Error('Não foi possível conectar ao sistema. Tente novamente em instantes.'); }
  finally { transport.release(); }
  if (!response.ok || !data?.usuario) {
    // A temporary API/network failure must not erase the Firebase session.
    if ([401, 403, 404].includes(response.status)) { await sdk.signOut(auth); clearPendingChoice(); setLoginPending(false); }
    throw new Error(data?.error || 'Não foi possível validar seu perfil. Fale com o administrador.');
  }
  return { user, usuario: data.usuario, destination: data.usuario.role === 'super_admin' ? '/empresas' : data.usuario.role === 'camareira' ? '/demandas' : '/' };
}

function clearPendingChoice(strict = false) {
  try { sessionStorage.removeItem(pendingChoiceKey); }
  catch (error) { if (strict && pendingChoiceUid) throw error; }
  pendingChoiceUid = null;
}

function setLoginPending(pending) {
  if (loginPending === pending) return;
  loginPending = pending;
  window.dispatchEvent(new CustomEvent('zanotto:login-pending', { detail: { pending } }));
}

/** True until an explicit login has applied the user's persistence choice. */
export function getLoginPending() { return loginPending; }

/** Resume an unfinished explicit login; ordinary restored sessions return null. */
export async function resumePendingLogin() {
  if (loginValidated) return loginResult;
  if (!pendingChoiceUid) return null;
  if (resumePending) return resumePending;
  resumePending = (async () => {
    const user = await currentUser();
    if (!user || user.uid !== pendingChoiceUid) {
      clearPendingChoice();
      setLoginPending(false);
      window.dispatchEvent(new Event('zanotto:login-restored'));
      return null;
    }
    loginUser = user;
    loginResult = await validateLoginUser(user);
    loginValidated = true;
    return loginResult;
  })().finally(() => { resumePending = null; });
  return resumePending;
}

export async function confirmStayConnected(keep) {
  if (typeof keep !== 'boolean') throw new Error('Escolha como deseja manter seu acesso.');
  if (!loginValidated || !loginUser || auth?.currentUser?.uid !== loginUser.uid) {
    throw new Error('Entre novamente para confirmar seu acesso.');
  }
  if (persistencePending) throw new Error('Aguarde a confirmação da sua escolha.');
  const pending = Promise.resolve().then(async () => {
    try {
      await sdk.setPersistence(auth, keep ? sdk.browserLocalPersistence : sdk.browserSessionPersistence);
    } catch (error) {
      // A rejected localStorage implementation may use Firebase's other LOCAL
      // implementation. Never race a migration or silently use SESSION.
      const unsupported = ['auth/web-storage-unsupported', 'auth/unsupported-persistence-type'].includes(error.code)
        || ['SecurityError', 'QuotaExceededError'].includes(error.name);
      if (!keep || !unsupported || !sdk.indexedDBLocalPersistence) throw error;
      await sdk.setPersistence(auth, sdk.indexedDBLocalPersistence);
    }
  });
  persistencePending = pending;
  try {
    await pending;
    clearPendingChoice(true);
    loginValidated = false;
    loginUser = null;
    loginResult = null;
    setLoginPending(false);
  } catch {
    throw new Error('Não foi possível aplicar sua escolha. Tente novamente.');
  } finally {
    if (persistencePending === pending) persistencePending = null;
  }
}

export async function logout() {
  // Detach this device before signing out. Push cleanup must never trap a logout.
  if (typeof window.__zanottoPushLogout === 'function') {
    let deadline;
    try { await Promise.race([window.__zanottoPushLogout(), new Promise(resolve => { deadline = setTimeout(resolve, 2500); })]); }
    catch {} finally { clearTimeout(deadline); }
  }
  try { localStorage.removeItem('empresaAtiva'); } catch { /* An unavailable UI preference must not prevent explicit sign-out. */ }
  if (auth) await sdk.signOut(auth);
  clearPendingChoice();
  loginValidated = false;
  loginUser = null;
  loginResult = null;
  setLoginPending(false);
  location.href = '/login';
}

/** Resolve com o usuário atual (ou null) assim que o Firebase terminar de carregar. */
export function currentUser() {
  if (initializationError) return Promise.reject(initializationError);
  if (!auth) return Promise.resolve(null);
  if (auth.currentUser) return Promise.resolve(auth.currentUser);
  if (restorationPending) return restorationPending;
  if (!restorationSource) {
    let unsubscribe;
    const ready = typeof auth.authStateReady === 'function' ? auth.authStateReady()
      : new Promise(resolve => { unsubscribe = sdk.onAuthStateChanged(auth, () => resolve()); });
    const source = Promise.resolve(ready).then(() => auth.currentUser);
    restorationSource = source;
    // A slow mobile restore is still owned by Firebase after the UI deadline.
    // Keep that same operation alive and resume the app when it finally settles.
    source.then(() => {
      if (restorationDelayed) {
        restorationDelayed = false;
        try { window.dispatchEvent(new Event('zanotto:auth-restored')); } catch {}
      }
    }, () => { if (restorationSource === source) restorationSource = null; })
      .finally(() => unsubscribe?.());
  }
  const pending = authDeadline(restorationSource, 12000, 'Seu acesso salvo está demorando para responder. Aguarde ou toque em Tentar novamente.')
    .catch(error => { restorationDelayed = true; throw error; })
    .finally(() => { if (restorationPending === pending) restorationPending = null; });
  restorationPending = pending;
  return pending;
}

export async function getToken(forceRefresh = false) {
  const u = auth?.currentUser || (await currentUser());
  if (!u) return null;
  return tokenForUser(u, forceRefresh);
}

async function tokenForUser(u, forceRefresh = false) {
  try {
    if (!forceRefresh) return await authDeadline(u.getIdToken(), 20000, 'Não foi possível renovar seu acesso. Confira sua conexão e tente novamente.');
    if (!refreshPending || refreshPending.uid !== u.uid) {
      const pending = { uid: u.uid };
      pending.promise = authDeadline(u.getIdToken(true), 20000, 'Não foi possível renovar seu acesso. Confira sua conexão e tente novamente.')
        .finally(() => { if (refreshPending === pending) refreshPending = null; });
      refreshPending = pending;
    }
    return await refreshPending.promise;
  } catch (error) {
    if (rejectedCodes.has(error.code)) { error.status = 401; await sdk.signOut(auth); }
    throw error;
  }
}
