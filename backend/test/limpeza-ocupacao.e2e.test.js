/** Production entry points, isolated demo Firestore and a local fake PMS only. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash, generateKeyPairSync, randomUUID } from 'node:crypto';

const emulatorReady = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].every(key => /^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] || ''));
test('occupied suite safety is enforced before every new cleaning claim or start', { skip: !emulatorReady, timeout: 120000 }, async t => {
  const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
  const calls = [];
  const server = http.createServer((req, res) => {
    calls.push({ method: req.method, path: new URL(req.url, 'http://fixture').pathname });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(req.method === 'GET' ? JSON.stringify({ current_page: 1, total_pages: 0, total_bookings: 0, bookings: [] }) : '{"ok":true}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `occupancy-gate@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
    ARTAX_BASE_URL: `http://127.0.0.1:${server.address().port}/pms-api/v1`, ENCRYPTION_KEY: 'occupancy-gate-fixture', JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console' });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (input, ...args) => { const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    assert(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname), 'External HTTP is forbidden'); return originalFetch(input, ...args); };
  const { db } = await import('../src/config/firebase.js');
  const { encrypt } = await import('../src/utils/crypto.js');
  const service = await import('../src/services/limpezas.service.js');
  const { obterExecucaoAtiva } = await import('../src/services/execucaoAtiva.service.js');
  const { createServicoQuartoService } = await import('../src/services/servicoQuarto.service.js');
  const { diaBrasilia } = await import('../src/services/proximosCheckins.js');
  const { horaLocal } = await import('../src/services/servicoQuarto.validation.js');
  const tenant = db.collection('empresas').doc('occupancy-gate-' + randomUUID()), col = name => tenant.collection(name);
  const users = [], qrTokens = [];
  t.after(async () => { globalThis.fetch = originalFetch; server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
    await db.recursiveDelete(tenant); await Promise.all(users.map(uid => db.collection('usuarios').doc(uid).delete()));
    await Promise.all(qrTokens.map(token => db.collection('qrcodes').doc(token).delete())); });
  await tenant.set({ ativo: true, nome: 'Occupancy safety fixture' });
  const source = { ativo: true, authMode: 'api_key', apiKeyEnc: encrypt('fake-occupancy-only'), atualizadoEm: new Date() };
  const sourceIdentity = createHash('sha256').update(JSON.stringify(['api_key', source.apiKeyEnc, null, null])).digest('hex');
  await col('integracoes').doc('artax').set(source);
  await col('config').doc('operacao').set({ minFotosConclusao: 0 });
  for (const id of ['limpeza', 'arrumacao']) await col('servicos').doc(id).set({ nome: id === 'limpeza' ? 'Limpeza' : 'Arrumação', ativo: true, liberadoHospede: true, valorPadrao: 6, tempoMinimoMin: 0 });
  const actor = async nome => { const uid = nome + '-' + randomUUID(); users.push(uid);
    await db.collection('usuarios').doc(uid).set({ empresaId: tenant.id, role: 'camareira', ativo: true, nome }); return { uid, role: 'camareira', empresaId: tenant.id }; };
  const maid = await actor('Ana'), other = await actor('Bia'), manager = { uid: 'manager-fixture', role: 'gestor', empresaId: tenant.id };
  const room = async (id, estado = 'ocupado') => { const ref = col('quartos').doc(id);
    await ref.set({ numero: id, tipo: 'Suíte', ativo: true, artaxId: id, statusArtax: 'dirty', statusLimpeza: 'sujo', limpezaAtivaId: null });
    await proof(id, estado); return ref; };
  async function proof(id, estado, extra = {}) {
    const ref = col('config').doc('ocupacao_atual'), old = (await ref.get()).data(), previous = old?.quartos || {}, now = Date.now();
    await ref.set({ completa: true, dia: diaBrasilia(now), observadoEm: new Date(now - 10), atualizadoEm: new Date(now),
      fonteIdentidade: sourceIdentity, fonteAtualizadaEm: source.atualizadoEm.getTime(), proximaTentativaEm: new Date(now + 180000),
      unidades: { ...(old?.unidades || {}), [id]: id },
      quartos: { ...previous, [id]: { estado, saidaPrevista: estado === 'ocupado' ? diaBrasilia(now + 86400000) : null } }, ...extra });
  }
  const occupiedError = error => error.status === 409 && error.details?.codigo === 'LIMPEZA_QUARTO_OCUPADO';
  const snapshot = async ref => ({ room: (await ref.get()).data(), jobs: (await col('limpezas').get()).docs.map(doc => ({ id: doc.id, ...doc.data() })) });

  await t.test('old client cannot create or claim Limpeza in occupied dirty suite; no record or PMS change', async () => {
    const ref = await room('17'), before = await snapshot(ref), requests = calls.length;
    await assert.rejects(service.assumir(tenant.id, ref.id, maid), occupiedError);
    await assert.rejects(service.solicitar(tenant.id, { quartoId: ref.id, origem: 'manual', servicoId: 'limpeza' }), occupiedError);
    assert.deepEqual(await snapshot(ref), before); assert.equal(calls.length, requests);
  });
  await t.test('legacy unassigned pending Limpeza is protected before assignment, with the record intact', async () => {
    const ref = await room('legacy-pending'), jobRef = col('limpezas').doc('unassigned-cleaning');
    await jobRef.set({ quartoId: ref.id, quartoNumero: ref.id, status: 'pendente', camareiraId: null, servicoId: 'limpeza', solicitadoEm: new Date() });
    await ref.update({ limpezaAtivaId: jobRef.id }); const before = await snapshot(ref);
    await assert.rejects(service.assumir(tenant.id, ref.id, maid), occupiedError);
    await assert.rejects(service.solicitar(tenant.id, { quartoId: ref.id, origem: 'manual', servicoId: 'limpeza' }), occupiedError);
    assert.deepEqual(await snapshot(ref), before);
  });
  await t.test('unknown, stale, partial and changed credential proof fails closed', async () => {
    const ref = await room('unknown', 'livre');
    for (const extra of [{ completa: false }, { observadoEm: new Date(Date.now() - 90001) }, { fonteIdentidade: 'different-source' }, { quartos: {} }, { unidades: { [ref.id]: 'another-artax-unit' } }]) {
      await proof(ref.id, 'livre', extra);
      await assert.rejects(service.assumir(tenant.id, ref.id, maid), error => error.status === 503);
      assert.equal((await ref.get()).data().limpezaAtivaId, null);
    }
  });
  await t.test('confirmed vacant dirty suite has exactly one claimant under concurrency', async () => {
    const ref = await room('vacant', 'livre'), results = await Promise.allSettled([service.assumir(tenant.id, ref.id, maid), service.assumir(tenant.id, ref.id, other)]);
    assert.equal(results.filter(value => value.status === 'fulfilled').length, 1);
    assert.equal(results.find(value => value.status === 'rejected').reason.status, 409);
    const job = results.find(value => value.status === 'fulfilled').value.limpeza;
    const before = await snapshot(ref); await proof(ref.id, 'ocupado');
    const owner = job.camareiraId === maid.uid ? maid : other;
    await assert.rejects(service.iniciar(tenant.id, job.id, owner), occupiedError);
    assert.deepEqual(await snapshot(ref), before);
  });
  await t.test('blocked pending work never traps active-work recovery or another queue selection', async () => {
    const ref = await room('pending', 'livre'), result = await service.assumir(tenant.id, ref.id, maid), jobRef = col('limpezas').doc(result.limpeza.id);
    await col('execucoes_camareiras').doc(maid.uid).set({ trabalho: { tipo: 'limpeza', id: jobRef.id, status: 'pendente' } });
    const jobBefore = (await jobRef.get()).data(), guardBefore = (await col('execucoes_camareiras').doc(maid.uid).get()).data();
    await proof(ref.id, 'ocupado'); assert.deepEqual(await obterExecucaoAtiva(tenant.id, maid.uid), { execucao: null, trabalho: null });
    await assert.rejects(service.solicitar(tenant.id, { quartoId: ref.id, origem: 'manual', servicoId: 'arrumacao' }),
      error => error.status === 409 && error.details?.codigo === 'SERVICO_QUARTO_JA_SOLICITADO');
    assert.deepEqual((await jobRef.get()).data(), jobBefore); assert.deepEqual((await col('execucoes_camareiras').doc(maid.uid).get()).data(), guardBefore);
  });
  await t.test('reception Arrumação can be claimed in occupied suite, cannot convert to full Limpeza', async () => {
    const ref = await room('arruma'), job = (await service.solicitar(tenant.id, { quartoId: ref.id, origem: 'manual', servicoId: 'arrumacao', observacao: 'Permitido às 14h' })).limpeza;
    await assert.rejects(service.atribuir(tenant.id, job.id, maid.uid, { servicoId: 'limpeza' }), occupiedError);
    const claimed = await service.assumir(tenant.id, ref.id, maid); assert.equal(claimed.limpeza.servicoId, 'arrumacao'); assert.equal(claimed.limpeza.observacao, 'Permitido às 14h');
    await service.iniciar(tenant.id, job.id, maid); const started = (await col('limpezas').doc(job.id).get()).data();
    assert.equal(started.status, 'em_andamento');
    await proof(ref.id, 'ocupado', { completa: false });
    assert.equal((await obterExecucaoAtiva(tenant.id, maid.uid)).execucao.id, job.id);
    const beforeFinish = calls.length;
    await service.concluir(tenant.id, job.id, maid);
    const finishedRoom = (await ref.get()).data();
    assert.equal(finishedRoom.statusLimpeza, 'limpo'); assert.equal(finishedRoom.statusArtax, 'clean'); assert.equal(finishedRoom.limpezaAtivaId, null);
    assert(calls.length > beforeFinish, 'Arrumação completion also synchronizes with the PMS');
    const again = await service.solicitar(tenant.id, { quartoId: ref.id, servicoId: 'arrumacao', origem: 'manual', solicitadoPor: manager.uid });
    assert.equal((await ref.get()).data().statusLimpeza, 'sujo');
    await service.cancelar(tenant.id, again.limpeza.id, manager);
  });
  await t.test('legacy accepted guest Limpeza cannot prepare or start an occupied suite', async () => {
    const ref = await room('old-guest'), pedido = col('pedidos_quarto').doc('old-guest-request');
    await pedido.set({ quartoId: ref.id, status: 'aceito', camareiraId: other.uid, servicoId: 'limpeza', servicoNome: 'Limpeza', valorAplicado: 6,
      solicitadoEm: new Date(), agendadoPara: new Date(Date.now() - 1000), expiraEm: new Date(Date.now() + 3600000) });
    const before = await snapshot(ref), beforePedido = (await pedido.get()).data();
    await assert.rejects(service.prepararPedidoQuarto(tenant.id, pedido.id, other), occupiedError);
    await assert.rejects(service.iniciarPedidoQuarto(tenant.id, pedido.id, other), occupiedError);
    assert.deepEqual(await snapshot(ref), before); assert.deepEqual((await pedido.get()).data(), beforePedido);
  });
  await t.test('already running canonical Limpeza keeps its timer, photos, owner and can finish despite new occupancy', async () => {
    const ref = await room('running'), jobRef = col('limpezas').doc('legacy-running'), start = new Date(Date.now() - 300000);
    await jobRef.set({ quartoId: ref.id, quartoNumero: ref.id, servicoId: 'limpeza', servicoNome: 'Limpeza', status: 'em_andamento', camareiraId: maid.uid,
      iniciadoEm: start, tempoMinimoMinAplicado: 0, conclusaoLiberadaEm: start, fotos: [{ id: 'existing-photo' }], artaxVersao: 0, artaxPendente: false });
    await ref.update({ limpezaAtivaId: jobRef.id, statusLimpeza: 'em_limpeza' });
    const before = (await jobRef.get()).data();
    assert.equal((await obterExecucaoAtiva(tenant.id, maid.uid)).execucao.id, jobRef.id);
    const resumed = await service.assumir(tenant.id, ref.id, maid); assert.equal(resumed.assumida, false); assert.deepEqual((await jobRef.get()).data(), before);
    await service.concluir(tenant.id, jobRef.id, maid); const finished = (await jobRef.get()).data();
    assert.deepEqual(finished.iniciadoEm, before.iniciadoEm); assert.deepEqual(finished.fotos, before.fotos); assert.equal(finished.camareiraId, before.camareiraId);
    assert.equal((await ref.get()).data().statusLimpeza, 'limpo');
  });

  await t.test('maintenance and blocked rooms pause new work, with their pending assignments preserved', async () => {
    const quartos = await import('../src/services/quartos.service.js');
    const ref = await room('restriction', 'livre');
    const serviceRequest = { quartoId: ref.id, servicoId: 'arrumacao', origem: 'manual', gestaoOperacionalPor: manager };
    const blockedError = error => error.status === 409 && error.details?.codigo === 'QUARTO_RESTRITO';
    await assert.rejects(quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: 'manutencao' }, maid), error => error.status === 403);
    await assert.rejects(quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: 'other' }, manager), error => error.status === 400);
    await quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: 'manutencao' }, manager);
    const before = await snapshot(ref), requests = calls.length;
    await assert.rejects(service.assumir(tenant.id, ref.id, maid), blockedError);
    await assert.rejects(service.solicitar(tenant.id, serviceRequest), blockedError);
    for (const origem of ['checkout', 'artax']) {
      const automatic = await service.solicitar(tenant.id, { quartoId: ref.id, origem, revisaoObservada: 0 });
      assert.equal(automatic.criada, false);
    }
    assert.deepEqual(await snapshot(ref), before);
    assert.equal(calls.length, requests);
    assert.equal((await quartos.listar(tenant.id, { camareira: true })).find(q => q.id === ref.id).restricaoLimpeza, 'manutencao');

    await quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: null }, manager);
    const { limpeza } = await service.solicitar(tenant.id, { ...serviceRequest, camareiraId: maid.uid });
    await quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: 'bloqueado' }, manager);
    await assert.rejects(service.iniciar(tenant.id, limpeza.id, maid), blockedError);
    const paused = await service.buscar(tenant.id, limpeza.id);
    assert.equal(paused.status, 'pendente');
    assert.equal(paused.camareiraId, maid.uid);
    await quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: null }, manager);
    await service.iniciar(tenant.id, limpeza.id, maid);
    await quartos.atualizar(tenant.id, ref.id, { restricaoLimpeza: 'bloqueado' }, manager);
    assert.equal((await obterExecucaoAtiva(tenant.id, maid.uid)).execucao.id, limpeza.id);
    await service.concluir(tenant.id, limpeza.id, maid);
    assert.equal((await ref.get()).data().restricaoLimpeza, 'bloqueado');
  });
  await t.test('manual pause keeps the only execution active and completed minibar items await management review', async () => {
    const frigobar = await import('../src/services/frigobar.service.js');
    const ref = await room('minibar', 'livre');
    const second = await room('minibar-second', 'livre');
    const { limpeza } = await service.assumir(tenant.id, ref.id, maid);
    const started = await service.iniciar(tenant.id, limpeza.id, maid);
    await assert.rejects(service.alterarPausa(tenant.id, limpeza.id, other, { pausada: true }), error => error.status === 403);
    const paused = await service.alterarPausa(tenant.id, limpeza.id, maid, { pausada: true });
    assert(paused.pausadaEm);
    assert.equal(paused.iniciadoEm, started.iniciadoEm);
    assert.equal(paused.podeConcluirPorTempo, false);
    assert.equal((await obterExecucaoAtiva(tenant.id, maid.uid)).execucao.id, limpeza.id);
    await assert.rejects(service.assumir(tenant.id, second.id, maid), error => error.status === 409);
    await assert.rejects(service.concluir(tenant.id, limpeza.id, maid), /retome/i);
    const resumed = await service.alterarPausa(tenant.id, limpeza.id, maid, { pausada: false });
    assert.equal(resumed.pausadaEm, null);
    assert(resumed.tempoPausadoMs > 0);
    assert.equal(Date.parse(resumed.conclusaoLiberadaEm) - Date.parse(started.conclusaoLiberadaEm), resumed.tempoPausadoMs);

    const itens = [{ id: 'agua-sem-gas', quantidade: 2 }, { id: 'todinho', quantidade: 1 }, { id: 'barra-de-cereal', quantidade: 1 }];
    await assert.rejects(frigobar.registrarReposicao(tenant.id, limpeza.id, other, { itens, versao: 0 }), error => error.status === 403);
    await assert.rejects(frigobar.registrarReposicao(tenant.id, limpeza.id, maid, { itens: [{ id: 'inventado', quantidade: 2 }], versao: 0 }), error => error.status === 400);
    const saved = await frigobar.registrarReposicao(tenant.id, limpeza.id, maid, { itens, versao: 0 });
    assert.equal(saved.status, 'rascunho');
    assert.equal(saved.itens.reduce((sum, item) => sum + item.quantidade, 0), 4);
    assert.equal((await service.buscar(tenant.id, limpeza.id)).reposicaoFrigobar.versao, saved.versao);
    assert.equal((await frigobar.listarReposicoesPendentes(tenant.id)).itens.length, 0);
    await assert.rejects(service.concluir(tenant.id, limpeza.id, maid, { reposicaoVersao: 0 }), error => error.status === 409);
    const completed = await service.concluir(tenant.id, limpeza.id, maid, { reposicaoVersao: saved.versao });
    assert.equal(completed.reposicaoFrigobar.status, 'pendente');
    assert.equal((await ref.get()).data().statusLimpeza, 'limpo');
    assert.equal((await frigobar.listarReposicoesPendentes(tenant.id)).itens[0].id, limpeza.id);
    await assert.rejects(frigobar.conferirReposicao(tenant.id, limpeza.id, maid), error => error.status === 403);
    const reviewed = await frigobar.conferirReposicao(tenant.id, limpeza.id, manager);
    assert.equal(reviewed.status, 'conferida');
    assert.equal(reviewed.conferidaPor, manager.uid);
    assert.deepEqual(await frigobar.conferirReposicao(tenant.id, limpeza.id, manager), reviewed);
    assert.equal((await frigobar.listarReposicoesPendentes(tenant.id)).itens.length, 0);
  });
  await t.test('guest QR keeps scheduled Arrumação; canonical Limpeza is absent and rejected', async () => {
    const ref = await room('qr'), token = 'qr-occupancy-' + randomUUID(); qrTokens.push(token);
    await ref.update({ qrToken: token }); await db.collection('qrcodes').doc(token).set({ empresaId: tenant.id, quartoId: ref.id });
    await col('config').doc('servico_quarto').set({ habilitado: true, identificacaoModo: 'email', agenda: { inicio: '00:00', fim: '23:59', intervaloMin: 5, antecedenciaMin: 0, diasAntecedenciaMax: 7 } });
    const qr = createServicoQuartoService({ identity: { verificarHospedagem: async () => ({ hospedagemId: 'stay-fixture', ocupacaoVersao: 'stay-version', checkoutEm: new Date(Date.now() + 2 * 86400000) }), verificarVinculo: async () => true } });
    const login = await qr.validarHospedagem(token, { identificador: 'guest@example.test' }, '127.0.0.1');
    assert(login.servicos.some(value => value.id === 'arrumacao')); assert(!login.servicos.some(value => value.id === 'limpeza'));
    const future = new Date(Math.ceil((Date.now() + 600000) / 300000) * 300000), agendadoPara = horaLocal(future), bearer = `Bearer ${login.sessao}`;
    const input = { agendadoPara, observacao: 'Horário permitido', idempotencyKey: 'fixture-arruma-key-12345' };
    await assert.rejects(qr.solicitarPublico(token, bearer, { ...input, servicoId: 'limpeza' }), occupiedError);
    const request = await qr.solicitarPublico(token, bearer, { ...input, servicoId: 'arrumacao' });
    const legacy = col('pedidos_quarto').doc('legacy-qr-cleaning');
    await legacy.set({ quartoId: ref.id, servicoId: 'limpeza', servicoNome: 'Limpeza', status: 'aguardando_aceite',
      hospedagemId: 'stay-fixture', ocupacaoVersao: 'stay-version', agendadoPara: future, filaAgendadoPara: future,
      expiraEm: new Date(Date.now() + 2 * 86400000), solicitadoEm: new Date() });
    assert(!(await qr.fila(tenant.id, other)).itens.some(value => value.id === legacy.id));
    await assert.rejects(qr.aceitar(tenant.id, legacy.id, other), occupiedError);
    const accepted = await qr.aceitar(tenant.id, request.pedido.id, other); assert.equal(accepted.servicoId, 'arrumacao');
    await assert.rejects(qr.iniciar(tenant.id, request.pedido.id, other), /horário agendado/i);
    await col('pedidos_quarto').doc(request.pedido.id).update({ agendadoPara: new Date(Date.now() - 1000) });
    const started = await qr.iniciar(tenant.id, request.pedido.id, other); assert.equal(started.limpeza.servicoId, 'arrumacao'); assert.equal(started.limpeza.status, 'em_andamento');
  });
  await t.test('management controls products and an immediate guest QR request reaches the room-service queue', async () => {
    const frigobar = await import('../src/services/frigobar.service.js');
    const create = { nome: 'Castanha', categoriaId: 'lanches', fotoId: null, ativo: true };
    await assert.rejects(frigobar.salvarProdutoFrigobar(tenant.id, maid, create), error => error.status === 403);
    const produto = await frigobar.salvarProdutoFrigobar(tenant.id, manager, create);
    assert((await frigobar.listarProdutosFrigobar(tenant.id)).some(grupo => grupo.itens.some(item => item.id === produto.id)));
    const inactive = await frigobar.salvarProdutoFrigobar(tenant.id, manager, { ...produto, ativo: false }, produto.id);
    assert(inactive.versao > produto.versao);
    assert(!(await frigobar.listarProdutosFrigobar(tenant.id)).some(grupo => grupo.itens.some(item => item.id === produto.id)));
    await assert.rejects(frigobar.salvarProdutoFrigobar(tenant.id, manager, produto, produto.id), error => error.status === 409);

    const ref = await room('minibar-qr'), token = 'qr-minibar-' + randomUUID(); qrTokens.push(token);
    await ref.update({ qrToken: token });
    await db.collection('qrcodes').doc(token).set({ empresaId: tenant.id, quartoId: ref.id });
    const qr = createServicoQuartoService({
      identity: {
        verificarHospedagem: async () => ({ hospedagemId: 'minibar-stay', ocupacaoVersao: 'minibar-stay-version', checkoutEm: new Date(Date.now() + 2 * 86400000) }),
        verificarVinculo: async () => true,
      },
    });
    const session = await qr.validarHospedagem(token, { identificador: 'guest@example.test' }, '127.0.0.1');
    assert.equal(session.reposicaoFrigobarDisponivel, true);
    const bearer = `Bearer ${session.sessao}`, input = { servicoId: 'reposicao-frigobar', idempotencyKey: 'fixture-frigobar-qr-12345' };
    const response = await qr.solicitarPublico(token, bearer, input);
    assert.equal(response.pedido.servicoNome, 'Reposição de frigobar');
    assert.equal(response.criado, true);
    assert.equal((await qr.solicitarPublico(token, bearer, input)).pedido.id, response.pedido.id);
    await assert.rejects(qr.solicitarPublico(token, bearer, { ...input, idempotencyKey: 'fixture-frigobar-qr-duplicate' }), error => error.status === 409);
    assert((await qr.listar(tenant.id, manager)).itens.some(item => item.id === response.pedido.id));
    assert((await qr.fila(tenant.id, maid)).itens.some(item => item.id === response.pedido.id && item.podeAceitar));
    await qr.aceitar(tenant.id, response.pedido.id, maid);
    const { limpeza } = await qr.iniciar(tenant.id, response.pedido.id, maid);
    await col('config').doc('operacao').update({ minFotosConclusao: 1 });
    try {
      const invalid = { reposicaoVersao: 0, itensReposicao: [{ id: produto.id, quantidade: 1 }] };
      await assert.rejects(service.concluir(tenant.id, limpeza.id, maid, invalid), error => error.status === 400);
      assert.equal((await service.buscar(tenant.id, limpeza.id)).status, 'em_andamento');
      const submitted = { reposicaoVersao: 0, itensReposicao: [{ id: 'agua-com-gas', quantidade: 2 }] };
      const completed = await service.concluir(tenant.id, limpeza.id, maid, submitted);
      assert.equal(completed.reposicaoFrigobar.status, 'pendente');
      assert.deepEqual(completed.reposicaoFrigobar.itens, [{ id: 'agua-com-gas', nome: 'Água com gás', quantidade: 2 }]);
      const retried = await service.concluir(tenant.id, limpeza.id, maid, submitted);
      assert.equal(retried.concluidoEm, completed.concluidoEm);
      assert.equal((await ref.get()).data().statusLimpeza, 'sujo');
      assert((await qr.listarPublico(token, bearer)).itens.some(item => item.id === response.pedido.id && item.status === 'concluido'));
    } finally { await col('config').doc('operacao').update({ minFotosConclusao: 0 }); }
  });
});
