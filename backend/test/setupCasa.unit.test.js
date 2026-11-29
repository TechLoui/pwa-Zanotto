import test from 'node:test';
import assert from 'node:assert/strict';
import { CASA_PROJECT, CASA_TENANT, validateSetupEnvironment, validateExistingAdmin, setupCasa } from '../src/scripts/setupCasa.js';

const fixtureValues = (patch = {}) => ({
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: CASA_PROJECT }),
  CASA_ADMIN_EMAIL: 'admin-fixture@example.test', CASA_ADMIN_PASSWORD: 'fixture-password-only',
  ...patch,
});
const logo = Buffer.from('RIFF0000WEBPfixture');

function fakeServices(initial = {}) {
  const state = { tenant: null, user: null, profile: null, integration: null, credentials: null, ...initial };
  const writes = [];
  const services = {
    async findTenant() { return state.tenant; }, async getUser() { return state.user; },
    async getProfile() { return state.profile; }, async getIntegration() { return state.integration; },
    sameCredentials(_integration, credentials) { return JSON.stringify(state.credentials) === JSON.stringify(credentials); },
    async saveTenant(id, branding) {
      if (!state.tenant || JSON.stringify(state.tenant.data.branding) !== JSON.stringify(branding)) {
        writes.push('tenant'); state.tenant = { id, data: { nome: 'Casa Zanotto', ativo: true, branding } };
      }
    },
    async createAdmin(config) {
      writes.push('create-user');
      state.user = { uid: 'fixture-user-id', email: config.email, displayName: config.adminName, customClaims: {} };
      return state.user;
    },
    async saveAdmin(user, config) {
      if (!state.profile) {
        writes.push('profile'); state.profile = { nome: config.adminName, email: config.email, role: 'super_admin', empresaId: null, ativo: true };
      }
      if (state.user.customClaims?.role !== 'super_admin' || state.user.customClaims?.empresaId !== null) {
        writes.push('claims'); state.user.customClaims = { ...state.user.customClaims, role: 'super_admin', empresaId: null };
      }
    },
    async saveLegacy(_id, credentials) {
      writes.push('legacy'); state.credentials = { ...credentials };
      state.integration = { authMode: 'legacy', ativo: true, clientIdEnc: 'encrypted-fixture-id', clientSecretEnc: 'encrypted-fixture-secret' };
    },
  };
  return { services, state, writes };
}

test('onboarding rejeita qualquer configuração de emulador antes de conectar', async () => {
  for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST', 'STORAGE_EMULATOR_HOST']) {
    assert.throws(() => validateSetupEnvironment(fixtureValues({ [name]: '' })), error => error.code === 'EMULATOR_FORBIDDEN');
  }
  let connected = false;
  await assert.rejects(setupCasa({ values: fixtureValues({ FIRESTORE_EMULATOR_HOST: 'localhost:8081' }),
    services: { findTenant: () => { connected = true; } }, bytes: logo }), error => error.code === 'EMULATOR_FORBIDDEN');
  assert.equal(connected, false);
});

test('somente cutroom-9104a é permitido, incluindo variáveis auxiliares de projeto', () => {
  for (const project of ['demo-camareira', 'outro-projeto', '', undefined]) {
    assert.throws(() => validateSetupEnvironment(fixtureValues({ FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: project }) })), error => error.code === 'PROJECT_FORBIDDEN');
  }
  for (const name of ['GCLOUD_PROJECT', 'GOOGLE_CLOUD_PROJECT', 'FIREBASE_PROJECT_ID']) {
    assert.throws(() => validateSetupEnvironment(fixtureValues({ [name]: 'demo-local' })), error => error.code === 'PROJECT_FORBIDDEN');
  }
});

test('admin e credenciais devem ser explícitos; não aceita pares Artax incompletos', () => {
  assert.throws(() => validateSetupEnvironment(fixtureValues({ CASA_ADMIN_EMAIL: '', SEED_ADMIN_EMAIL: 'ignored@example.test' })), error => error.code === 'ADMIN_EMAIL_REQUIRED');
  assert.throws(() => validateSetupEnvironment(fixtureValues({ CASA_ADMIN_PASSWORD: '', SEED_ADMIN_PASSWORD: 'ignored-password' })), error => error.code === 'ADMIN_PASSWORD_REQUIRED');
  assert.throws(() => validateSetupEnvironment(fixtureValues({ ARTAX_CLIENT_ID: 'fixture-id' })), error => error.code === 'ARTAX_PAIR_REQUIRED');
  assert.throws(() => validateSetupEnvironment(fixtureValues({ ARTAX_CLIENT_ID: 'fixture-id', ARTAX_CLIENT_SECRET: 'fixture-secret' })), error => error.code === 'ENCRYPTION_KEY_REQUIRED');
  assert.throws(() => validateSetupEnvironment(fixtureValues({ CASA_TENANT_ID: 'bad/tenant' })), error => error.code === 'TENANT_ID_INVALID');
});

test('preview é o padrão: não persiste nem retorna senhas, credenciais ou logo', async () => {
  const fake = fakeServices();
  const values = fixtureValues({ ARTAX_CLIENT_ID: 'fixture-client-id', ARTAX_CLIENT_SECRET: 'fixture-client-secret', ENCRYPTION_KEY: 'fixture-encryption' });
  const preview = await setupCasa({ values, services: fake.services, bytes: logo });
  assert.equal(preview.aplicado, false);
  assert.equal(preview.projectId, CASA_PROJECT);
  assert.equal(preview.tenantId, CASA_TENANT);
  assert.equal(preview.admin.acao, 'criar');
  assert.equal(preview.artax.acao, 'salvar_credenciais_atuais');
  assert.equal(preview.artax.requisicoes, 0);
  assert.equal(preview.artax.iniciarJobs, false);
  assert.deepEqual(fake.writes, []);
  const serialized = JSON.stringify(preview);
  for (const value of [values.CASA_ADMIN_PASSWORD, values.ARTAX_CLIENT_ID, values.ARTAX_CLIENT_SECRET, values.ENCRYPTION_KEY, logo.toString('base64')]) {
    assert.ok(!serialized.includes(value));
  }
});

test('--apply é idempotente e preserva senha e claims extras da conta existente', async () => {
  const fake = fakeServices();
  const values = fixtureValues({ ARTAX_CLIENT_ID: 'fixture-client-id', ARTAX_CLIENT_SECRET: 'fixture-client-secret', ENCRYPTION_KEY: 'fixture-encryption' });
  const applied = await setupCasa({ values, services: fake.services, bytes: logo, apply: true });
  assert.equal(applied.aplicado, true);
  assert.equal(applied.admin.uid, 'fixture-user-id');
  assert.deepEqual(fake.writes, ['tenant', 'create-user', 'profile', 'claims', 'legacy']);
  fake.writes.length = 0;
  fake.state.user.passwordSentinel = 'existing-password-unchanged';
  fake.state.user.customClaims.extra = 'keep';
  const repeated = await setupCasa({ values: { ...values, CASA_ADMIN_PASSWORD: 'another-explicit-fixture' }, services: fake.services, bytes: logo, apply: true });
  assert.equal(repeated.admin.acao, 'preservar');
  assert.equal(repeated.admin.senhaExistentePreservada, true);
  assert.equal(repeated.propriedade.acao, 'preservar');
  assert.equal(repeated.artax.acao, 'preservar');
  assert.equal(fake.state.user.passwordSentinel, 'existing-password-unchanged');
  assert.equal(fake.state.user.customClaims.extra, 'keep');
  assert.deepEqual(fake.writes, []);
});

test('não assume conta sem vínculo ou papel de outra propriedade', async () => {
  const email = fixtureValues().CASA_ADMIN_EMAIL;
  for (const customClaims of [{}, { role: 'gestor', empresaId: 'outra' }, { role: 'super_admin', empresaId: 'outra' }]) {
    const fake = fakeServices({ user: { uid: 'foreign', email, customClaims } });
    await assert.rejects(setupCasa({ values: fixtureValues(), services: fake.services, bytes: logo, apply: true }), error => error.code === 'ADMIN_OWNERSHIP_CONFLICT');
    assert.deepEqual(fake.writes, []);
  }
  assert.throws(() => validateExistingAdmin({ email, disabled: true, customClaims: { role: 'super_admin', empresaId: null } }, null, email), error => error.code === 'ADMIN_OWNERSHIP_CONFLICT');
});

test('claims ou perfil de super admin conhecidos permitem reparar a etapa ausente', () => {
  const email = fixtureValues().CASA_ADMIN_EMAIL;
  assert.doesNotThrow(() => validateExistingAdmin({ email, customClaims: { role: 'super_admin', empresaId: null } }, null, email));
  assert.doesNotThrow(() => validateExistingAdmin({ email, customClaims: { custom: true } }, { email, role: 'super_admin', empresaId: null, ativo: true }, email));
  assert.throws(() => validateExistingAdmin({ email, customClaims: { role: 'super_admin', empresaId: null } }, { email, role: 'gestor', empresaId: 'other' }, email), error => error.code === 'ADMIN_OWNERSHIP_CONFLICT');
});

test('não modifica propriedade alheia ou desativada', async () => {
  for (const data of [{ nome: 'Outro Hotel', ativo: true }, { nome: 'Casa Zanotto', ativo: false }]) {
    const fake = fakeServices({ tenant: { id: 'existing', data } });
    await assert.rejects(setupCasa({ values: fixtureValues(), services: fake.services, bytes: logo, apply: true }), error => error.code === 'TENANT_OWNERSHIP_CONFLICT');
    assert.deepEqual(fake.writes, []);
  }
});

test('logo acima de 180 KB falha antes de acessar serviços', async () => {
  const fake = fakeServices();
  await assert.rejects(setupCasa({ values: fixtureValues(), services: fake.services, bytes: Buffer.alloc(180 * 1024 + 1) }), error => error.code === 'LOGO_INVALID');
  assert.deepEqual(fake.writes, []);
});

test('ordem dos campos retornados pelo Firestore não causa atualização repetida da marca', async () => {
  const fake = fakeServices({ tenant: { id: CASA_TENANT, data: { nome: 'Casa Zanotto', ativo: true,
    branding: { logoDataUrl: `data:image/webp;base64,${logo.toString('base64')}`, primaryColor: '#b9470b' } } } });
  const preview = await setupCasa({ values: fixtureValues(), services: fake.services, bytes: logo });
  assert.equal(preview.propriedade.acao, 'preservar');
});
