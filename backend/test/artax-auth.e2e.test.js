import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, randomUUID } from 'node:crypto';

// Usa exclusivamente a conta local já preparada; não cria nem rotaciona credenciais.
const emulatorReady = Boolean(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST
  && process.env.FIREBASE_SERVICE_ACCOUNT);

test('autenticação Artax por empresa sem divulgar credenciais', { skip: !emulatorReady, timeout: 60_000 }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(localhost|127\.0\.0\.1):/);
  process.env.ENCRYPTION_KEY = 'artax-auth-emulator-fixture';
  process.env.JOBS_ENABLED = 'false';
  const { db } = await import('../src/config/firebase.js');
  const service = await import('../src/services/integracao.service.js');
  const { encrypt, decrypt } = await import('../src/utils/crypto.js');
  const { createApp } = await import('../src/app.js');
  const suffix = randomUUID();
  const empresaId = `artax-auth-${suffix}`;
  const otherId = `artax-auth-other-${suffix}`;
  const apiId = `artax-auth-api-${suffix}`;
  const ref = id => db.collection('empresas').doc(id);
  const config = id => ref(id).collection('integracoes').doc('artax');
  await Promise.all([empresaId, otherId, apiId].map(id => ref(id).set({ nome: 'Fixture Artax', ativo: true })));
  let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([empresaId, otherId, apiId].map(id => db.recursiveDelete(ref(id))));
  });
  const clientId = 'fixture-existing-client-id';
  const clientSecret = 'fixture-existing-client-secret';
  const apiKey = 'fixture-existing-api-key';

  await t.test('empresa nova oferece legado sem configurar ou gerar credenciais', async () => {
    const publicConfig = await service.obterConfigPublica(empresaId);
    assert.equal(publicConfig.authMode, 'legacy');
    assert.equal(publicConfig.configurado, false);
    assert.equal((await config(empresaId).get()).exists, false);
    await assert.rejects(service.salvarConfig(empresaId, { authMode: 'legacy', ativo: true, clientId }), /ClientId e ClientSecret/);
    assert.equal((await config(empresaId).get()).exists, false);
  });

  await t.test('ClientId e ClientSecret ficam criptografados; GET contém só máscaras', async () => {
    const saved = await service.salvarConfig(empresaId, { authMode: 'legacy', clientId, clientSecret, ativo: true });
    const stored = (await config(empresaId).get()).data();
    assert.equal(decrypt(stored.clientIdEnc), clientId);
    assert.equal(decrypt(stored.clientSecretEnc), clientSecret);
    assert.equal(stored.clientId, undefined);
    assert.equal(stored.clientSecret, undefined);
    assert.equal(saved.authMode, 'legacy');
    assert.equal(saved.configurado, true);
    assert.equal(saved.clientId, '••••••••');
    assert.equal(saved.clientSecret, '••••••••');
    assert.equal(saved.webhookDisponivel, false);
    assert.match(saved.webhookMotivo, /periódica/);
    const serialized = JSON.stringify(saved);
    assert.ok(!serialized.includes(clientId) && !serialized.includes(clientSecret));
    assert.equal(saved.clientIdEnc, undefined);
    assert.equal(saved.clientSecretEnc, undefined);
    await service.salvarConfig(empresaId, { authMode: 'legacy', clientId: '', clientSecret: '', ativo: true });
    const retained = (await config(empresaId).get()).data();
    assert.equal(retained.clientIdEnc, stored.clientIdEnc);
    assert.equal(retained.clientSecretEnc, stored.clientSecretEnc);
    await assert.rejects(service.salvarConfig(empresaId, { clientSecret: '••••••••' }), /preservar/);
    await assert.rejects(service.salvarConfig(empresaId, { authMode: 'unknown' }), /authMode/);
  });

  await t.test('cliente legado usa os cabeçalhos atuais e isola credenciais de outras empresas', async () => {
    await service.salvarConfig(otherId, { authMode: 'legacy', clientId: 'other-fixture-id', clientSecret: 'other-fixture-secret', ativo: true });
    const integration = await service.obterArtax(empresaId);
    const other = await service.obterArtax(otherId);
    const requests = [];
    integration.client.fetch = async (_url, options) => { requests.push(options); return Response.json({ ok: true }); };
    await integration.client.get('/housekeeping'); // transporte substituído: nenhuma chamada externa
    assert.equal(requests[0].headers.ClientId, clientId);
    assert.equal(requests[0].headers.ClientSecret, clientSecret);
    assert.equal(requests[0].headers.Authorization, undefined);
    assert.equal(other.clientId, 'other-fixture-id');
    assert.notEqual(integration.client.budget, other.client.budget);
    await ref(otherId).update({ ativo: false });
    assert.equal(await service.obterArtax(otherId), null);
  });

  await t.test('API Key antiga sem authMode continua funcionando e não mistura os modos', async () => {
    await config(apiId).set({ ativo: true, apiKeyEnc: encrypt(apiKey) });
    assert.equal((await service.obterConfigPublica(apiId)).authMode, 'api_key');
    const integration = await service.obterArtax(apiId);
    let headers;
    integration.client.fetch = async (_url, options) => { headers = options.headers; return Response.json({ ok: true }); };
    await integration.client.get('/housekeeping');
    assert.equal(headers.Authorization, `Bearer ${apiKey}`);
    assert.equal(headers.ClientId, undefined);
    assert.equal(headers.ClientSecret, undefined);
    assert.equal(integration.authMode, 'api_key');
    await service.salvarConfig(apiId, { apiKey: '', ativo: true });
    assert.equal((await service.obterArtax(apiId)).apiKey, apiKey);
    // Campos não previstos jamais saem por spread de um documento antigo.
    await config(apiId).update({ clientSecret: 'plaintext-old-fixture', secretExtra: 'unexpected-fixture' });
    const publicConfig = await service.obterConfigPublica(apiId);
    assert.ok(!JSON.stringify(publicConfig).includes('plaintext-old-fixture'));
    assert.equal(publicConfig.secretExtra, undefined);
  });

  await t.test('webhook API Key exige assinatura atual; webhook legado fica desabilitado', async () => {
    server = createApp().listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    const base = `http://127.0.0.1:${server.address().port}/api/webhooks/artax/`;
    const body = JSON.stringify({ event: 'webhook-test' });
    const timestamp = Math.floor(Date.now() / 1000);
    const modern = (secret, at = timestamp) => `t=${at},v1=${createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')}`;
    const raw = secret => createHmac('sha256', secret).update(body).digest('hex');
    const send = (id, signature, authorization) => fetch(base + id, { method: 'POST', headers: {
      'Content-Type': 'application/json', 'X-Signature': signature,
      ...(authorization ? { Authorization: authorization } : {}),
    }, body });
    assert.equal((await send(apiId, modern(apiKey))).status, 200);
    assert.equal((await send(apiId, modern('wrong-fixture-key'))).status, 401);
    assert.equal((await send(apiId, modern(apiKey, timestamp - 601))).status, 401);
    assert.equal((await send(apiId, raw(apiKey))).status, 401);
    assert.equal((await send(empresaId, raw(clientSecret), `Bearer ${clientId}`)).status, 401);
    assert.equal((await send(empresaId, modern(clientSecret))).status, 401);
    assert.equal((await send(apiId, modern(clientSecret), `Bearer ${clientId}`)).status, 401);
  });
});
