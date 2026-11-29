// Firebase Auth no navegador: login, logout e ID token para chamar a API.
const { firebase: fbConfig, sdkVersion, authEmulatorUrl } = window.APP_CONFIG;
const base = `https://www.gstatic.com/firebasejs/${sdkVersion}`;

const { initializeApp } = await import(`${base}/firebase-app.js`);
const {
  getAuth, signInWithEmailAndPassword, signOut, onAuthStateChanged,
  setPersistence, browserLocalPersistence, connectAuthEmulator,
} = await import(`${base}/firebase-auth.js`);

const app = initializeApp(fbConfig);
export const auth = getAuth(app);
// Desenvolvimento local: login no emulador do Firebase em vez do projeto real
if (authEmulatorUrl) connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
await setPersistence(auth, browserLocalPersistence);

const MENSAGENS = {
  'auth/invalid-credential': 'E-mail ou senha inválidos',
  'auth/invalid-email': 'E-mail inválido',
  'auth/user-disabled': 'Usuário desativado',
  'auth/too-many-requests': 'Muitas tentativas. Tente novamente em instantes',
  'auth/network-request-failed': 'Sem conexão com a internet',
};

export async function login(email, senha) {
  try {
    const cred = await signInWithEmailAndPassword(auth, email, senha);
    return cred.user;
  } catch (e) {
    throw new Error(MENSAGENS[e.code] || 'Falha no login');
  }
}

export async function logout() {
  localStorage.removeItem('empresaAtiva');
  await signOut(auth);
  location.href = '/login';
}

/** Resolve com o usuário atual (ou null) assim que o Firebase terminar de carregar. */
export function currentUser() {
  return new Promise((resolve) => {
    const unsub = onAuthStateChanged(auth, (u) => { unsub(); resolve(u); });
  });
}

export async function getToken(forceRefresh = false) {
  const u = auth.currentUser || (await currentUser());
  return u ? u.getIdToken(forceRefresh) : null;
}
