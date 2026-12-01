// Emulator-only lifecycle regression. No Firebase production, Artax or WhatsApp transport.
import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID } from 'node:crypto';
assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(?:localhost|127\.0\.0\.1):\d+$/);
const project = process.env.GCLOUD_PROJECT || 'demo-camareira'; assert.ok(project.startsWith('demo-'));
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, { FIREBASE_SERVICE_ACCOUNT: JSON.stringify({ type: 'service_account', project_id: project, client_email: `wait@${project}.iam.gserviceaccount.com`, private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }), JOBS_ENABLED: 'false' });
const originalFetch = globalThis.fetch;
globalThis.fetch = (url, ...args) => { assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname), 'External transport forbidden'); return originalFetch(url, ...args); };
const { db } = await import('../src/config/firebase.js');
const rooms = await import('../src/services/quartos.service.js'), jobs = await import('../src/services/limpezas.service.js');

test('dirty waiting metadata persists through the room lifecycle', { timeout: 90000 }, async t => {
  const empresaId = 'waiting-' + randomUUID(), empresa = db.collection('empresas').doc(empresaId), profiles = [];
  t.after(async () => { await db.recursiveDelete(empresa); for (const uid of profiles) await db.collection('usuarios').doc(uid).delete(); });
  await empresa.set({ ativo: true, nome: 'Waiting emulator' });
  await empresa.collection('servicos').doc('limpeza').set({ nome: 'Limpeza', ativo: true, tempoMinimoMin: 0, valorPadrao: 0, valoresPorTipo: {} });
  await empresa.collection('config').doc('operacao').set({ minFotosConclusao: 0 });
  async function maid(name) { const uid = name + '-' + randomUUID(); profiles.push(uid); await db.collection('usuarios').doc(uid).set({ nome: name, role: 'camareira', empresaId, ativo: true }); return { uid, role: 'camareira', empresaId }; }
  const a = await maid('A'), b = await maid('B'), manager = { uid: 'manager', role: 'gestor', empresaId };
  const since = new Date(Date.now() - 3_600_000).toISOString();
  const room = async (id, extra = {}) => { await empresa.collection('quartos').doc(id).set({ numero: id, tipo: 'Suíte', ativo: true, artaxId: null, statusLimpeza: 'sujo', limpezaAtivaId: null, limpezaRevisao: 0, qrToken: 'private-qr', ...extra }); };
  const map = async id => (await rooms.listar(empresaId, { camareira: true })).find(value => value.id === id);
  let cleaning;
  await t.test('pending checkout is timed, claiming and reassignment do not reset it', async () => {
    await room('checkout', { esperaLimpeza: { desde: since, origem: 'checkout', referencia: 'deteccao' } });
    cleaning = (await jobs.solicitar(empresaId, { quartoId: 'checkout', origem: 'checkout', chaveUnica: 'checkout-fixture' })).limpeza;
    await jobs.assumir(empresaId, 'checkout', a); await jobs.atribuir(empresaId, cleaning.id, b.uid);
    const card = await map('checkout'); assert.equal(card.esperaLimpeza.desde, since); assert.equal(card.esperaLimpeza.origem, 'checkout'); assert.equal(card.esperaLimpeza.aguardando, true); assert.equal(card.limpezaAtiva.camareiraId, b.uid); assert.ok(Number.isFinite(Date.parse(card.servidorAgora)));
    for (const key of ['qrToken', 'artaxId', 'fotos', 'observacao']) assert.equal(Object.hasOwn(card, key), false);
  });
  await t.test('starting ends waiting; completion clears this cycle and a new dirty request gets a new start', async () => {
    await jobs.iniciar(empresaId, cleaning.id, b); assert.equal((await map('checkout')).esperaLimpeza.aguardando, false);
    const old = await rooms.obterRevisoesLimpeza(empresaId); await jobs.concluir(empresaId, cleaning.id, b);
    assert.equal((await empresa.collection('quartos').doc('checkout').get()).data().esperaLimpeza, null);
    assert.equal((await map('checkout')).esperaLimpeza.aguardando, false);
    const next = await jobs.solicitar(empresaId, { quartoId: 'checkout', origem: 'manual' }); assert.notEqual(next.limpeza.id, cleaning.id); assert.ok(Date.parse((await map('checkout')).esperaLimpeza.desde) > Date.parse(since));
    const beforeCancel = (await empresa.collection('quartos').doc('checkout').get()).data().esperaLimpeza;
    await jobs.cancelar(empresaId, next.limpeza.id, manager);
    const cancelledRoom = (await empresa.collection('quartos').doc('checkout').get()).data();
    assert.equal(cancelledRoom.statusLimpeza, 'sujo'); assert.equal(cancelledRoom.limpezaAtivaId, null);
    assert.deepEqual(cancelledRoom.esperaLimpeza, beforeCancel, 'cancellation preserves this dirty waiting cycle without restarting it'); assert.ok(old.has('checkout'));
  });
  await t.test('legacy unknown stays unknown after claiming; a fresh observation is labeled detection', async () => {
    await room('legacy', { criadoEm: new Date(since), sincronizadoEm: new Date() }); assert.equal((await map('legacy')).esperaLimpeza.desde, null);
    await jobs.assumir(empresaId, 'legacy', a); assert.equal((await map('legacy')).esperaLimpeza.desde, null);
    await room('artax_501'); const observations = [{ artaxId: '501', numero: '501', statusArtax: 'dirty' }];
    await rooms.sincronizarDoArtax(empresaId, observations); const first = (await map('artax_501')).esperaLimpeza;
    assert.equal(first.origem, 'artax'); assert.equal(first.referencia, 'deteccao'); assert.ok(Number.isFinite(Date.parse(first.desde)));
    await rooms.sincronizarDoArtax(empresaId, observations); assert.equal((await map('artax_501')).esperaLimpeza.desde, first.desde);
  });
  await t.test('checkout confirmation promotes an existing compatible pending cycle without changing responsibility', async () => {
    await room('promote', { esperaLimpeza: { desde: since, origem: 'artax', referencia: 'deteccao' } });
    const first = (await jobs.solicitar(empresaId, { quartoId: 'promote', origem: 'artax', revisaoObservada: 0 })).limpeza;
    await jobs.assumir(empresaId, 'promote', b); const before = (await empresa.collection('limpezas').doc(first.id).get()).data();
    const repeated = await jobs.solicitar(empresaId, { quartoId: 'promote', origem: 'checkout', chaveUnica: 'later-checkout' }); assert.equal(repeated.criada, false); assert.equal(repeated.limpeza.id, first.id);
    const after = (await empresa.collection('limpezas').doc(first.id).get()).data(); for (const key of ['origem', 'status', 'camareiraId', 'iniciadoEm']) assert.deepEqual(after[key], before[key]);
    const card = await map('promote'); assert.equal(card.esperaLimpeza.origem, 'checkout'); assert.equal(card.esperaLimpeza.desde, since); assert.equal(card.limpezaAtiva.camareiraId, b.uid);
  });
  await t.test('a stale remote dirty observation cannot restore waiting after local completion', async () => {
    await room('artax_900', { statusLimpeza: 'limpo', limpezaRevisao: 5, esperaLimpeza: null });
    await rooms.sincronizarDoArtax(empresaId, [{ artaxId: '900', numero: '900', statusArtax: 'dirty' }], { revisoesObservadas: new Map([['artax_900', 4]]) });
    const current = (await empresa.collection('quartos').doc('artax_900').get()).data(); assert.equal(current.statusLimpeza, 'limpo'); assert.equal(current.esperaLimpeza, null); assert.equal(current.limpezaAtivaId, null);
  });
});
