import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const name of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  assert.ok(process.env[name], `${name} ausente: execute test:e2e com emuladores`);
}
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: project, client_email: `test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  FIREBASE_STORAGE_BUCKET: `${project}.appspot.com`, ENCRYPTION_KEY: 'branding-emulator-test', JOBS_ENABLED: 'false',
});
const { createApp } = await import('../src/app.js');
const { criarUsuario } = await import('../src/services/usuarios.service.js');
const { db } = await import('../src/config/firebase.js');
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN1EAAAAASUVORK5CYII=';

test('branding, permissões e propriedades inativas', async t => {
  const server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  const suffix = randomUUID();
  const password = 'teste-local-123';
  async function user(role, empresaId = null) {
    const email = `${role}-${suffix}-${randomUUID()}@example.test`;
    await criarUsuario({ nome: role, email, senha: password, role, empresaId });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const { idToken } = await response.json(); assert.ok(idToken);
    return idToken;
  }
  async function call(token, method, path, body, tenant) {
    const response = await fetch(base + path, {
      method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(tenant ? { 'X-Empresa-Id': tenant } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, headers: response.headers, data: await response.json() };
  }
  const admin = await user('super_admin');
  const created = await call(admin, 'POST', '/empresas', { nome: `Casa ${suffix}`, branding: { primaryColor: '#B9470B', logoDataUrl: png } });
  assert.equal(created.status, 201); const empresaId = created.data.id;
  const gestor = await user('gestor', empresaId), camareira = await user('camareira', empresaId);
  const other = (await call(admin, 'POST', '/empresas', { nome: `Outra ${suffix}` })).data.id;
  const otherGestor = await user('gestor', other);
  await t.test('logo é retornada no perfil sem nova consulta ao Storage', async () => {
    const me = await call(gestor, 'GET', '/auth/me');
    assert.equal(me.data.empresa.branding.logoDataUrl, png);
    assert.equal(me.headers.get('cache-control'), 'no-store');
  });
  await t.test('gestor altera somente a própria marca; camareira apenas lê', async () => {
    const update = await call(gestor, 'PUT', '/marca', { primaryColor: '#234567', logoDataUrl: png }, other);
    assert.equal(update.status, 200);
    assert.equal((await call(gestor, 'GET', '/marca')).data.branding.primaryColor, '#234567');
    assert.equal((await call(otherGestor, 'GET', '/marca', undefined, empresaId)).data.branding, null);
    assert.equal((await call(camareira, 'PUT', '/marca', { primaryColor: '#123456' })).status, 403);
    assert.equal((await call(null, 'GET', '/marca')).status, 401);
    assert.equal((await call(admin, 'GET', '/marca', undefined, 'bad/tenant')).status, 400);
  });
  await t.test('valida marca no backend e mantém os dados anteriores após falha', async () => {
    assert.equal((await call(gestor, 'PUT', '/marca', { primaryColor: 'url(evil)' })).status, 400);
    assert.equal((await call(admin, 'POST', '/empresas', { nome: 'Inválida', branding: { primaryColor: '#123456', logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' } })).status, 400);
    assert.equal((await call(gestor, 'GET', '/marca')).data.branding.primaryColor, '#234567');
  });
  await t.test('QR recebe a marca pública e propriedade inativa perde acesso', async () => {
    const room = await call(gestor, 'POST', '/quartos', { numero: '901' });
    assert.equal(room.status, 201);
    const path = `/publico/quarto/${room.data.qrToken}`;
    const guest = await call(null, 'GET', path);
    assert.equal(guest.status, 200); assert.equal(guest.data.branding.logoDataUrl, png);
    assert.equal(guest.data.documento, undefined);
    assert.equal((await call(admin, 'PATCH', `/empresas/${empresaId}`, { ativo: false })).status, 200);
    assert.equal((await call(gestor, 'GET', '/auth/me')).status, 403);
    assert.equal((await call(gestor, 'GET', '/quartos')).status, 403);
    assert.equal((await call(null, 'GET', path)).status, 404);
    assert.equal((await call(null, 'POST', path + '/solicitar-limpeza', {})).status, 404);
    await db.collection('empresas').doc(empresaId).update({ ativo: true });
  });
});
