// Firebase Auth no navegador: login, logout e ID token para chamar a API.
const { firebase: fbConfig, sdkVersion, authEmulatorUrl } = window.APP_CONFIG;
const base = `https://www.gstatic.com/firebasejs/${sdkVersion}`;

let sdk, initializationError;
export let auth = null;
try {
  if (!fbConfig.apiKey || !fbConfig.projectId) throw new Error('O acesso ainda não foi configurado. Fale com o administrador.');
  const { initializeApp } = await import(`${base}/firebase-app.js`);
  sdk = await import(`${base}/firebase-auth.js`);
  auth = sdk.getAuth(initializeApp(fbConfig));
  if (authEmulatorUrl) sdk.connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
  await sdk.setPersistence(auth, sdk.browserLocalPersistence);
} catch (e) {
  initializationError = e.message?.includes('configurado') ? e : new Error('Não foi possível conectar ao acesso. Confira sua conexão e atualize a página.');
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
  try {
    const cred = await sdk.signInWithEmailAndPassword(auth, email, senha);
    const token = await cred.user.getIdToken(true);
    let response;
    try {
      response = await fetch(window.APP_CONFIG.apiUrl + '/auth/me', {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(20000),
      });
    } catch { throw new Error('Não foi possível conectar ao sistema. Tente novamente em instantes.'); }
    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.usuario) {
      await sdk.signOut(auth);
      throw new Error(data?.error || 'Não foi possível validar seu perfil. Fale com o administrador.');
    }
    return { user: cred.user, destination: data.usuario.role === 'super_admin' ? '/empresas' : '/' };
  } catch (e) {
    throw new Error(MENSAGENS[e.code] || (e.code ? 'Falha no login' : e.message));
  }
}

export async function logout() {
  localStorage.removeItem('empresaAtiva');
  if (auth) await sdk.signOut(auth);
  location.href = '/login';
}

/** Resolve com o usuário atual (ou null) assim que o Firebase terminar de carregar. */
export function currentUser() {
  if (!auth || initializationError) return Promise.resolve(null);
  return new Promise((resolve) => {
    const unsub = sdk.onAuthStateChanged(auth, (u) => { unsub(); resolve(u); });
  });
}

export async function getToken(forceRefresh = false) {
  const u = auth?.currentUser || (await currentUser());
  return u ? u.getIdToken(forceRefresh) : null;
}
