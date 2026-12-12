import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, createECDH } from 'node:crypto';
import { pushCandidates, pushEligible, validatePushSubscription, pushAccount, pushHash } from '../src/services/push.policy.js';
import { createPushRunner } from '../src/services/push.runner.js';

const now = Date.parse('2026-12-10T13:00:00Z'), empresaId = 'casa';
const room = (extra = {}) => ({ id: 'q1', numero: '01', statusLimpeza: 'sujo', limpezaRevisao: 2, ocupacao: { aplicavel: false }, ...extra });
const maid = (uid, extra = {}) => ({ uid, role: 'camareira', empresaId, ativo: true, tipoFuncionarioId: 'camareira', permissoesOperacionais: { quartos: true, servicoQuarto: true }, ...extra });
const request = extra => ({ id: 'guest', quartoId: 'q1', quartoNumero: '01', servicoId: 'arrumacao', status: 'aguardando_aceite', agendadoPara: new Date(now + 3600000), expiraEm: new Date(now + 86400000), ...extra });

test('ordinary reception and API/checkout availability notify all eligible maids; assignments only their owner', () => {
  const [free] = pushCandidates({ rooms: [room()], now });
  assert(pushEligible(free, maid('fran'), empresaId)); assert(pushEligible(free, maid('dayane'), empresaId));
  const [directed] = pushCandidates({ rooms: [room({ limpezaAtiva: { id: 'l1', status: 'pendente', camareiraId: 'fran', servicoId: 'arrumacao' } })], now });
  assert(pushEligible(directed, maid('fran'), empresaId)); assert(!pushEligible(directed, maid('dayane'), empresaId));
  assert(!pushEligible(free, maid('other', { empresaId: 'other' }), empresaId));
  assert(!pushEligible(free, maid('off', { ativo: false }), empresaId));
  assert(!pushEligible(free, maid('garden', { permissoesOperacionais: { quartos: false } }), empresaId));
});

test('updated instructions notify only the responsible maid, including a running occupied room, once per revision', () => {
  const task = { id: 'work', status: 'em_andamento', servicoId: 'arrumacao', servicoNome: 'Arrumação', camareiraId: 'fran', orientacaoRevisao: 1 };
  const candidate = extra => pushCandidates({ rooms: [room({ ocupacao: { aplicavel: true, estado: 'ocupado' }, limpezaAtiva: { ...task, ...extra } })], now });
  const [update] = candidate({}); assert.equal(update.kind, 'orientacao'); assert.match(update.title, /atualizada/);
  assert(pushEligible(update, maid('fran'), empresaId)); assert(!pushEligible(update, maid('dayane'), empresaId));
  assert(!pushEligible(update, maid('fran', { ativo: false }), empresaId));
  assert.equal(update.key, candidate({ observadoEm: new Date(now + 500) })[0].key);
  assert.notEqual(update.key, candidate({ orientacaoRevisao: 2 })[0].key);
  assert.notEqual(update.key, candidate({ camareiraId: 'dayane' })[0].key);
  assert.deepEqual(candidate({ camareiraId: null }), []);
  assert.deepEqual(candidate({ status: 'concluida' }), []);
  assert.deepEqual(candidate({ orientacaoRevisao: 0 }), []);
});
test('occupied, unknown, expired occupancy, running and clean idle rooms do not create cleaning alerts', () => {
  const rooms = [room({ ocupacao: { aplicavel: true, estado: 'ocupado' } }), room({ ocupacao: { aplicavel: true } }),
    room({ ocupacao: { aplicavel: true, estado: 'livre', validaAte: new Date(now - 1).toISOString() } }),
    room({ limpezaAtiva: { status: 'em_andamento' }, limpezaAtivaId: 'l1' }), room({ statusLimpeza: 'limpo' })];
  for (const item of rooms) assert.deepEqual(pushCandidates({ rooms: [item], now }), []);
  assert.equal(pushCandidates({ rooms: [room({ ocupacao: { aplicavel: true, estado: 'livre', validaAte: new Date(now + 1000).toISOString() } })], now }).length, 1);
});

test('management-authorized occupied cleaning notifies the target or the eligible team, never another assignee', () => {
  const task = { id: 'manual', status: 'pendente', servicoId: 'limpeza', origem: 'manual', solicitadoPor: 'manager', autorizadaDuranteHospedagem: true };
  const occupied = work => room({ ocupacao: { aplicavel: true, estado: 'ocupado' }, limpezaAtivaId: work.id, limpezaAtiva: work });
  const [shared] = pushCandidates({ rooms: [occupied(task)], now });
  assert(shared); assert(pushEligible(shared, maid('fran'), empresaId)); assert(pushEligible(shared, maid('dayane'), empresaId));
  const [directed] = pushCandidates({ rooms: [occupied({ ...task, camareiraId: 'fran' })], now });
  assert(pushEligible(directed, maid('fran'), empresaId)); assert(!pushEligible(directed, maid('dayane'), empresaId));
  for (const work of [{ ...task, autorizadaDuranteHospedagem: false }, { ...task, origem: 'artax' }, { ...task, solicitadoPor: null }]) {
    assert.deepEqual(pushCandidates({ rooms: [occupied(work)], now }), []);
  }
});
test('synchronization reads do not change semantic IDs; new dirty cycles and ownership do', () => {
  const key = input => pushCandidates({ rooms: [input], now })[0].key;
  assert.equal(key(room()), key(room({ sincronizadoEm: new Date(now), statusArtaxObservadoEm: new Date(now + 500) })));
  assert.notEqual(key(room()), key(room({ esperaLimpeza: { desde: new Date(now).toISOString() } })));
  assert.notEqual(key(room({ limpezaAtiva: { status: 'pendente', camareiraId: 'a' } })), key(room({ limpezaAtiva: { status: 'pendente', camareiraId: 'b' } })));
});
test('upcoming arrivals notify only rooms needing service and produce a new priority on arrival day', () => {
  const tomorrow = room({ proximoCheckin: { data: '2026-12-11' } });
  const before = pushCandidates({ rooms: [tomorrow], now }).find(item => item.kind === 'checkin');
  const today = pushCandidates({ rooms: [tomorrow], now: now + 86400000 }).find(item => item.kind === 'checkin');
  assert.notEqual(before.key, today.key); assert.match(today.title, /hoje/);
  assert.deepEqual(pushCandidates({ rooms: [{ ...tomorrow, statusLimpeza: 'limpo' }], now }), []);
});
test('guest notification reaches management immediately, maids only at release time, reminder only its owner', () => {
  const config = { habilitado: true, aceiteAntecedenciaMin: 15, lembreteAntecedenciaMin: 15 };
  const early = pushCandidates({ requests: [request()], config, now }); assert.equal(early.length, 1); assert.equal(early[0].kind, 'pedido-admin');
  assert(pushEligible(early[0], { role: 'gestor', ativo: true, empresaId }, empresaId)); assert(!pushEligible(early[0], maid('a'), empresaId));
  const due = pushCandidates({ requests: [request({ agendadoPara: new Date(now + 14 * 60000) })], config, now }); assert.equal(due.length, 2);
  assert(pushEligible(due[1], maid('a'), empresaId));
  const reminder = pushCandidates({ requests: [request({ status: 'aceito', camareiraId: 'fran', agendadoPara: new Date(now + 60000) })], config, now });
  assert.equal(reminder.length, 1); assert(pushEligible(reminder[0], maid('fran'), empresaId)); assert(!pushEligible(reminder[0], maid('dayane'), empresaId));
  assert.deepEqual(pushCandidates({ requests: [request({ expiraEm: new Date(now - 1) })], config, now }), []);
});
test('area/ad hoc direction and employee type are respected, cancellation only reaches authorized management', () => {
  const candidate = pushCandidates({ demands: [{ id: 'd', status: 'pendente', destino: 'direcionada', camareiraId: 'fran' }], now })[0];
  assert(pushEligible(candidate, maid('fran'), empresaId)); assert(!pushEligible(candidate, maid('dayane'), empresaId));
  const general = pushCandidates({ demands: [{ id: 'd', status: 'pendente', destino: 'equipe', tipoFuncionarioId: 'jardineiro' }], now })[0];
  assert(!pushEligible(general, maid('fran'), empresaId)); assert(pushEligible(general, maid('garden', { tipoFuncionarioId: 'jardineiro' }), empresaId));
  const cancel = pushCandidates({ cancellations: [{ id: 'c', tipo: 'limpeza', status: 'pendente', servicoNome: 'Arrumação', camareiraNome: 'Francinete', motivo: 'Quarto indisponível' }], now })[0];
  assert.match(cancel.title, /Francinete/); assert.match(cancel.body, /Quarto indisponível/);
  assert(!pushEligible(cancel, maid('fran'), empresaId)); assert(pushEligible(cancel, maid('dayane', { gestao: { ativa: true, abas: ['quartos'] } }), empresaId));
});

test('a returned guest request notifies once for its new attempt, not for another unchanged scan', () => {
  const options = { config: { habilitado: true }, now }, item = request({ agendadoPara: new Date(now) });
  const key = record => pushCandidates({ ...options, requests: [record] }).find(item => item.kind === 'pedido').key;
  assert.equal(key(item), pushHash(JSON.stringify(['pedido', item.id, 1])));
  assert.equal(key(item), key({ ...item, atualizadoEm: new Date(now + 1000) }));
  assert.notEqual(key(item), key({ ...item, tentativaAtendimento: 1 }));
});
test('registration rejects arbitrary URLs, credentials, ports and malformed browser keys', () => {
  const key = createECDH('prime256v1'); key.generateKeys();
  const valid = { endpoint: 'https://web.push.apple.com/Qfixture', keys: { p256dh: key.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') } };
  assert.equal(validatePushSubscription(valid).endpoint, valid.endpoint);
  for (const endpoint of ['http://127.0.0.1/x', 'https://example.test/', 'https://fcm.googleapis.com.evil.test/x', 'https://fcm.googleapis.com:8443/x', 'https://u:p@fcm.googleapis.com/x']) assert.throws(() => validatePushSubscription({ ...valid, endpoint }));
  assert.throws(() => validatePushSubscription({ ...valid, keys: { ...valid.keys, auth: 'invalid' } }));
});

function harness() {
  let operation = { rooms: [] }, initialized = false, locked = false; const seen = new Set(), sent = [], removed = [], people = new Map([['fran', maid('fran')], ['dayane', maid('dayane')]]);
  const devices = [{ id: 'f', uid: 'fran' }, { id: 'd', uid: 'dayane' }];
  const deps = { now: () => now, claim: async () => { if (locked) return null; locked = true; return 'lease'; }, readOperation: async () => operation,
    commit: async (_id, _lease, candidates) => { const fresh = candidates.filter(item => !seen.has(item.key)); candidates.forEach(item => seen.add(item.key)); locked = false; const result = initialized ? fresh : []; initialized = true; return result; },
    subscriptions: async () => devices, profile: async uid => people.get(uid), deliver: async (device, payload) => { sent.push({ device, payload }); return true; }, remove: async device => removed.push(device) };
  return { deps, sent, removed, people, set: value => { operation = value; }, run: () => createPushRunner(deps)(empresaId) };
}
test('baseline does not spam existing work, restart/repeated scan deduplicates, free reception job alerts everyone', async () => {
  const h = harness(); h.set({ rooms: [room()] }); await h.run(); assert.equal(h.sent.length, 0);
  h.set({ rooms: [room(), room({ id: 'q2', numero: '02' })] }); await h.run(); assert.equal(h.sent.length, 2);
  assert.equal(h.sent[0].payload.account, pushAccount('fran')); assert.equal(h.sent[1].payload.account, pushAccount('dayane'));
  await h.run(); assert.equal(h.sent.length, 2);
});
test('concurrent scans claim once and only notify directed owner', async () => {
  const h = harness(); await h.run(); h.set({ rooms: [room({ limpezaAtiva: { id: 'l', status: 'pendente', camareiraId: 'fran', servicoId: 'arrumacao' } })] });
  await Promise.all([h.run(), h.run()]); assert.equal(h.sent.length, 1); assert.equal(h.sent[0].device.uid, 'fran');
});
test('a reassignment/cancellation before dispatch suppresses the stale alert', async () => {
  const h = harness(); await h.run(); let reads = 0; const candidate = { rooms: [room()] };
  h.deps.readOperation = async () => ++reads === 1 ? candidate : { rooms: [] };
  await h.run(); assert.equal(h.sent.length, 0);
});
test('multiple simultaneous arrivals use one notification per device and invalid subscriptions are removed', async () => {
  const h = harness(); await h.run(); h.set({ rooms: [room(), room({ id: 'q2' })] }); await h.run();
  assert.equal(h.sent.length, 2); assert.match(h.sent[0].payload.title, /2 novidades/);
  h.set({ rooms: [room({ id: 'q3' })] }); h.deps.deliver = async () => { throw { statusCode: 410 }; }; await h.run(); assert.equal(h.removed.length, 2);
});
