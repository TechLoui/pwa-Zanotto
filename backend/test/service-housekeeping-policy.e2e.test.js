/** Real Firestore transactions against demo emulators, fake PMS HTTP only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

const emulatorReady = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST'].every(key => /^(127\.0\.0\.1|localhost):\d+$/.test(process.env[key] || ''));
test('only completed canonical Limpeza changes the PMS room to clean', { skip: !emulatorReady, timeout: 120000 }, async t => {
  const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert(project.startsWith('demo-'));
  const remote = { calls: [], units: new Map() };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const path = new URL(req.url, 'http://fixture').pathname.replace('/pms-api/v1', ''); remote.calls.push({ method: req.method, path });
    if (req.method === 'GET' && path === '/bookings') { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ current_page: 1, total_pages: 0, total_bookings: 0, bookings: [] })); return; }
    if (req.method === 'PATCH' && path === '/housekeeping/units/status') for (const unit of body.units) remote.units.set(String(unit.unit_id), unit.status);
    else if (req.method === 'PUT' && /^\/housekeeping\/\d+$/.test(path)) remote.units.set(path.split('/').at(-1), 'clean');
    else if (!(req.method === 'POST' && path === '/housekeeping')) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end('{"error":"Unexpected fake PMS request"}'); return; }
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
    client_email: `service-policy@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
    ENCRYPTION_KEY: 'service-policy-fixture', ARTAX_BASE_URL: `http://127.0.0.1:${server.address().port}/pms-api/v1`, JOBS_ENABLED: 'false', WHATSAPP_DRIVER: 'console',
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (url, ...args) => { const value = new URL(typeof url === 'string' || url instanceof URL ? url : url.url); assert(['localhost', '127.0.0.1', '[::1]'].includes(value.hostname), 'Real transports forbidden'); return originalFetch(url, ...args); };
  const { db, FieldValue } = await import('../src/config/firebase.js'), service = await import('../src/services/limpezas.service.js');
  const integration = await import('../src/services/integracao.service.js');
  const { marcarQuartoLivreFixture } = await import('./helpers/ocupacaoFixture.js');
  const company = db.collection('empresas').doc('service-policy-' + randomUUID()), collection = name => company.collection(name);
  const maid = { uid: 'policy-maid-' + randomUUID(), role: 'camareira', empresaId: company.id }, manager = { uid: 'policy-manager', role: 'gestor', empresaId: company.id };
  t.after(async () => { globalThis.fetch = originalFetch; server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await db.recursiveDelete(company); await db.collection('usuarios').doc(maid.uid).delete(); });
  await company.set({ ativo: true, nome: 'Isolated policy fixtures' }); await integration.salvarConfig(company.id, { apiKey: 'fixture-only-key', ativo: true });
  await db.collection('usuarios').doc(maid.uid).set({ nome: 'Fixture camareira', ativo: true, role: maid.role, empresaId: company.id, tipoFuncionarioId: 'camareira' });
  await collection('config').doc('operacao').set({ minFotosConclusao: 1 });
  for (const [id, amount] of [['limpeza', 6], ['arrumacao', 3], ['custom', 9]]) await collection('servicos').doc(id).set({ nome: id === 'custom' ? 'Limpeza' : id, ativo: true, valorPadrao: amount, tempoMinimoMin: 5 });
  let number = 501;
  async function room(status = 'clean') { const id = String(number++), ref = collection('quartos').doc(id); remote.units.set(id, status); await ref.set({ numero: id, tipo: 'Suite', ativo: true, artaxId: id, statusArtax: status, statusLimpeza: status === 'clean' ? 'limpo' : 'sujo', limpezaAtivaId: null, limpezaRevisao: 0 }); await marcarQuartoLivreFixture(company, id, id); return ref; }
  async function readyToFinish(job) { const start = Date.now() - 6 * 60000; await collection('limpezas').doc(job.id).update({ iniciadoEm: new Date(start), conclusaoLiberadaEm: new Date(start + 5 * 60000), fotos: [{ id: 'fixture-photo' }] }); }
  async function manual(ref, servicoId) { return (await service.solicitar(company.id, { quartoId: ref.id, origem: 'manual', servicoId, camareiraId: maid.uid, solicitadoPor: manager.uid, gestaoOperacionalPor: manager })).limpeza; }
  await t.test('Arrumação preserves remote state on request/start/finish and retains price, minimum and photo rules', async () => {
    const ref = await room('clean'), before = remote.calls.length, job = await manual(ref, 'arrumacao');
    assert.equal((await ref.get()).data().statusLimpeza, 'limpo'); assert.equal(job.statusArtaxAntesServico, 'clean'); assert.equal(job.statusQuartoAntesServico, 'limpo'); assert.equal(job.artaxPendente, false);
    const started = await service.iniciar(company.id, job.id, maid); assert.equal(started.status, 'em_andamento'); assert.equal(started.tempoMinimoMinAplicado, 5); assert.equal(started.valorAplicado, 3); assert.equal(remote.calls.length, before);
    await assert.rejects(service.concluir(company.id, job.id, maid), /tempo|mínimo|Aguarde/i);
    const start = Date.now() - 6 * 60000; await collection('limpezas').doc(job.id).update({ iniciadoEm: new Date(start), conclusaoLiberadaEm: new Date(start + 5 * 60000) });
    await assert.rejects(service.concluir(company.id, job.id, maid), /foto/i);
    await readyToFinish(job); await collection('servicos').doc('arrumacao').update({ valorPadrao: 99 });
    remote.units.set(ref.id, 'dirty'); await ref.update({ statusArtax: 'dirty', statusArtaxDuranteServico: { limpezaId: job.id, status: 'dirty', observadoEm: new Date() } });
    const finished = await service.concluir(company.id, job.id, maid); assert.equal(finished.status, 'concluida'); assert.equal(finished.valor, 3); assert.equal(finished.artaxPendente, false);
    const after = (await ref.get()).data(); assert.equal(after.statusLimpeza, 'sujo'); assert.equal(after.limpezaAtivaId, null); assert.equal(after.statusArtaxDuranteServico, null); assert.equal(remote.units.get(ref.id), 'dirty'); assert.equal(remote.calls.length, before);
    assert.equal((await collection('execucoes_camareiras').doc(maid.uid).get()).data().id, null);
  });
  await t.test('Limpeza still opens governance, closes only on conclusion, and acknowledges its own remote baseline', async () => {
    const ref = await room('clean'), priorObservation = Date.now() - 60000;
    await ref.update({ statusArtaxObservadoEm: new Date(priorObservation) });
    const job = await manual(ref, 'limpeza'), opened = (await ref.get()).data();
    assert.equal(opened.statusArtax, 'dirty'); assert.equal(remote.units.get(ref.id), 'dirty');
    assert.equal(typeof opened.statusArtaxObservadoEm.toMillis, 'function'); assert(opened.statusArtaxObservadoEm.toMillis() > priorObservation);
    assert.equal(opened.limpezaRevisao, 2, 'request and its acknowledged PMS effect each advance the room revision');
    await service.iniciar(company.id, job.id, maid); await readyToFinish(job); const before = remote.calls.length;
    await service.concluir(company.id, job.id, maid); const after = (await ref.get()).data(); assert.equal(after.statusLimpeza, 'limpo'); assert.equal(after.statusArtax, 'clean'); assert.equal(remote.units.get(ref.id), 'clean');
    assert(after.statusArtaxObservadoEm.toMillis() >= opened.statusArtaxObservadoEm.toMillis());
    assert.equal(after.limpezaRevisao, 5, 'start, conclusion and its acknowledged PMS effect advance the same versioned room');
    assert.equal(remote.calls.slice(before).filter(call => call.method === 'PUT').length, 1);
  });
  await t.test('both gestor and camareira cancellation of Limpeza stay dirty and never close the PMS order', async () => {
    for (const actor of [manager, maid]) { const ref = await room('dirty'), job = await manual(ref, 'limpeza'); await service.iniciar(company.id, job.id, maid); const before = remote.calls.length;
      await service.cancelar(company.id, job.id, actor, actor.role === 'camareira' ? { motivo: 'Preciso de apoio' } : {});
      assert.equal((await ref.get()).data().statusLimpeza, 'sujo'); assert.equal(remote.units.get(ref.id), 'dirty'); assert.equal(remote.calls.slice(before).some(call => call.method === 'PUT'), false); }
  });
  await t.test('Arrumação and custom service cancellation never changes clean/dirty or sends housekeeping calls', async () => {
    for (const [servicoId, status, actor] of [['arrumacao', 'clean', manager], ['custom', 'dirty', maid]]) { const ref = await room(status), before = remote.calls.length, job = await manual(ref, servicoId); await service.iniciar(company.id, job.id, maid);
      await service.cancelar(company.id, job.id, actor, actor.role === 'camareira' ? { motivo: 'Orientação da gestão' } : {}); assert.equal((await ref.get()).data().statusLimpeza, status === 'clean' ? 'limpo' : 'sujo'); assert.equal(remote.units.get(ref.id), status); assert.equal(remote.calls.length, before); }
  });
  await t.test('guest prepared and direct-start Arrumação paths avoid PMS governance and preserve latest remote clean', async () => {
    for (const prepared of [true, false]) { const ref = await room('dirty'), pedido = collection('pedidos_quarto').doc('guest-' + randomUUID()), before = remote.calls.length;
      await pedido.set({ quartoId: ref.id, status: 'aceito', camareiraId: maid.uid, servicoId: 'arrumacao', servicoNome: 'Arrumação', valorAplicado: 4,
        solicitadoEm: new Date(), agendadoPara: new Date(Date.now() - 60000), expiraEm: new Date(Date.now() + 3600000) });
      let job;
      if (prepared) { job = await service.prepararPedidoQuarto(company.id, pedido.id, maid); assert.equal(job.status, 'pendente'); assert.equal((await ref.get()).data().statusLimpeza, 'sujo'); job = await service.iniciar(company.id, job.id, maid); }
      else job = await service.iniciarPedidoQuarto(company.id, pedido.id, maid);
      assert.equal(job.status, 'em_andamento'); assert.equal(job.artaxPendente, false); await readyToFinish(job);
      remote.units.set(ref.id, 'clean'); await ref.update({ statusArtax: 'clean', statusArtaxDuranteServico: { limpezaId: job.id, status: 'clean', observadoEm: new Date() } });
      await service.concluir(company.id, job.id, maid); assert.equal((await ref.get()).data().statusLimpeza, 'limpo'); assert.equal((await pedido.get()).data().status, 'concluido'); assert.equal(remote.calls.length, before); }
  });
  await t.test('legacy Arrumação outbox is superseded without ever turning a room clean', async () => {
    const ref = await room('dirty'), task = collection('limpezas').doc('legacy-' + randomUUID()); await task.set({ quartoId: ref.id, servicoId: 'arrumacao', status: 'concluida', artaxPendente: true, artaxVersao: 1 });
    await ref.update({ artaxPendenteLimpezaId: task.id }); const before = remote.calls.length;
    const result = await service.sincronizarLimpezaArtax(company.id, task.id, ref.id); assert.equal(result.suplantada, true); assert.equal((await task.get()).data().artaxPendente, false); assert.equal((await ref.get()).data().statusLimpeza, 'sujo'); assert.equal(remote.calls.length, before);
  });
  await t.test('legacy running Arrumação without a known remote/original state finishes conservatively dirty', async () => {
    const ref = await room('dirty'), task = collection('limpezas').doc('legacy-running-' + randomUUID()), started = new Date(Date.now() - 60000);
    await task.set({ quartoId: ref.id, quartoNumero: ref.id, servicoId: 'arrumacao', servicoNome: 'Arrumação', status: 'em_andamento', camareiraId: maid.uid,
      valorAplicado: 3, iniciadoEm: started, tempoMinimoMinAplicado: 0, conclusaoLiberadaEm: started, fotos: [{ id: 'legacy-fixture' }], artaxPendente: true, artaxVersao: 1 });
    await ref.update({ statusArtax: FieldValue.delete(), statusLimpeza: 'em_limpeza', limpezaAtivaId: task.id, artaxPendenteLimpezaId: task.id }); const before = remote.calls.length;
    await service.concluir(company.id, task.id, maid); const after = (await ref.get()).data();
    assert.equal(after.statusLimpeza, 'sujo'); assert.equal(after.limpezaAtivaId, null); assert.equal(after.artaxPendenteLimpezaId, null); assert.equal(remote.calls.length, before); assert.equal(remote.units.get(ref.id), 'dirty');
  });
});
