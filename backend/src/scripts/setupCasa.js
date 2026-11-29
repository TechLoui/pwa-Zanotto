/**
 * Implantação real da Casa Zanotto. Preview por padrão; --apply persiste no
 * Firebase. Não chama o Artax, não importa quartos e não inicia jobs.
 *
 * node --env-file=.env src/scripts/setupCasa.js [--apply]
 */
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { validarMarca, MAX_LOGO_BYTES } from '../utils/branding.js';

export const CASA_PROJECT = 'cutroom-9104a';
export const CASA_TENANT = 'casa-zanotto';
const CASA_NAMES = ['Casa Zanotto', 'Pousada Casa Zanotto'];
const logoUrl = new URL('../../../frontend/public/assets/img/logo.webp', import.meta.url);

export class SetupCasaError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}
const fail = (code, message) => { throw new SetupCasaError(code, message); };
const isCasaName = name => typeof name === 'string' && CASA_NAMES.some(value => value.toLowerCase() === name.trim().toLowerCase());
const sameBranding = (a, b) => a?.primaryColor === b.primaryColor && a?.logoDataUrl === b.logoDataUrl;

/** Valide ANTES de importar/inicializar o Firebase Admin. Não devolve segredos em logs. */
export function validateSetupEnvironment(values) {
  if (Object.keys(values).some(name => /(?:^|_)EMULATOR_HOST$/.test(name))) {
    fail('EMULATOR_FORBIDDEN', 'Remova as variáveis de emulador antes de preparar o ambiente real.');
  }
  let account;
  try { account = JSON.parse(values.FIREBASE_SERVICE_ACCOUNT || ''); }
  catch { fail('FIREBASE_ACCOUNT_REQUIRED', 'Informe a service account existente do Firebase.'); }
  if (account?.project_id !== CASA_PROJECT) fail('PROJECT_FORBIDDEN', `O projeto deve ser ${CASA_PROJECT}.`);
  for (const name of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'FIREBASE_PROJECT_ID']) {
    if (values[name] && values[name] !== CASA_PROJECT) fail('PROJECT_FORBIDDEN', `${name} deve apontar para ${CASA_PROJECT}.`);
  }
  const email = String(values.CASA_ADMIN_EMAIL || '').trim().toLowerCase();
  const password = values.CASA_ADMIN_PASSWORD;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail('ADMIN_EMAIL_REQUIRED', 'Informe CASA_ADMIN_EMAIL explicitamente.');
  if (typeof password !== 'string' || password.length < 6 || password.length > 4096) {
    fail('ADMIN_PASSWORD_REQUIRED', 'Informe CASA_ADMIN_PASSWORD explicitamente, com pelo menos seis caracteres.');
  }
  const tenantId = values.CASA_TENANT_ID?.trim() || null;
  if (tenantId && !/^[a-zA-Z0-9_-]{1,100}$/.test(tenantId)) fail('TENANT_ID_INVALID', 'CASA_TENANT_ID inválido.');
  const clientId = values.ARTAX_CLIENT_ID?.trim() || '';
  const clientSecret = values.ARTAX_CLIENT_SECRET?.trim() || '';
  if (Boolean(clientId) !== Boolean(clientSecret)) fail('ARTAX_PAIR_REQUIRED', 'Informe juntos ARTAX_CLIENT_ID e ARTAX_CLIENT_SECRET atuais.');
  if (clientId && !values.ENCRYPTION_KEY) fail('ENCRYPTION_KEY_REQUIRED', 'Informe a ENCRYPTION_KEY existente para preservar a criptografia das integrações.');
  if ([clientId, clientSecret].some(value => value.length > 4096 || /[\r\n]/.test(value))) fail('ARTAX_PAIR_INVALID', 'Credenciais Artax inválidas.');
  const adminName = values.CASA_ADMIN_NAME?.trim() || 'Administrador Casa Zanotto';
  if (adminName.length > 120) fail('ADMIN_NAME_INVALID', 'CASA_ADMIN_NAME deve ter até 120 caracteres.');
  return { projectId: CASA_PROJECT, email, password, adminName, tenantId,
    credentials: clientId ? { clientId, clientSecret } : null };
}

/** Uma conta já existente só pode ser preservada/reparada com vínculo inequívoco de super admin. */
export function validateExistingAdmin(user, profile, email) {
  if (!user) return;
  if (String(user.email).toLowerCase() !== email || user.disabled || profile?.ativo === false) {
    fail('ADMIN_OWNERSHIP_CONFLICT', 'A conta administrativa existente está desativada ou não corresponde ao e-mail informado.');
  }
  const claims = user.customClaims || {};
  const ownsClaims = claims.role === 'super_admin' && claims.empresaId == null;
  const ownsProfile = profile?.role === 'super_admin' && profile.empresaId == null
    && String(profile.email || '').toLowerCase() === email;
  if ((claims.role !== undefined && !ownsClaims) || (claims.empresaId != null)
    || (profile && !ownsProfile) || (!ownsClaims && !ownsProfile)) {
    fail('ADMIN_OWNERSHIP_CONFLICT', 'A conta existente não pertence a um super admin desta plataforma; nenhuma permissão será assumida.');
  }
}

export function buildSetupPlan({ config, tenant, user, profile, integration, branding, credentialsMatch = false }) {
  if (tenant && (!isCasaName(tenant.data.nome) || tenant.data.ativo === false)) {
    fail('TENANT_OWNERSHIP_CONFLICT', 'A propriedade encontrada está desativada ou não corresponde à Casa Zanotto.');
  }
  validateExistingAdmin(user, profile, config.email);
  const sameBrand = tenant && sameBranding(tenant.data.branding, branding);
  const mode = integration?.authMode || (integration?.apiKeyEnc ? 'api_key' : null);
  const configured = mode === 'legacy' ? Boolean(integration.clientIdEnc && integration.clientSecretEnc) : Boolean(integration?.apiKeyEnc);
  return {
    projectId: config.projectId, tenantId: tenant?.id || config.tenantId || CASA_TENANT,
    propriedade: { nome: tenant?.data.nome || CASA_NAMES[0], acao: !tenant ? 'criar' : sameBrand ? 'preservar' : 'atualizar_marca' },
    admin: { email: config.email, uid: user?.uid || null, role: 'super_admin',
      acao: !user ? 'criar' : !profile || user.customClaims?.role !== 'super_admin' || user.customClaims?.empresaId !== null ? 'completar_perfil_claims' : 'preservar',
      senhaExistentePreservada: Boolean(user) },
    artax: { authMode: config.credentials ? 'legacy' : mode,
      acao: config.credentials ? credentialsMatch && integration?.ativo === true ? 'preservar' : 'salvar_credenciais_atuais' : configured ? 'preservar' : 'pendente',
      credenciaisFornecidas: Boolean(config.credentials), requisicoes: 0, importarQuartos: false, iniciarJobs: false },
  };
}

async function firebaseServices() {
  const { auth, db, FieldValue } = await import('../config/firebase.js');
  const { decrypt } = await import('../utils/crypto.js');
  const { salvarConfig } = await import('../services/integracao.service.js');
  const companies = db.collection('empresas');
  const profiles = db.collection('usuarios');
  return {
    async findTenant(explicitId) {
      const requested = await companies.doc(explicitId || CASA_TENANT).get();
      const matches = await companies.where('nome', 'in', CASA_NAMES).limit(3).get();
      const candidates = new Map(matches.docs.map(doc => [doc.id, { id: doc.id, data: doc.data() }]));
      if (requested.exists) candidates.set(requested.id, { id: requested.id, data: requested.data() });
      if (candidates.size > 1 || (explicitId && candidates.size === 1 && !candidates.has(explicitId))) {
        fail('TENANT_AMBIGUOUS', 'Há propriedades conflitantes. Confira CASA_TENANT_ID antes de aplicar.');
      }
      return candidates.values().next().value || null;
    },
    async getUser(email) {
      try { return await auth.getUserByEmail(email); }
      catch (error) { if (error.code === 'auth/user-not-found') return null; throw error; }
    },
    async getProfile(uid) { const doc = await profiles.doc(uid).get(); return doc.exists ? doc.data() : null; },
    async getIntegration(id) { const doc = await companies.doc(id).collection('integracoes').doc('artax').get(); return doc.exists ? doc.data() : null; },
    sameCredentials(integration, credentials) {
      if (integration?.authMode !== 'legacy' || !integration.clientIdEnc || !integration.clientSecretEnc) return false;
      try { return decrypt(integration.clientIdEnc) === credentials.clientId && decrypt(integration.clientSecretEnc) === credentials.clientSecret; }
      catch { fail('ENCRYPTION_KEY_MISMATCH', 'A ENCRYPTION_KEY não permite ler a integração atual; nada será substituído.'); }
    },
    async saveTenant(id, branding) {
      await db.runTransaction(async tx => {
        const company = companies.doc(id);
        const current = await tx.get(company);
        if (current.exists && (!isCasaName(current.data().nome) || current.data().ativo === false)) {
          fail('TENANT_OWNERSHIP_CONFLICT', 'A propriedade mudou desde a leitura; operação interrompida.');
        }
        if (!current.exists) tx.set(company, { nome: CASA_NAMES[0], ativo: true, documento: null, branding, criadoEm: FieldValue.serverTimestamp() });
        else if (!sameBranding(current.data().branding, branding)) tx.update(company, { branding, atualizadoEm: FieldValue.serverTimestamp() });
      });
    },
    createAdmin(config) { return auth.createUser({ email: config.email, password: config.password, displayName: config.adminName }); },
    async saveAdmin(user, config) {
      const currentUser = await auth.getUser(user.uid);
      const profileRef = profiles.doc(user.uid);
      const profileDoc = await profileRef.get();
      const profile = profileDoc.exists ? profileDoc.data() : null;
      // Para conta recém-criada, estabeleça o perfil antes das claims; se a
      // etapa seguinte falhar, outra execução reconhece o vínculo e o completa.
      if (user.newlyCreated && !profile) {
        await profileRef.create({ nome: config.adminName, email: config.email, role: 'super_admin', empresaId: null,
          telefone: null, ativo: true, criadoEm: FieldValue.serverTimestamp() });
      } else {
        validateExistingAdmin(currentUser, profile, config.email);
        if (!profile) await profileRef.create({ nome: currentUser.displayName || config.adminName, email: config.email,
          role: 'super_admin', empresaId: null, telefone: null, ativo: true, criadoEm: FieldValue.serverTimestamp() });
      }
      const claims = currentUser.customClaims || {};
      if (claims.role !== 'super_admin' || claims.empresaId !== null) {
        await auth.setCustomUserClaims(user.uid, { ...claims, role: 'super_admin', empresaId: null });
      }
      // Não há updateUser, troca de senha, ativação ou revogação de sessão.
    },
    saveLegacy(id, credentials) { return salvarConfig(id, { authMode: 'legacy', ...credentials, ativo: true }); },
  };
}

/** services/bytes injetáveis para testar o fluxo sem qualquer acesso externo. */
export async function setupCasa({ values = process.env, apply = false, services, bytes } = {}) {
  const config = validateSetupEnvironment(values);
  const logo = bytes || await readFile(logoUrl);
  if (!logo.length || logo.length > MAX_LOGO_BYTES) fail('LOGO_INVALID', 'A logo real deve ter até 180 KB.');
  const branding = validarMarca({ primaryColor: '#b9470b', logoDataUrl: `data:image/webp;base64,${logo.toString('base64')}` });
  const gateway = services || await firebaseServices();
  const [tenant, user] = await Promise.all([gateway.findTenant(config.tenantId), gateway.getUser(config.email)]);
  const tenantId = tenant?.id || config.tenantId || CASA_TENANT;
  const [profile, integration] = await Promise.all([user ? gateway.getProfile(user.uid) : null, gateway.getIntegration(tenantId)]);
  const credentialsMatch = config.credentials ? gateway.sameCredentials(integration, config.credentials) : false;
  const plan = buildSetupPlan({ config, tenant, user, profile, integration, branding, credentialsMatch });
  if (!apply) return { aplicado: false, ...plan };
  await gateway.saveTenant(tenantId, branding);
  const admin = user || { ...await gateway.createAdmin(config), newlyCreated: true };
  await gateway.saveAdmin(admin, config);
  if (plan.artax.acao === 'salvar_credenciais_atuais') await gateway.saveLegacy(tenantId, config.credentials);
  return { aplicado: true, ...plan, admin: { ...plan.admin, uid: admin.uid } };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  if (args.some(arg => arg !== '--apply')) {
    console.error(JSON.stringify({ ok: false, code: 'ARGUMENT_INVALID', message: 'Use sem argumentos para preview ou --apply para persistir.' }));
    process.exitCode = 1;
  } else {
    try { console.log(JSON.stringify(await setupCasa({ apply: args.includes('--apply') }), null, 2)); }
    catch (error) {
      console.error(JSON.stringify({ ok: false, code: error instanceof SetupCasaError ? error.code : 'SETUP_FAILED',
        message: error instanceof SetupCasaError ? error.message : 'Falha ao acessar os serviços. Confira a configuração e as permissões do projeto.' }));
      process.exitCode = 1;
    }
  }
}
