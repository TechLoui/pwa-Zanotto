// node --experimental-vm-modules --no-warnings --test frontend/test/room-service-sound.test.mjs
// Audio/media and storage are synthetic; every request except the supplied MP3 fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
const source = await fs.readFile(new URL('../public/assets/js/room-service-sound.js', import.meta.url), 'utf8');
const deferred = () => { let resolve; const promise = new Promise(next => resolve = next); return { promise, resolve }; };
const flush = () => new Promise(resolve => setImmediate(resolve));
const request = (id, extra = {}) => ({ id, status: 'aguardando_aceite', podeAceitar: true, ...extra });
function locks() {
  const queues = new Map();
  return { request(name, callback) { const next = (queues.get(name) || Promise.resolve()).then(callback); queues.set(name, next.catch(() => {})); return next; } };
}
async function harness({ store = new Map(), webLocks = locks(), role = 'camareira', usuarioId = 'maid-one', empresaId = 'casa-one', storageWritesFail = false } = {}) {
  const document = new EventTarget(), window = new EventTarget(), navigator = { onLine: true, locks: webLocks };
  document.hidden = false;
  const state = { contexts: [], plays: [], fetches: [], blocked: [], blockResume: false, failFetch: false, fetchGate: null, decodes: 0 };
  class AudioContext {
    constructor() { this.state = 'suspended'; this.destination = {}; state.contexts.push(this); }
    async resume() { if (state.blockResume) throw new Error('NotAllowedError'); this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
    async decodeAudioData() { state.decodes++; return { decoded: true }; }
    createBufferSource() { const node = { stopped: false, connect() {}, disconnect() {}, start() { state.plays.push(node); }, stop() { node.stopped = true; } }; return node; }
  }
  window.AudioContext = AudioContext;
  const context = vm.createContext({ window, document, navigator, Date, AbortController, setTimeout, clearTimeout, localStorage: { getItem: key => store.get(key) ?? null, setItem: (key, value) => { if (storageWritesFail) throw new Error('Quota exceeded'); store.set(key, value); } },
    fetch: async (url, options) => { assert.equal(url, '/assets/audio/room-service-bell.mp3'); assert.equal(options.credentials, 'same-origin'); state.fetches.push(url); if (state.fetchGate) await state.fetchGate.promise; if (state.failFetch) throw new Error('Offline media'); return { ok: true, arrayBuffer: async () => new ArrayBuffer(8) }; },
  });
  const module = new vm.SourceTextModule(source, { context }); await module.link(() => { throw new Error('Unexpected dependency'); }); await module.evaluate();
  const sound = module.namespace.createRoomServiceSound({ usuarioId, empresaId, role, soundUrl: '/assets/audio/room-service-bell.mp3', onBlocked: value => state.blocked.push(value) });
  return { sound, state, store, document, window, navigator, saved: () => JSON.parse([...store.values()][0]) };
}

await test('primeira fila é silenciosa; novos IDs elegíveis tocam uma vez por lote e reutilizam MP3', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([request('old')]); await h.sound.unlock();
  assert.equal(h.state.plays.length, 0); assert.equal(h.state.fetches.length, 0);
  await h.sound.observe([request('old'), request('new-one'), request('new-two')]);
  assert.equal(h.state.plays.length, 1); assert.equal(h.state.fetches.length, 1);
  await h.sound.observe([request('new-one'), request('new-two')]); await h.sound.observe([request('new-one'), request('new-three')]);
  assert.equal(h.state.plays.length, 2); assert.equal(h.state.fetches.length, 1); assert.equal(h.state.decodes, 1);
  h.sound.destroy();
});

await test('não toca pedidos aceitos, não liberados ou IDs inválidos; gestão pode receber sem podeAceitar', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock();
  await h.sound.observe([request('owned', { status: 'aceito' }), request('future', { podeAceitar: false }), request('bad/id')]); assert.equal(h.state.plays.length, 0); h.sound.destroy();
  const manager = await harness({ role: 'gestor' }); manager.sound.resume(); await manager.sound.observe([]); await manager.sound.unlock();
  await manager.sound.observe([{ id: 'manager-new', status: 'aguardando_aceite' }]); assert.equal(manager.state.plays.length, 1); manager.sound.destroy();
});

await test('pendência bloqueada sobrevive à recarga e só é consumida após gesto, sem repetir em outra aba', async () => {
  const store = new Map(), webLocks = locks(), first = await harness({ store, webLocks }); first.sound.resume(); await first.sound.observe([]); await first.sound.observe([request('one')]);
  assert.deepEqual(first.state.blocked, [true]); assert.deepEqual(first.saved().pending, ['one']);
  const second = await harness({ store, webLocks }); second.sound.resume(); await second.sound.observe([request('one')]); await second.sound.unlock();
  assert.equal(second.state.plays.length, 1); assert.deepEqual(second.saved().pending, []);
  await first.sound.unlock(); assert.equal(first.state.plays.length, 0);
  const reload = await harness({ store, webLocks }); reload.sound.resume(); await reload.sound.unlock(); await reload.sound.observe([request('one')]); assert.equal(reload.state.plays.length, 0);
  first.sound.destroy(); second.sound.destroy(); reload.sound.destroy();
});

await test('senhas e perfis não entram no armazenamento, que é isolado por usuário, propriedade e perfil', async () => {
  const store = new Map();
  for (const options of [{}, { usuarioId: 'another-maid' }, { empresaId: 'another-house' }, { role: 'super_admin' }]) {
    const h = await harness({ store, ...options }); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock(); await h.sound.observe([request('same-id', { quartoNumero: 'private-room', observacao: 'private-note' })]); assert.equal(h.state.plays.length, 1); h.sound.destroy();
  }
  assert.equal(store.size, 4); assert.ok([...store.values()].every(value => !/private-room|private-note|senha|token|email/.test(value)));
});

await test('permissão de áudio negada mantém o pedido para nova tentativa explícita', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([]); await h.sound.observe([request('pending')]); h.state.blockResume = true;
  assert.equal(await h.sound.unlock(), false); assert.equal(h.state.fetches.length, 0); assert.deepEqual(h.saved().pending, ['pending']);
  h.state.blockResume = false; await h.sound.unlock(); assert.equal(h.state.plays.length, 1); assert.deepEqual(h.saved().pending, []); h.sound.destroy();
});

await test('falha de mídia não cria repetição automática; gesto explícito permite recuperar o arquivo', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock(); h.state.failFetch = true;
  await h.sound.observe([request('pending')]); await h.sound.observe([request('pending')]); assert.equal(h.state.fetches.length, 1); assert.equal(h.state.plays.length, 0);
  h.state.failFetch = false; await h.sound.unlock(); assert.equal(h.state.fetches.length, 2); assert.equal(h.state.plays.length, 1); h.sound.destroy();
});

await test('ocultar/suspender descarta snapshots antigos e espera nova fila antes de tocar novamente', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock(); await h.sound.observe([request('one')]);
  assert.equal(h.state.plays.length, 1); h.document.hidden = true; h.document.dispatchEvent(new Event('visibilitychange'));
  assert.equal(h.state.plays[0].stopped, true); await h.sound.observe([request('stale')]); assert.equal(h.saved().seen.some(pair => pair[0] === 'stale'), false);
  h.document.hidden = false; h.sound.resume(); await flush(); assert.equal(h.state.plays.length, 1);
  await h.sound.observe([request('new-after-resume')]); assert.equal(h.state.plays.length, 2); h.sound.destroy();
});

await test('mídia tardia não toca depois da suspensão; pedido que deixou a fila não é repetido ao voltar', async () => {
  const h = await harness(); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock(); h.state.fetchGate = deferred();
  const pending = h.sound.observe([request('one')]); await flush(); assert.equal(h.state.fetches.length, 1); h.sound.suspend(); h.state.fetchGate.resolve(); await pending; assert.equal(h.state.plays.length, 0);
  h.sound.resume(); await h.sound.observe([request('one', { status: 'aceito' })]); assert.equal(h.state.plays.length, 0); assert.deepEqual(h.saved().pending, []); h.sound.destroy();
});

await test('Web Locks serializa duas abas e emite somente um toque por lote compartilhado', async () => {
  const store = new Map(), webLocks = locks(), a = await harness({ store, webLocks }), b = await harness({ store, webLocks });
  a.sound.resume(); b.sound.resume(); await a.sound.observe([]); await b.sound.observe([]); await a.sound.unlock(); await b.sound.unlock();
  await Promise.all([a.sound.observe([request('simultaneous')]), b.sound.observe([request('simultaneous')])]);
  assert.equal(a.state.plays.length + b.state.plays.length, 1); a.sound.destroy(); b.sound.destroy();
});

await test('armazenamento fica limitado e fallback sem Web Locks mantém a deduplicação sequencial', async () => {
  const h = await harness({ webLocks: null }); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock();
  const many = Array.from({ length: 700 }, (_, i) => request('request-' + i)); await h.sound.observe(many); assert.equal(h.saved().seen.length, 512); assert.equal(h.state.plays.length, 1);
  await h.sound.observe(many.slice(-512)); assert.equal(h.state.plays.length, 1); h.sound.destroy();
});

await test('quota de armazenamento preserva baseline e IDs na memória da página', async () => {
  const h = await harness({ storageWritesFail: true }); h.sound.resume(); await h.sound.observe([]); await h.sound.unlock();
  await h.sound.observe([request('one')]); assert.equal(h.state.plays.length, 1); assert.equal(h.store.size, 0);
  await h.sound.observe([request('one')]); assert.equal(h.state.plays.length, 1); h.sound.destroy();
});
