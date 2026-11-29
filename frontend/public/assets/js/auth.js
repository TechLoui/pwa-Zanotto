// Firebase Auth no navegador: login, logout e ID token para chamar a API.
const { firebase: fbConfig, sdkVersion, authEmulatorUrl } = window.APP_CONFIG;
const base = `https://www.gstatic.com/firebasejs/${sdkVersion}`;

let sdk, initializationError;
let refreshPending = null;
const pendingChoiceKey = 'zanotto:pending-login-choice';
let pendingChoiceUid;
try { pendingChoiceUid = sessionStorage.getItem(pendingChoiceKey); } catch { pendingChoiceUid = null; }
let loginPending = Boolean(pendingChoiceUid), loginInFlight = false, loginValidated = false;
let loginUser = null, loginResult = null, persistencePending = null, resumePending = null;
const rejectedCodes = new Set(['auth/user-disabled', 'auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-not-found', 'auth/invalid-refresh-token']);
export let auth = null;
try {
  if (!fbConfig.apiKey || !fbConfig.projectId) throw new Error('O acesso ainda não foi configurado. Fale com o administrador.');
  const [{ initializeApp }, authSdk] = await Promise.all([
    import(`${base}/firebase-app.js`),
    import(`${base}/firebase-auth.js`),
  ]);
  sdk = authSdk;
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
  const token = await user.getIdToken(true);
  let response;
  try {
    response = await fetch(window.APP_CONFIG.apiUrl + '/auth/me', {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(20000),
    });
  } catch { throw new Error('Não foi possível conectar ao sistema. Tente novamente em instantes.'); }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.usuario) {
    // A temporary API/network failure must not erase the Firebase session.
    if ([401, 403, 404].includes(response.status)) { await sdk.signOut(auth); clearPendingChoice(); setLoginPending(false); }
    throw new Error(data?.error || 'Não foi possível validar seu perfil. Fale com o administrador.');
  }
  return { user, usuario: data.usuario, destination: data.usuario.role === 'super_admin' ? '/empresas' : '/' };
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
  const pending = Promise.resolve().then(() => sdk.setPersistence(auth, keep ? sdk.browserLocalPersistence : sdk.browserSessionPersistence));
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
  localStorage.removeItem('empresaAtiva');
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
  if (typeof auth.authStateReady === 'function') return auth.authStateReady().then(() => auth.currentUser);
  return new Promise((resolve) => {
    const unsub = sdk.onAuthStateChanged(auth, (u) => { unsub(); resolve(u); });
  });
}

export async function getToken(forceRefresh = false) {
  const u = auth?.currentUser || (await currentUser());
  if (!u) return null;
  try {
    if (!forceRefresh) return await u.getIdToken();
    if (!refreshPending || refreshPending.uid !== u.uid) {
      const pending = { uid: u.uid };
      pending.promise = u.getIdToken(true).finally(() => { if (refreshPending === pending) refreshPending = null; });
      refreshPending = pending;
    }
    return await refreshPending.promise;
  } catch (error) {
    if (rejectedCodes.has(error.code)) { error.status = 401; await sdk.signOut(auth); }
    throw error;
  }
}
