// Only the opted-in e-mail is stored by the app. Passwords belong to the
// browser/OS password manager; unsupported browsers keep native autocomplete.
export const rememberedLoginEmailKey = 'zanotto:remembered-login-email';
const cleanEmail = value => typeof value === 'string' && value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? value.trim() : '';
const waitBriefly = async (operation, milliseconds = 1200) => {
  let timer;
  try { return await Promise.race([Promise.resolve(operation), new Promise(resolve => { timer = setTimeout(() => resolve(null), milliseconds); })]); }
  catch { return null; }
  finally { clearTimeout(timer); }
};

export function createLoginAutofill({ form, storage, credentials, PasswordCredential, secure = false, origin = '' }) {
  const emailField = form?.elements?.namedItem('email'), passwordField = form?.elements?.namedItem('senha');
  if (!emailField || !passwordField) throw new TypeError('Formulário de acesso inválido.');
  let capturedEmail = '', capturedCredential = null, generation = 0;
  function clearMemory() { capturedEmail = ''; capturedCredential = null; generation++; }
  function capture(email, password) {
    clearMemory(); capturedEmail = cleanEmail(email);
    if (!secure || !capturedEmail || typeof password !== 'string' || !password || typeof PasswordCredential !== 'function' || typeof credentials?.store !== 'function') return;
    try { capturedCredential = new PasswordCredential({ id: capturedEmail, password, ...(origin ? { origin } : {}) }); }
    catch { /* Native autocomplete remains available without this optional API. */ }
  }
  async function confirm(keep) {
    const email = capturedEmail, credential = capturedCredential; clearMemory();
    try { if (keep && email) storage?.setItem(rememberedLoginEmailKey, email); else storage?.removeItem(rememberedLoginEmailKey); }
    catch { /* A password manager may still work when app storage is restricted. */ }
    if (keep && credential && secure) await waitBriefly(Promise.resolve().then(() => credentials.store(credential)));
  }
  async function restore() {
    let email = '';
    try { email = cleanEmail(storage?.getItem(rememberedLoginEmailKey)); } catch { /* Private/restricted storage. */ }
    if (!email) return false;
    if (!emailField.value) emailField.value = email;
    if (emailField.value.toLocaleLowerCase() !== email.toLocaleLowerCase() || passwordField.value || !secure || typeof credentials?.get !== 'function' || typeof PasswordCredential !== 'function') return true;
    // Silent retrieval never opens a chooser or submits the form. Another account
    // from the password manager must not replace what this person has typed.
    const version = generation;
    const credential = await waitBriefly(Promise.resolve().then(() => credentials.get({ password: true, mediation: 'silent' })));
    if (version === generation && credential?.type === 'password' && cleanEmail(credential.id).toLocaleLowerCase() === email.toLocaleLowerCase()
      && typeof credential.password === 'string' && credential.password && !passwordField.value && emailField.value.toLocaleLowerCase() === email.toLocaleLowerCase()) {
      passwordField.value = credential.password;
    }
    return true;
  }
  return { capture, confirm, restore, clearMemory };
}
