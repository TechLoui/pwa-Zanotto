import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createOperationEventHub, operationSnapshotFingerprint, OPERATION_WATCHES } from '../src/services/operationEvents.service.js';

const snapshot = records => ({ docs: records.map(([id, data]) => ({ id, data: () => data })) });
const document = (data, exists = true) => ({ id: 'proximos_checkins', exists, data: () => data });
test('management authorization changes invalidate the shared room queue', () => {
  const work = { status: 'pendente', servicoId: 'limpeza', origem: 'manual', solicitadoPor: 'manager' };
  assert.notEqual(operationSnapshotFingerprint('limpezas', snapshot([['work', work]])),
    operationSnapshotFingerprint('limpezas', snapshot([['work', { ...work, autorizadaDuranteHospedagem: true }]])));
});
function harness(options = {}) {
  const watchers = [], timers = new Map(), starts = [], stops = []; let now = 10000, timerId = 0;
  const hub = createOperationEventHub({ revisionPrefix: 'unit', now: () => now,
    setTimer: (callback, delay) => { const id = ++timerId; timers.set(id, { at: now + delay, callback }); return id; },
    clearTimer: id => timers.delete(id), onStart: tenant => starts.push(tenant), onStop: tenant => stops.push(tenant),
    watch: (tenant, collection, callbacks) => { const record = { tenant, collection, ...callbacks, closed: false }; watchers.push(record); return () => { record.closed = true; }; },
    ...options,
  });
  const publish = (tenant, collection, records = []) => watchers.filter(item => item.tenant === tenant && item.collection === collection && !item.closed).forEach(item => item.onSnapshot(['proximos_checkins', 'ocupacao_atual'].includes(collection) ? document(records, records !== null) : snapshot(records)));
  const initial = tenant => OPERATION_WATCHES.forEach(collection => publish(tenant, collection, ['proximos_checkins', 'ocupacao_atual'].includes(collection) ? null : []));
  const tick = milliseconds => { now += milliseconds; let next; while ((next = [...timers].filter(([, timer]) => timer.at <= now).sort((a, b) => a[1].at - b[1].at)[0])) { timers.delete(next[0]); next[1].callback(); } };
  return { hub, watchers, timers, starts, stops, publish, initial, tick };
}
test('one shared seven-watch set per tenant, with a ready barrier instead of initial invalidations', () => {
  const h = harness(), events = [], ready = [];
  const a = h.hub.subscribe('casa-a', { onEvent: value => events.push(value), onReady: value => ready.push(value) });
  const b = h.hub.subscribe('casa-a', { onEvent: value => events.push(value), onReady: value => ready.push(value) });
  assert.equal(h.watchers.length, OPERATION_WATCHES.length); assert.deepEqual(h.starts, ['casa-a']);
  for (const collection of OPERATION_WATCHES.slice(0, 5)) h.publish('casa-a', collection);
  assert.equal(ready.length, 0);
  h.publish('casa-a', 'ocupacao_atual', null); h.publish('casa-a', 'cancelamentos_direcionados', []); h.tick(250);
  assert.equal(ready.length, 2); assert.equal(ready[0].revision, ready[1].revision); assert.deepEqual(events, []);
  a(); assert.deepEqual(h.stops, []); b(); assert.deepEqual(h.stops, ['casa-a']);
  assert.equal(h.watchers.filter(watcher => watcher.closed).length, 0);
  h.tick(10000); assert.equal(h.watchers.filter(watcher => watcher.closed).length, OPERATION_WATCHES.length); assert.deepEqual(h.hub.stats(), { tenants: 0, subscribers: 0, watchers: 0 });
});
test('meaningful updates are combined for all subscribers and tenant/private payloads never cross streams', () => {
  const h = harness(), eventsA = [], eventsB = [];
  h.hub.subscribe('casa-a', { onEvent: value => eventsA.push(value) }); h.hub.subscribe('casa-b', { onEvent: value => eventsB.push(value) });
  h.initial('casa-a'); h.initial('casa-b');
  h.publish('casa-a', 'quartos', [['secret-room-id', { numero: '23', statusLimpeza: 'sujo', nomeHospede: 'Private guest', qrToken: 'never-send' }]]);
  h.publish('casa-a', 'limpezas', [['job', { status: 'pendente', camareiraId: 'private-user' }]]);
  h.tick(249); assert.equal(eventsA.length, 0); h.tick(1);
  assert.equal(eventsA.length, 1); assert.deepEqual(eventsA[0].collections, ['quartos', 'limpezas']); assert.deepEqual(Object.keys(eventsA[0]).sort(), ['collections', 'revision']);
  assert.equal(/Private|never-send|private-user|secret-room-id/.test(JSON.stringify(eventsA)), false); assert.deepEqual(eventsB, []);
  h.hub.close(); assert.equal(h.watchers.every(watcher => watcher.closed), true); assert.equal(h.timers.size, 0);
});
test('mirror timestamps and property ordering do not cause reload loops, but active owners and photo IDs do', () => {
  const h = harness(), events = []; h.hub.subscribe('casa-a', { onEvent: value => events.push(value) });
  h.publish('casa-a', 'quartos', [['room', { statusLimpeza: 'sujo', numero: '2', sincronizadoEm: 1 }]]);
  for (const collection of OPERATION_WATCHES.slice(1)) h.publish('casa-a', collection, ['proximos_checkins', 'ocupacao_atual'].includes(collection) ? null : []);
  h.publish('casa-a', 'quartos', [['room', { numero: '2', sincronizadoEm: 999, artaxRaw: { arbitrary: 'changed' }, statusLimpeza: 'sujo' }]]);
  h.tick(250); assert.deepEqual(events, []);
  h.publish('casa-a', 'limpezas', [['job', { status: 'em_andamento', camareiraId: 'owner', fotos: [{ id: 'photo-1', path: 'private/path' }] }]]); h.tick(250);
  h.publish('casa-a', 'limpezas', [['job', { fotos: [{ path: 'changed/path', id: 'photo-1' }], camareiraId: 'owner', status: 'em_andamento', atualizadoEm: 100 }]]); h.tick(250);
  assert.equal(events.length, 1);
  h.publish('casa-a', 'limpezas', [['job', { status: 'em_andamento', camareiraId: 'other-owner', fotos: [{ id: 'photo-1' }, { id: 'photo-2' }] }]]); h.tick(250); assert.equal(events.length, 2);
  h.hub.close();
});
test('arrival freshness is meaningful, retries are not, and arrival updates invalidate the room order', () => {
  const h = harness(), events = []; h.hub.subscribe('casa-a', { onEvent: value => events.push(value) }); h.initial('casa-a');
  const base = { completa: true, inicio: '2026-12-01', fim: '2026-12-07', quartos: { r: { data: '2026-12-01' } }, atualizadoEm: new Date(1000) };
  h.publish('casa-a', 'proximos_checkins', base); h.tick(250); assert.deepEqual(events[0].collections, ['quartos', 'proximos_checkins']);
  h.publish('casa-a', 'proximos_checkins', { ...base, observadoEm: 999, tentativaEm: 999, proximaTentativaEm: 1000 }); h.tick(250); assert.equal(events.length, 1);
  h.publish('casa-a', 'proximos_checkins', { ...base, atualizadoEm: new Date(2000) }); h.tick(250); assert.equal(events.length, 2); h.hub.close();
});

test('occupancy status, failure and recovery invalidate rooms; healthy polling timestamps do not', () => {
  const h = harness(), events = []; h.hub.subscribe('casa-a', { onEvent: value => events.push(value) }); h.initial('casa-a');
  const base = { completa: true, dia: '2026-12-01', quartos: { r: { estado: 'livre', saidaPrevista: null } }, observadoEm: new Date(1000), atualizadoEm: new Date(1001) };
  h.publish('casa-a', 'ocupacao_atual', base); h.tick(250); assert.deepEqual(events[0].collections, ['quartos']);
  h.publish('casa-a', 'ocupacao_atual', { ...base, observadoEm: new Date(5000), atualizadoEm: new Date(5001), tentativaEm: 999, proximaTentativaEm: 1000 }); h.tick(250); assert.equal(events.length, 1);
  h.publish('casa-a', 'ocupacao_atual', { ...base, completa: false }); h.tick(250); assert.equal(events.length, 2);
  h.publish('casa-a', 'ocupacao_atual', { ...base, quartos: { r: { estado: 'ocupado', saidaPrevista: '2026-12-02' } } }); h.tick(250); assert.equal(events.length, 3);
  assert.equal(JSON.stringify(events).includes('ocupacao_atual'), false, 'no new public event enum or booking data'); h.hub.close();
});
test('disconnect stops presence immediately; reconnect during grace reuses watchers and learns offline revisions', async () => {
  const h = harness(), ready = [], events = [];
  const stop = h.hub.subscribe('casa-a', { onEvent: value => events.push(value), onReady: value => ready.push(value) }); h.initial('casa-a'); stop();
  h.publish('casa-a', 'quartos', [['room', { statusLimpeza: 'limpo' }]]); h.tick(5000);
  const stopAgain = h.hub.subscribe('casa-a', { onEvent: value => events.push(value), onReady: value => ready.push(value) }); await Promise.resolve();
  assert.equal(h.watchers.length, OPERATION_WATCHES.length); assert.equal(ready.length, 2); assert.notEqual(ready[0].revision, ready[1].revision); assert.deepEqual(events, []);
  assert.deepEqual(h.starts, ['casa-a', 'casa-a']); assert.deepEqual(h.stops, ['casa-a']);
  stopAgain(); stopAgain(); h.tick(10000); assert.equal(h.watchers.every(watcher => watcher.closed), true);
  const before = ready.at(-1).revision; h.hub.subscribe('casa-a', { onEvent() {}, onReady: value => ready.push(value) }); h.initial('casa-a');
  assert.equal(h.watchers.length, OPERATION_WATCHES.length * 2); assert.notEqual(ready.at(-1).revision, before); h.hub.close();
});
test('watcher failure releases every listener and emits only a generic error; reconnect can recover', () => {
  const h = harness(), errors = [];
  h.hub.subscribe('casa-a', { onEvent() {}, onError: error => errors.push(error) }); h.initial('casa-a');
  h.watchers[0].onError(Error('credentials and private details'));
  assert.equal(errors.length, 1); assert.equal(errors[0].code, 'OPERATION_STREAM_UNAVAILABLE'); assert.equal(errors[0].message.includes('private'), false);
  assert.equal(h.watchers.every(watcher => watcher.closed), true); assert.equal(h.timers.size, 0); assert.equal(h.hub.stats().tenants, 0);
  h.hub.subscribe('casa-a', { onEvent() {} }); assert.equal(h.watchers.length, OPERATION_WATCHES.length * 2); h.hub.close();
});
test('throwing or asynchronously rejected client callbacks do not break other subscribers or leak presence', async () => {
  const h = harness(), good = [], errors = [];
  h.hub.subscribe('casa-a', { onEvent: () => { throw Error('client gone'); }, onError: error => errors.push(error) });
  h.hub.subscribe('casa-a', { onEvent: value => good.push(value) }); h.initial('casa-a');
  h.publish('casa-a', 'quartos', [['r', { statusLimpeza: 'sujo' }]]); h.tick(250); assert.equal(good.length, 1); assert.equal(errors.length, 1); assert.equal(h.hub.stats().subscribers, 1);
  h.hub.subscribe('casa-a', { onEvent: async () => { throw Error('late rejection'); }, onError: () => { throw Error('error callback gone'); } });
  h.publish('casa-a', 'quartos', [['r', { statusLimpeza: 'limpo' }]]); h.tick(250); await Promise.resolve(); await Promise.resolve(); assert.equal(h.hub.stats().subscribers, 1);
  h.hub.configurePresence({ onStart: () => { throw Error('worker failure'); }, onStop: async () => { throw Error('stopped'); } });
  h.hub.close(); await Promise.resolve(); assert.equal(h.timers.size, 0);
});
test('stable fingerprints include document removals and ignore query order or hidden guest fields', () => {
  const first = snapshot([['a', { statusLimpeza: 'limpo', qrToken: 'first' }], ['b', { statusLimpeza: 'sujo' }]]);
  const reordered = snapshot([['b', { statusLimpeza: 'sujo' }], ['a', { qrToken: 'another', statusLimpeza: 'limpo' }]]);
  assert.equal(operationSnapshotFingerprint('quartos', first), operationSnapshotFingerprint('quartos', reordered));
  assert.notEqual(operationSnapshotFingerprint('quartos', first), operationSnapshotFingerprint('quartos', snapshot([])));
  assert.equal(operationSnapshotFingerprint('proximos_checkins', document(null, false)), operationSnapshotFingerprint('proximos_checkins', { docs: [] }));
});
test('tenant and callback validation occurs before any watchers are created', () => {
  const h = harness({ maxTenants: 1 });
  for (const tenant of ['', '../other', 'a/b', null, 3, 'a'.repeat(129)]) assert.throws(() => h.hub.subscribe(tenant, { onEvent() {} }), TypeError);
  assert.throws(() => h.hub.subscribe('casa-a', {}), TypeError); assert.equal(h.watchers.length, 0);
  h.hub.subscribe('casa-a', { onEvent() {} }); assert.throws(() => h.hub.subscribe('casa-b', { onEvent() {} }), /Limite/);
  assert.throws(() => h.hub.configurePresence(null), TypeError); h.hub.close();
});

test('directed review creation and resolution use only existing public invalidation names',()=>{
  const h=harness(),events=[];h.hub.subscribe('casa-a',{onEvent:value=>events.push(value)});h.initial('casa-a');
  h.publish('casa-a','cancelamentos_direcionados',[['review',{tipo:'limpeza',registroId:'job',status:'pendente',motivo:'Preciso de apoio'}]]);h.tick(250);
  assert.deepEqual(events[0].collections,['limpezas','demandas']);
  h.publish('casa-a','cancelamentos_direcionados',[]);h.tick(250);assert.equal(events.length,2);
  assert(!JSON.stringify(events).includes('Preciso'));assert(!JSON.stringify(events).includes('cancelamentos_direcionados'));h.hub.close();
});

test('changes during initial setup are covered by the ready barrier without an initial reload storm', () => {
  const h = harness(), events = [], ready = [];
  h.hub.subscribe('casa-a', { onEvent: value => events.push(value), onReady: value => ready.push(value) });
  h.publish('casa-a', 'quartos', [['r', { statusLimpeza: 'limpo' }]]);
  h.publish('casa-a', 'quartos', [['r', { statusLimpeza: 'sujo' }]]); h.tick(250); assert.deepEqual(events, []);
  for (const collection of OPERATION_WATCHES.slice(1)) h.publish('casa-a', collection, ['proximos_checkins', 'ocupacao_atual'].includes(collection) ? null : []);
  assert.equal(ready.length, 1); h.tick(250); assert.deepEqual(events, []);
  h.publish('casa-a', 'quartos', [['r', { statusLimpeza: 'em_limpeza' }]]); h.tick(250); assert.equal(events.length, 1); assert.notEqual(events[0].revision, ready[0].revision); h.hub.close();
});

test('a synchronous setup failure detaches already-created watchers and does not leak a returned late handle', () => {
  let stopped = 0, attempts = 0, errors = 0;
  const hub = createOperationEventHub({ watch(_tenant, _collection, handlers) {
    attempts++;
    if (attempts === 3) handlers.onError(Error('sync fixture'));
    return () => { stopped++; };
  } });
  hub.subscribe('casa-a', { onEvent() {}, onError: () => { errors++; } });
  assert.equal(attempts, 3); assert.equal(stopped, 3); assert.equal(errors, 1); assert.deepEqual(hub.stats(), { tenants: 0, subscribers: 0, watchers: 0 }); hub.close();
});

test('shutdown signals each open stream so HTTP owners can end sockets and heartbeat timers', () => {
  const h = harness(), errors = [];
  h.hub.subscribe('casa-a', { onEvent() {}, onError: error => errors.push(error.code) });
  h.hub.subscribe('casa-b', { onEvent() {}, onError: error => errors.push(error.code) });
  h.initial('casa-a'); h.initial('casa-b'); h.hub.close();
  assert.deepEqual(errors, ['OPERATION_STREAM_UNAVAILABLE', 'OPERATION_STREAM_UNAVAILABLE']);
  assert.equal(h.watchers.every(watcher => watcher.closed), true); assert.equal(h.timers.size, 0); h.hub.close(); assert.equal(errors.length, 2);
});
