import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPairSync, randomUUID } from 'node:crypto';

const emulatorReady = ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']
  .every(name => Boolean(process.env[name]));

test('outbox Artax recupera falhas sem duplicar limpezas', { skip: !emulatorReady, timeout: 120_000 }, async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST, /^(localhost|127\.0\.0\.1):/);
  const remote = { units: [], bookings: [], calls: [], failClose: false };
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : null;
    const url = new URL(req.url, 'http://local');
    const path = url.pathname.replace('/pms-api/v1', '');
    remote.calls.push({ method: req.method, path });
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
    if (req.method === 'GET' && path === '/housekeeping') {
      return send(200, { total_pages: 1, data: { 1: { room_name: 'Suíte', units: remote.units } } });
    }
    if (req.method === 'GET' && path === '/bookings') {
      if (url.searchParams.get('status') === '3') return send(200, { current_page: Number(url.searchParams.get('page') || 1), total_pages: 0, total_bookings: 0, bookings: [] });
      if (remote.bookingsBarrier) await remote.bookingsBarrier();
      return send(200, { total_pages: 1, bookings: remote.bookings.map(booking => ({ booking_id: booking.booking_id })) });
    }
    if (req.method === 'GET' && path.startsWith('/booking/')) {
      return send(200, remote.bookings.find(booking => String(booking.booking_id) === path.split('/').pop()));
    }
    if (req.method === 'PUT' && path.startsWith('/housekeeping/')) {
      if (remote.failClose) return send(503, { error: 'Unavailable' });
      remote.units.find(unit => String(unit.id) === path.split('/').pop()).status = 'clean';
      return send(200, { ok: true });
    }
    if (req.method === 'PATCH' && path === '/housekeeping/units/status') {
      for (const item of body.units) remote.units.find(unit => unit.id === item.unit_id).status = item.status;
      return send(200, { ok: true });
    }
    if (req.method === 'POST' && path === '/housekeeping') return send(200, { ok: true });
    return send(404, { error: 'Unknown endpoint' });
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const project = process.env.GCLOUD_PROJECT || 'demo-camareira';
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  Object.assign(process.env, {
    FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project,
      client_email: `test@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }),
    FIREBASE_STORAGE_BUCKET: `${project}.appspot.com`, ENCRYPTION_KEY: 'outbox-test-key',
    ARTAX_BASE_URL: `http://127.0.0.1:${server.address().port}/pms-api/v1`, JOBS_ENABLED: 'false',
  });
  const { db } = await import('../src/config/firebase.js');
  const integrations = await import('../src/services/integracao.service.js');
  const cleanings = await import('../src/services/limpezas.service.js');
  const { sincronizarEmpresa, processarCheckout } = await import('../src/jobs/artaxSync.job.js');
  const { syncGuard } = await import('../src/services/artax/syncGuard.js');
  const company = async () => {
    const id = `outbox-${randomUUID()}`;
    await db.collection('empresas').doc(id).set({ nome: 'Hotel de teste', ativo: true });
    await integrations.salvarConfig(id, { ativo: true, apiKey: `test-${id}` });
    remote.calls = []; remote.bookings = []; remote.failClose = false; remote.bookingsBarrier = null;
    remote.units = [{ id: 501, name: '101', status: 'dirty', floor: 1 }];
    return id;
  };
  const col = (id, name) => db.collection('empresas').doc(id).collection(name);
  const seedRoom = (id, cleaningId) => col(id, 'quartos').doc('artax_501').set({
    numero: '101', tipo: 'Suíte', artaxId: '501', ativo: true,
    statusLimpeza: 'em_limpeza', statusArtax: 'dirty', limpezaAtivaId: cleaningId,
  });

  await t.test('503 na conclusão fica durável e sync não recria limpeza pelo dirty remoto', async () => {
    const id = await company();
    await seedRoom(id, 'original');
    await col(id, 'limpezas').doc('original').set({ quartoId: 'artax_501', quartoNumero: '101',
      status: 'em_andamento', iniciadoEm: new Date(Date.now() - 60_000), artaxOrdemData: '2026-11-28', artaxVersao: 1, origem: 'manual' });
    remote.failClose = true;
    const result = await cleanings.concluir(id, 'original', { role: 'gestor', uid: 'test' });
    assert.equal(result.status, 'concluida');
    assert.equal(result.artaxPendente, true);
    const first = await sincronizarEmpresa(id);
    assert.equal(first.limpezasSujoArtax, 0);
    assert.equal((await col(id, 'limpezas').get()).size, 1);
    assert.equal(remote.calls.filter(call => call.method === 'POST').length, 0);
    remote.failClose = false;
    syncGuard.invalidate(id);
    const recovery = await sincronizarEmpresa(id);
    assert.equal(recovery.reconciliadas, 1);
    assert.equal((await col(id, 'limpezas').doc('original').get()).data().artaxPendente, false);
    assert.equal(remote.units[0].status, 'clean');
    assert.equal((await col(id, 'limpezas').get()).size, 1);
  });

  await t.test('conclusão antiga não fecha a ordem da nova limpeza do quarto', async () => {
    const id = await company();
    await seedRoom(id, 'new');
    await col(id, 'limpezas').doc('old').set({ quartoId: 'artax_501', status: 'concluida',
      artaxOrdemData: '2026-11-28', artaxVersao: 1, artaxPendente: true });
    const result = await cleanings.sincronizarLimpezaArtax(id, 'old', 'artax_501');
    assert.equal(result.suplantada, true);
    assert.equal(remote.calls.length, 0);
    assert.equal(remote.units[0].status, 'dirty');
  });

  await t.test('primeira sync importa quartos antes de processar check-outs', async () => {
    const id = await company();
    remote.bookings = [{ booking_id: 7, status: 4, checkout: '2026-11-28', rooms: [{ unit_id: 501, name: '101' }] }];
    const result = await sincronizarEmpresa(id);
    assert.equal(result.erro, undefined);
    assert.equal(result.limpezasCheckout, 1);
    const snapshot = await col(id, 'limpezas').get();
    assert.equal(snapshot.size, 1);
    assert.equal(snapshot.docs[0].data().origem, 'checkout');
    assert.equal((await col(id, 'artax_reservas').doc('7').get()).exists, true);
  });

  await t.test('webhook anterior à importação não marca reserva incompleta como processada', async () => {
    const id = await company();
    remote.bookings = [{ booking_id: 9, status: 4, checkout: '2026-11-28', rooms: [{ unit_id: 501, name: '101' }] }];
    const webhook = await processarCheckout(id, 9);
    assert.deepEqual(webhook.semQuarto, ['101']);
    assert.equal((await col(id, 'artax_reservas').doc('9').get()).exists, false);
    const sync = await sincronizarEmpresa(id);
    assert.equal(sync.limpezasCheckout, 1);
    assert.equal((await col(id, 'artax_reservas').doc('9').get()).exists, true);
  });

  await t.test('dirty observado antes de uma conclusão concorrente não reabre a limpeza', async () => {
    const id = await company();
    await seedRoom(id, 'original');
    const cleaningRef = col(id, 'limpezas').doc('original');
    await cleaningRef.set({ quartoId: 'artax_501', quartoNumero: '101', status: 'em_andamento', iniciadoEm: new Date(Date.now() - 60_000),
      artaxOrdemData: '2026-11-28', artaxVersao: 1, artaxPendente: false, origem: 'manual' });
    let releaseBookings;
    let reachedBookings;
    const held = new Promise(resolve => { releaseBookings = resolve; });
    const reached = new Promise(resolve => { reachedBookings = resolve; });
    remote.bookingsBarrier = () => { reachedBookings(); return held; };
    const sync = sincronizarEmpresa(id);
    // O GET housekeeping dirty já terminou, mas o passo de dirty ainda não começou.
    await reached;
    let unsubscribe;
    const localCompleted = new Promise((resolve, reject) => {
      unsubscribe = cleaningRef.onSnapshot(snapshot => {
        if (snapshot.data()?.status === 'concluida') resolve();
      }, reject);
    });
    const completion = cleanings.concluir(id, 'original', { role: 'gestor', uid: 'test' });
    try {
      // O PUT Artax está na fila atrás do GET bookings que seguramos.
      await localCompleted;
    } finally {
      unsubscribe();
      releaseBookings();
    }
    const [result, cleaning] = await Promise.all([sync, completion]);
    assert.equal(result.erro, undefined);
    assert.equal(result.limpezasSujoArtax, 0);
    assert.equal(cleaning.artaxPendente, false);
    assert.equal((await col(id, 'limpezas').get()).size, 1);
    assert.equal(remote.calls.filter(call => call.method === 'POST').length, 0);
    const room = (await col(id, 'quartos').doc('artax_501').get()).data();
    assert.equal(room.statusLimpeza, 'limpo');
    assert.equal(room.limpezaAtivaId, null);
    assert.equal(room.artaxPendenteLimpezaId, null);
    assert.ok(room.limpezaRevisao >= 2, 'transição e confirmação remota avançam a revisão');

    // Uma observação realmente nova continua podendo gerar trabalho.
    remote.bookingsBarrier = null;
    remote.units[0].status = 'dirty';
    syncGuard.invalidate(id);
    const next = await sincronizarEmpresa(id);
    assert.equal(next.limpezasSujoArtax, 1);
    assert.equal((await col(id, 'limpezas').get()).size, 2);
  });

  await t.test('transação automática rejeita revisão antiga e conclusão com envio pendente', async () => {
    const id = await company();
    await seedRoom(id, null);
    const roomRef = col(id, 'quartos').doc('artax_501');
    await roomRef.update({ statusLimpeza: 'limpo', limpezaRevisao: 3, artaxPendenteLimpezaId: 'completed' });
    const stale = await cleanings.solicitar(id, { quartoId: 'artax_501', origem: 'artax', revisaoObservada: 2 });
    const pending = await cleanings.solicitar(id, { quartoId: 'artax_501', origem: 'artax', revisaoObservada: 3 });
    assert.equal(stale.criada, false);
    assert.equal(pending.criada, false);
    assert.equal((await col(id, 'limpezas').get()).size, 0);
    assert.equal(remote.calls.length, 0);
  });
});
