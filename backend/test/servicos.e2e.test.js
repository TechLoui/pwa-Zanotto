/** Catálogo e finanças: somente emuladores, fixtures isoladas e nenhum HTTP externo. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

for (const key of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST']) assert.ok(process.env[key], `${key} ausente`);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
assert.ok(project.startsWith('demo-'), 'Este teste recusa projeto real');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ project_id: project, client_email: `services@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
  JOBS_ENABLED: 'false', ENCRYPTION_KEY: 'services-emulator-only', WHATSAPP_DRIVER: 'console',
});
const originalFetch = globalThis.fetch;
let chamadasExternas = 0;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)) {
    chamadasExternas++;
    throw new Error('HTTP externo bloqueado neste teste');
  }
  return originalFetch(input, ...args);
};
const { createApp } = await import('../src/app.js');
const { auth, db } = await import('../src/config/firebase.js');
const { solicitar } = await import('../src/services/limpezas.service.js');

test('catálogo por propriedade, snapshots de execução e financeiro coerente', { timeout: 120_000 }, async t => {
  const suffix = randomUUID();
  const empresaId = `services-${suffix}`;
  const outraId = `services-foreign-${suffix}`;
  const empresa = db.collection('empresas').doc(empresaId);
  const outra = db.collection('empresas').doc(outraId);
  const users = [];
  const tokensQr = [];
  let server;
  t.after(async () => {
    if (server) { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
    await Promise.all([db.recursiveDelete(empresa), db.recursiveDelete(outra)]);
    await Promise.all(tokensQr.map(token => db.collection('qrcodes').doc(token).delete()));
    await Promise.all(users.map(async uid => { await auth.deleteUser(uid); await db.collection('usuarios').doc(uid).delete(); }));
    globalThis.fetch = originalFetch;
    assert.equal(chamadasExternas, 0);
  });
  await Promise.all([
    empresa.set({ nome: 'Catálogo QA', ativo: true }), outra.set({ nome: 'Outro QA', ativo: true }),
    empresa.collection('config').doc('financeiro').set({ valorPadrao: 25, valoresPorTipo: { Suite: 40 } }),
  ]);
  async function usuario(role, tenant = empresaId) {
    const email = `${role}-${tenant}@services.test`;
    const record = await auth.createUser({ email, password: 'services-test-123' });
    users.push(record.uid);
    await auth.setCustomUserClaims(record.uid, { role, empresaId: tenant });
    await db.collection('usuarios').doc(record.uid).set({ role, empresaId: tenant, ativo: true, nome: role, email, telefone: null });
    const response = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: 'services-test-123', returnSecureToken: true }),
    });
    const body = await response.json();
    assert.equal(response.status, 200, JSON.stringify(body));
    return { uid: record.uid, token: body.idToken };
  }
  const gestor = await usuario('gestor');
  const camareira = await usuario('camareira');
  const estrangeiro = await usuario('gestor', outraId);
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}/api`;
  async function api(path, { method = 'GET', body, user = gestor, headers = {} } = {}) {
    const response = await fetch(`${base}${path}`, {
      method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user.token}` } : {}), ...headers },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  async function quarto(id, tipo = 'Suite', numero = id) {
    const token = `services-${id}-${suffix}`;
    tokensQr.push(token);
    await Promise.all([
      empresa.collection('quartos').doc(id).set({ numero, tipo, ativo: true, artaxId: null, limpezaAtivaId: null, limpezaRevisao: 0, qrToken: token, statusLimpeza: 'limpo' }),
      db.collection('qrcodes').doc(token).set({ empresaId, quartoId: id }),
    ]);
    return token;
  }
  const qr = await quarto('101');
  let limpezaId;
  let extraId;

  await t.test('defaults são consultados sem gravação e QR nunca expõe remuneração', async () => {
    const resposta = await api('/servicos');
    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.length, 2);
    assert.equal(resposta.body.find(s => s.id === 'limpeza').valoresPorTipo.Suite, 40);
    assert.equal(resposta.body.find(s => s.id === 'arrumacao').valorPadrao, 0);
    assert.equal((await empresa.collection('servicos').get()).size, 0);
    const publico = await api(`/publico/quarto/${qr}`, { user: null });
    assert.equal(publico.status, 200);
    assert.equal(publico.body.servicos, undefined, 'catálogo exige hospedagem validada');
    assert.equal(publico.body.servicoQuarto.habilitado, false);
    assert.equal((await empresa.collection('servicos').get()).size, 0);
  });

  await t.test('gestão exige perfil e mantém isolamento mesmo com header forjado', async () => {
    for (const [path, method, body] of [['/servicos', 'GET'], ['/servicos', 'POST', { nome: 'Inválido' }], ['/servicos/limpeza', 'PATCH', { ativo: false }]]) {
      assert.equal((await api(path, { method, body, user: camareira })).status, 403);
    }
    assert.equal((await api('/servicos', { user: null })).status, 401);
    await outra.collection('servicos').doc('exclusivo').set({ nome: 'Exclusivo', ativo: true, valorPadrao: 999, valoresPorTipo: {} });
    const r = await api('/servicos', { headers: { 'X-Empresa-Id': outraId } });
    assert.ok(r.body.every(s => s.id !== 'exclusivo'));
    assert.equal((await api('/servicos/exclusivo', { method: 'PATCH', body: { nome: 'Ataque' } })).status, 404);
  });

  await t.test('catálogo cria, valida, substitui categorias e oculta inativos no QR', async () => {
    assert.equal((await api('/servicos', { method: 'POST', body: { nome: '', valorPadrao: -1 } })).status, 400);
    const criada = await api('/servicos', { method: 'POST', body: { nome: 'Enxoval', descricao: 'Troca extra', valorPadrao: 9, valoresPorTipo: { Suite: 15 } } });
    assert.equal(criada.status, 201, JSON.stringify(criada.body)); extraId = criada.body.id;
    const editada = await api(`/servicos/${extraId}`, { method: 'PATCH', body: { valoresPorTipo: {}, ativo: false } });
    assert.deepEqual(editada.body.valoresPorTipo, {});
    assert.equal((await api(`/publico/quarto/${qr}`, { user: null })).body.servicos, undefined);
    assert.equal((await api('/limpezas', { method: 'POST', body: { quartoId: '101', servicoId: extraId } })).status, 400);
    assert.equal((await empresa.collection('limpezas').get()).size, 0);
  });

  await t.test('abertura fixa nome e preço, reenvio é idempotente e edição futura preserva snapshot', async () => {
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { valorPadrao: 8, valoresPorTipo: { Suite: 12.5 } } })).status, 200);
    const aberta = await api('/limpezas', { method: 'POST', body: { quartoId: '101', servicoId: 'arrumacao' } });
    assert.equal(aberta.status, 201, JSON.stringify(aberta.body));
    limpezaId = aberta.body.limpeza.id;
    assert.equal(aberta.body.limpeza.servicoNome, 'Arrumação');
    assert.equal(aberta.body.limpeza.valorAplicado, 12.5);
    const repetida = await api('/limpezas', { method: 'POST', body: { quartoId: '101', servicoId: 'limpeza' } });
    assert.equal(repetida.status, 200); assert.equal(repetida.body.limpeza.id, limpezaId);
    await api('/servicos/arrumacao', { method: 'PATCH', body: { nome: 'Arrumação nova', valorPadrao: 77, valoresPorTipo: { Suite: 99 } } });
    const atribuida = await api(`/limpezas/${limpezaId}/atribuir`, { method: 'POST', body: { camareiraId: camareira.uid, servicoId: 'arrumacao' } });
    assert.equal(atribuida.body.valorAplicado, 12.5);
    assert.equal(atribuida.body.servicoNome, 'Arrumação');
    const noop = await api(`/limpezas/${limpezaId}/atribuir`, { method: 'POST', body: { servicoId: 'arrumacao', camareiraId: camareira.uid } });
    assert.equal(noop.body.atribuidaEm, atribuida.body.atribuidaEm);
    assert.equal((await api(`/limpezas/${limpezaId}/iniciar`, { method: 'POST' })).status, 200);
    const concluida = await api(`/limpezas/${limpezaId}/concluir`, { method: 'POST', body: {} });
    assert.equal(concluida.status, 200, JSON.stringify(concluida.body));
    assert.equal(concluida.body.valor, 12.5);
    assert.equal((await api(`/limpezas/${limpezaId}/atribuir`, { method: 'POST', body: { servicoId: 'limpeza' } })).status, 400);
  });

  await t.test('troca explícita pendente recalcula serviço e preserva camareira quando omitida', async () => {
    await quarto('102');
    const aberta = await api('/limpezas', { method: 'POST', body: { quartoId: '102' } });
    const id = aberta.body.limpeza.id;
    assert.equal(aberta.body.limpeza.valorAplicado, 40);
    await api(`/limpezas/${id}/atribuir`, { method: 'POST', body: { camareiraId: camareira.uid } });
    const trocada = await api(`/limpezas/${id}/atribuir`, { method: 'POST', body: { servicoId: 'arrumacao' } });
    assert.equal(trocada.body.camareiraId, camareira.uid);
    assert.equal(trocada.body.valorAplicado, 99);
    assert.equal((await api(`/limpezas/${id}/cancelar`, { method: 'POST' })).status, 200);
  });

  await t.test('execução antiga mantém cálculo legado; config financeira espelha catálogo Limpeza', async () => {
    await quarto('103');
    await empresa.collection('limpezas').doc('antiga').set({ quartoId: '103', quartoNumero: '103', status: 'pendente', pago: false, camareiraId: null });
    assert.equal((await api('/limpezas/antiga/iniciar', { method: 'POST' })).status, 200);
    const concluida = await api('/limpezas/antiga/concluir', { method: 'POST' });
    assert.equal(concluida.status, 200, JSON.stringify(concluida.body));
    assert.equal(concluida.body.valor, 40); assert.equal(concluida.body.servicoId, 'limpeza');
    await api('/servicos/limpeza', { method: 'PATCH', body: { valorPadrao: 50, valoresPorTipo: { Suite: 60 } } });
    assert.equal((await api('/financeiro/config')).body.valorPadrao, 50);
    const config = await api('/financeiro/config', { method: 'PUT', body: { valorPadrao: 20, valoresPorTipo: {} } });
    assert.deepEqual(config.body, { valorPadrao: 20, valoresPorTipo: {} });
    const catalogo = (await api('/servicos')).body.find(s => s.id === 'limpeza');
    assert.equal(catalogo.valorPadrao, 20); assert.deepEqual(catalogo.valoresPorTipo, {});
    assert.equal((await empresa.collection('limpezas').doc('antiga').get()).data().valor, 40);
  });

  await t.test('QR antigo não contorna hospedagem e não produz chamadas PMS', async () => {
    const token = await quarto('104');
    const resposta = await api(`/publico/quarto/${token}/solicitar-limpeza`, { user: null, method: 'POST', body: { servicoId: 'arrumacao' } });
    assert.equal(resposta.status, 410, JSON.stringify(resposta.body));
    const q = (await empresa.collection('quartos').doc('104').get()).data();
    assert.equal(q.limpezaAtivaId, null);
    assert.equal(chamadasExternas, 0);
  });

  await t.test('desativar Limpeza bloqueia seleção pública, preservando check-outs automáticos', async () => {
    await api('/servicos/limpeza', { method: 'PATCH', body: { ativo: false } });
    await quarto('105');
    assert.equal((await api('/limpezas', { method: 'POST', body: { quartoId: '105' } })).status, 400);
    const automatica = await solicitar(empresaId, { quartoId: '105', origem: 'checkout', chaveUnica: 'checkout-fixture' });
    assert.equal(automatica.criada, true); assert.equal(automatica.limpeza.servicoId, 'limpeza');
    assert.equal(chamadasExternas, 0);
  });

  await t.test('lançamentos e resumo usam conclusão, filtros iguais e nome histórico do serviço', async () => {
    await empresa.collection('limpezas').doc(limpezaId).update({ solicitadoEm: new Date('2026-10-01T12:00:00Z'), concluidoEm: new Date('2026-11-01T12:00:00Z') });
    await empresa.collection('limpezas').doc('fora-periodo').set({ status: 'concluida', solicitadoEm: new Date('2026-11-01T12:00:00Z'), concluidoEm: new Date('2026-10-01T12:00:00Z'), valor: 500, pago: false });
    const filtro = 'de=2026-11-01&ate=2026-11-01&servicoId=arrumacao&pago=false';
    const lista = await api(`/financeiro/lancamentos?${filtro}`);
    const resumo = await api(`/financeiro/resumo?${filtro}`);
    assert.equal(lista.status, 200); assert.deepEqual(lista.body.map(l => l.id), [limpezaId]);
    assert.equal(resumo.body.totais.total, 12.5); assert.equal(resumo.body.totais.quantidade, lista.body.length);
    assert.equal(resumo.body.servicos[0].servicoNome, 'Arrumação');
    const pessoais = await api('/financeiro/lancamentos', { user: camareira });
    assert.equal(pessoais.status, 200);
    assert.ok(pessoais.body.every(l => l.camareiraId === camareira.uid));
    assert.equal((await api('/financeiro/lancamentos?pago=invalido')).status, 400);
    assert.equal((await api('/financeiro/lancamentos?de=2026-02-31')).status, 400);
    assert.equal((await api('/financeiro/lancamentos?de=2026-12-01&ate=2026-11-01')).status, 400);
    assert.equal((await api('/financeiro/lancamentos', { user: estrangeiro })).body.length, 0);
  });

  await t.test('timeline pagamentos é acessível somente à gestão do tenant e preserva reversão/no-op', async () => {
    for (const pago of [true, true, false]) assert.equal((await api('/limpezas/pagamento', { method: 'POST', body: { ids: [limpezaId], pago } })).status, 200);
    const eventos = await api(`/limpezas/${limpezaId}/pagamentos`);
    assert.equal(eventos.status, 200); assert.equal(eventos.body.length, 2);
    assert.ok(eventos.body.every(e => e.id && e.autorId === gestor.uid && e.registradoEm));
    assert.equal(eventos.body[0].pagoNovo, false); assert.equal(eventos.body[1].pagoNovo, true);
    assert.equal((await api(`/limpezas/${limpezaId}/pagamentos`, { user: camareira })).status, 403);
    assert.equal((await api(`/limpezas/${limpezaId}/pagamentos`, { user: estrangeiro })).status, 404);
  });

  const precosLimpeza = { standard_gold: 6, gold_master: 9, presidencial: 12, bangalo_colonial: 18 };
  const precosArrumacao = { standard_gold: 3, gold_master: 4.5, presidencial: 6, bangalo_colonial: 9 };
  await t.test('modo por suíte é opt-in, exige tabela completa e preserva PATCH de outros campos', async () => {
    const ref = empresa.collection('servicos').doc('arrumacao');
    const before = (await ref.get()).data();
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { precificacao: 'tipo_suite' } })).status, 400);
    assert.deepEqual((await ref.get()).data(), before);
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { valoresPorSuite: precosArrumacao } })).status, 200);
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { precificacao: 'tipo_suite' } })).status, 200);
    const configured = (await ref.get()).data();
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { valoresPorSuite: { standard_gold: 3 } } })).status, 400);
    assert.deepEqual((await ref.get()).data(), configured);
    const updated = await api('/servicos/arrumacao', { method: 'PATCH', body: { tempoMinimoMin: 5 } });
    assert.equal(updated.status, 200); assert.deepEqual(updated.body.valoresPorSuite, precosArrumacao);
    assert.equal((await api('/servicos/arrumacao', { method: 'PATCH', body: { tempoMinimoMin: 0 } })).status, 200);
    const created = await api('/servicos', { method: 'POST', body: { nome: 'Inválido', precificacao: 'tipo_suite', valoresPorSuite: { standard_gold: 6 } } });
    assert.equal(created.status, 400);
    assert.equal((await api('/servicos/limpeza', { method: 'PATCH', body: { ativo: true, precificacao: 'tipo_suite', valoresPorSuite: precosLimpeza, tempoMinimoMin: 0 } })).status, 200);
  });

  await t.test('abertura fixa os oito valores por família em Limpeza e Arrumação', async () => {
    let index = 0;
    for (const [tipo, clean, tidy] of [
      ['Suíte Standard | Triplo | Pousada Casa Zanotto', 6, 3],
      ['Suíte Gold Master | Casal | Pousada Casa Zanotto', 9, 4.5],
      ['Suíte Presidencial', 12, 6],
      ['Bangalô Colonial | Pousada Casa Zanotto', 18, 9],
    ]) {
      for (const [servicoId, expected] of [['limpeza', clean], ['arrumacao', tidy]]) {
        const roomId = `suite-rate-${index++}`;
        await quarto(roomId, tipo);
        const result = await api('/limpezas', { method: 'POST', body: { quartoId: roomId, servicoId } });
        assert.equal(result.status, 201, JSON.stringify(result.body));
        assert.equal(result.body.limpeza.valorAplicado, expected, `${servicoId}: ${tipo}`);
      }
    }
  });

  await t.test('primeiro aceite fixa Gold Master e valor final não acompanha edição do catálogo', async () => {
    await quarto('suite-claim', 'Suíte Gold Master | Casal | Pousada Casa Zanotto');
    await empresa.collection('quartos').doc('suite-claim').update({ statusLimpeza: 'sujo' });
    const claim = await api('/limpezas/assumir', { method: 'POST', body: { quartoId: 'suite-claim' }, user: camareira });
    assert.equal(claim.status, 201, JSON.stringify(claim.body));
    assert.equal(claim.body.limpeza.valorAplicado, 9);
    const id = claim.body.limpeza.id;
    assert.equal((await api('/servicos/limpeza', { method: 'PATCH', body: { valoresPorSuite: { ...precosLimpeza, gold_master: 99 } } })).status, 200);
    assert.equal((await api(`/limpezas/${id}/iniciar`, { method: 'POST', user: camareira })).status, 200);
    const completed = await api(`/limpezas/${id}/concluir`, { method: 'POST' });
    assert.equal(completed.status, 200, JSON.stringify(completed.body));
    assert.equal(completed.body.valor, 9);
    const ledger = await api('/financeiro/lancamentos?meta=1', { user: camareira });
    assert.equal(ledger.body.itens.find(item => item.id === id).valor, 9);
  });

  await t.test('tipo desconhecido não abre execução nem cai no padrão; troca pendente usa tipo histórico', async () => {
    await quarto('suite-unknown', 'Suíte Gold Deluxe | Casal');
    const before = (await empresa.collection('limpezas').get()).size;
    const unknown = await api('/limpezas', { method: 'POST', body: { quartoId: 'suite-unknown' } });
    assert.equal(unknown.status, 400, JSON.stringify(unknown.body));
    assert.equal(unknown.body.details.codigo, 'TIPO_SUITE_NAO_RECONHECIDO');
    assert.equal((await empresa.collection('limpezas').get()).size, before);
    assert.equal((await empresa.collection('quartos').doc('suite-unknown').get()).data().limpezaAtivaId, null);
    await quarto('suite-switch', 'Suíte Gold Master | Casal');
    const opened = await api('/limpezas', { method: 'POST', body: { quartoId: 'suite-switch' } });
    assert.equal(opened.body.limpeza.valorAplicado, 99);
    const switched = await api(`/limpezas/${opened.body.limpeza.id}/atribuir`, { method: 'POST', body: { servicoId: 'arrumacao' } });
    assert.equal(switched.status, 200); assert.equal(switched.body.valorAplicado, 4.5);
    await quarto('suite-fallback', null, 'Suíte Presidencial(26)');
    const fallback = await api('/limpezas', { method: 'POST', body: { quartoId: 'suite-fallback', servicoId: 'arrumacao' } });
    assert.equal(fallback.status, 201); assert.equal(fallback.body.limpeza.valorAplicado, 6);
    const fallbackSwitch = await api(`/limpezas/${fallback.body.limpeza.id}/atribuir`, { method: 'POST', body: { servicoId: 'limpeza' } });
    assert.equal(fallbackSwitch.status, 200); assert.equal(fallbackSwitch.body.valorAplicado, 12);
  });

  await t.test('conclusão legada sem snapshot usa a mesma família sem reprecificar concluídos', async () => {
    await quarto('suite-legacy', 'Bangalô Colonial | Pousada Casa Zanotto');
    await empresa.collection('limpezas').doc('suite-legacy-task').set({ quartoId: 'suite-legacy', quartoNumero: 'Bangalô Colonial', status: 'pendente', pago: false, camareiraId: null });
    assert.equal((await api('/limpezas/suite-legacy-task/iniciar', { method: 'POST' })).status, 200);
    const result = await api('/limpezas/suite-legacy-task/concluir', { method: 'POST' });
    assert.equal(result.status, 200, JSON.stringify(result.body)); assert.equal(result.body.valor, 18);
    assert.equal((await empresa.collection('limpezas').doc(limpezaId).get()).data().valor, 12.5);
    assert.equal(chamadasExternas, 0);
  });
});
