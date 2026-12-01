import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { createWebSessionManager } from '../src/services/whatsapp/web-session.js';

const flush = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
function fixture(options = {}) {
  let time = 1_000;
  let next = 0;
  const scheduled = new Map(), configs = new Map(), saved = new Map(), sockets = [], stores = [], sends = [], holds = new Map();
  const calls = { acquire: 0, renew: 0, release: 0, clear: 0, logout: 0, end: 0 };
  const controls = { renew: true, acquire: true, failMetadata: false };
  const timers = {
    setTimeout(fn, ms) { const id = ++next; scheduled.set(id, { fn, at: time + ms }); return id; },
    clearTimeout(id) { scheduled.delete(id); },
  };
  const same = (a, b) => a?.ownerId === b.ownerId && a.generation === b.generation;
  const lease = {
    async acquire(id, owner) { calls.acquire++; if (!controls.acquire || holds.has(id) && !same(holds.get(id), owner)) return false; holds.set(id, owner); return true; },
    async renew(id, owner) { calls.renew++; return controls.renew && same(holds.get(id), owner); },
    async release(id, owner) { calls.release++; if (same(holds.get(id), owner)) holds.delete(id); },
  };
  const manager = createWebSessionManager({
    now: () => time, timers, ownerId: 'fixture-runtime', lease,
    readConfig: async id => structuredClone(configs.get(id) || {}),
    writeConfig: async (id, patch) => {
      if (controls.failMetadata && patch.ultimoResultado) throw new Error('private firestore failure');
      configs.set(id, { ...configs.get(id), ...structuredClone(patch) });
    },
    createAuthStore: async id => {
      let closed = false;
      const store = {
        state: { creds: structuredClone(saved.get(id) || { registered: Boolean(options.registered) }), keys: {} },
        async saveCreds() { if (!closed) saved.set(id, structuredClone(store.state.creds)); },
        async close() { closed = true; },
        async clear() { calls.clear++; closed = true; saved.delete(id); },
      };
      stores.push(store); return store;
    },
    qrToDataURL: async value => `data:image/png;base64,${Buffer.from(value).toString('base64')}`,
    createSocket: async settings => {
      const socket = { ev: new EventEmitter(), settings, user: { id: '5511987654321:2@s.whatsapp.net', name: 'Perfil fixture' },
        async sendMessage(jid, body) { sends.push({ jid, body, at: time }); return { key: { id: `fixture-${sends.length}` } }; },
        async logout() { calls.logout++; }, end() { calls.end++; },
      };
      sockets.push(socket); return socket;
    },
    ...options.overrides,
  });
  async function advance(ms) {
    const target = time + ms;
    for (;;) {
      const due = [...scheduled].filter(([, task]) => task.at <= target).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      time = due[1].at; scheduled.delete(due[0]); await due[1].fn(); await flush();
    }
    time = target; await flush();
  }
  async function emit(socket, update) { socket.ev.emit('connection.update', update); await flush(); }
  async function open(socket = sockets.at(-1)) { socket.settings.auth.creds.registered = true; await emit(socket, { connection: 'open' }); }
  const close = socket => emit(socket, { connection: 'close', lastDisconnect: { error: { output: { statusCode: 408 } } } });
  return { manager, configs, saved, sockets, stores, sends, calls, controls, holds, scheduled, advance, emit, open, close };
}

test('GET é passivo, mascara credenciais antigas e conexão concorrente usa um socket', async () => {
  const f = fixture();
  f.configs.set('a', { tokenEnc: 'secret', urlEnc: 'secret-path' });
  const initial = await f.manager.obter('a');
  assert.equal(initial.status, 'desconectado'); assert.equal(initial.driver, 'web');
  assert.equal(f.sockets.length, 0); assert.equal(f.calls.acquire, 0);
  assert.ok(!JSON.stringify(initial).includes('secret'));
  await Promise.all(Array.from({ length: 10 }, () => f.manager.conectar('a')));
  assert.equal(f.sockets.length, 1); assert.equal(f.calls.acquire, 1);
  const settings = f.sockets[0].settings;
  assert.equal(settings.syncFullHistory, false); assert.equal(settings.shouldSyncHistoryMessage({}), false);
  assert.equal(settings.markOnlineOnConnect, false); assert.equal(settings.qrTimeout, 60_000);
  assert.equal(f.sockets[0].ev.listenerCount('messages.upsert'), 0);
  await f.manager.shutdown();
});

test('QR fica apenas em memória, expira individualmente e open remove a imagem', async () => {
  const f = fixture(); await f.manager.conectar('a');
  await f.emit(f.sockets[0], { qr: 'secret-qr-payload' });
  const state = await f.manager.obter('a');
  assert.equal(state.status, 'aguardando_qr'); assert.match(state.qrDataUrl, /^data:image\/png;base64,/);
  assert.equal(new Date(state.qrExpiraEm).getTime(), 61_000);
  assert.ok(!JSON.stringify([...f.configs.values()]).includes('secret-qr-payload'));
  await f.advance(60_001); assert.equal((await f.manager.obter('a')).qrDataUrl, null);
  await f.open();
  const connected = await f.manager.obter('a');
  assert.equal(connected.status, 'conectado'); assert.equal(connected.qrDataUrl, null);
  assert.equal(connected.numero, '5511987654321'); assert.equal(connected.nomePerfil, 'Perfil fixture');
  await f.manager.shutdown();
});

test('pareamento expira em três minutos sem reconectar automaticamente', async () => {
  const f = fixture(); await f.manager.conectar('a'); await f.emit(f.sockets[0], { qr: 'qr' });
  await f.advance(180_001);
  const result = await f.manager.obter('a');
  assert.equal(result.status, 'desconectado'); assert.equal(result.sessionEnabled, false); assert.equal(result.ativo, false);
  assert.equal(result.qrDataUrl, null); assert.equal(f.calls.clear, 1);
  await f.advance(300_000); assert.equal(f.sockets.length, 1);
});

test('falha transitória tem somente três retentativas espaçadas', async () => {
  const f = fixture({ registered: true }); await f.manager.conectar('a');
  await f.close(f.sockets[0]); await f.advance(4_999); assert.equal(f.sockets.length, 1);
  await f.advance(1); assert.equal(f.sockets.length, 2);
  await f.close(f.sockets[1]); await f.advance(14_999); assert.equal(f.sockets.length, 2);
  await f.advance(1); assert.equal(f.sockets.length, 3);
  await f.close(f.sockets[2]); await f.advance(29_999); assert.equal(f.sockets.length, 3);
  await f.advance(1); assert.equal(f.sockets.length, 4);
  await f.close(f.sockets[3]); assert.equal((await f.manager.obter('a')).status, 'erro');
  await f.advance(300_000); assert.equal(f.sockets.length, 4); assert.equal(f.calls.clear, 0);
});

test('logout e badSession limpam auth e não geram loops ou callbacks tardios', async () => {
  for (const code of [401, 500]) {
    const f = fixture({ registered: true }); await f.manager.conectar('a');
    const socket = f.sockets[0];
    await f.emit(socket, { connection: 'close', lastDisconnect: { error: { output: { statusCode: code } } } });
    socket.ev.emit('creds.update', {}); await f.emit(socket, { qr: 'late-secret' });
    await f.advance(300_000);
    assert.equal(f.calls.clear, 1); assert.equal(f.sockets.length, 1);
    assert.equal((await f.manager.obter('a')).sessionEnabled, false);
  }
});

test('conexão anteriormente estável não reinicia o limite a cada falha subsequente', async () => {
  const f = fixture({ registered: true }); await f.manager.conectar('a'); await f.open(); await f.advance(60_000);
  await f.close(f.sockets[0]); await f.advance(5_000);
  await f.close(f.sockets[1]); await f.advance(15_000);
  await f.close(f.sockets[2]); await f.advance(30_000);
  await f.close(f.sockets[3]);
  assert.equal((await f.manager.obter('a')).status, 'erro');
  await f.advance(300_000); assert.equal(f.sockets.length, 4);
});

test('duas propriedades são isoladas e disconnect faz logout apenas da escolhida', async () => {
  const f = fixture(); await Promise.all(['a', 'b'].map(id => f.manager.conectar(id)));
  await f.open(f.sockets[0]); await f.open(f.sockets[1]);
  await f.manager.desconectar('a');
  assert.equal(f.calls.logout, 1); assert.equal(f.calls.clear, 1);
  assert.equal((await f.manager.obter('a')).ativo, false); assert.equal((await f.manager.obter('b')).status, 'conectado');
  await f.manager.shutdown();
});

test('perder lease encerra socket sem apagar credenciais ou sair da conta', async () => {
  const f = fixture({ registered: true }); await f.manager.conectar('a'); await f.open();
  f.controls.renew = false; await f.advance(40_000);
  assert.equal((await f.manager.obter('a')).status, 'ocupado');
  assert.equal(f.calls.clear, 0); assert.equal(f.calls.logout, 0); assert.equal(f.calls.end, 1);
  assert.equal(f.saved.get('a').registered, true);
});

test('disconnect com acquire pendente negado nunca apaga auth de outra instância', async () => {
  let resolveAcquire;
  let attempts = 0;
  const f = fixture({ overrides: { lease: {
    acquire: () => ++attempts === 1 ? new Promise(resolve => { resolveAcquire = resolve; }) : Promise.resolve(false),
    renew: async () => false, release: async () => {},
  } } });
  const connecting = f.manager.conectar('a'); await flush();
  const disconnecting = f.manager.desconectar('a'); await flush();
  assert.equal(f.calls.clear, 0); resolveAcquire(false);
  await Promise.all([connecting, disconnecting]);
  assert.equal(f.calls.clear, 0); assert.equal(f.sockets.length, 0);
  assert.equal((await f.manager.obter('a')).status, 'ocupado');
});

test('disconnect revalida lease antes de logout ou clear destrutivo', async () => {
  const f = fixture(); await f.manager.conectar('a'); await f.open();
  f.controls.renew = false; await f.manager.desconectar('a');
  assert.equal(f.calls.clear, 0); assert.equal(f.calls.logout, 0);
  assert.equal((await f.manager.obter('a')).sessionEnabled, true);
});

test('comandos conectar/desconectar simultâneos preservam intenção final e limpeza da sessão', async () => {
  const f = fixture();
  await Promise.all([f.manager.conectar('a'), f.manager.desconectar('a')]);
  assert.equal(f.sockets.length, 1);
  assert.equal((await f.manager.obter('a')).sessionEnabled, false);
  await f.manager.conectar('a'); await f.open();
  const results = await Promise.all(Array.from({ length: 3 }, () => f.manager.desconectar('a')));
  results.forEach(result => { assert.equal(result.status, 'desconectado'); assert.equal(result.sessionEnabled, false); assert.equal(result.ativo, false); });
  assert.equal(f.holds.size, 0); assert.equal(f.calls.logout, 1);
});

test('QR renderizado tardiamente não reaparece depois de disconnect', async () => {
  let resolveQr;
  const f = fixture({ overrides: { qrToDataURL: () => new Promise(resolve => { resolveQr = resolve; }) } });
  await f.manager.conectar('a'); f.sockets[0].ev.emit('connection.update', { qr: 'late-qr' }); await flush();
  await f.manager.desconectar('a'); resolveQr('data:image/png;base64,late'); await flush();
  assert.equal((await f.manager.obter('a')).qrDataUrl, null);
});

test('disconnect durante save de queda transitória aguarda a mesma fila antes de apagar auth', async () => {
  let resolveSave, creates = 0, clears = 0, saved = false;
  const pending = new Promise(resolve => { resolveSave = resolve; });
  const f = fixture({ overrides: { createAuthStore: async () => {
    creates++;
    return { state: { creds: { registered: true }, keys: {} },
      saveCreds: () => pending.then(() => { saved = true; }),
      close: () => pending,
      clear: async () => { await pending; saved = false; clears++; },
    };
  } } });
  await f.manager.conectar('a');
  await f.close(f.sockets[0]);
  let finished = false;
  const disconnecting = f.manager.desconectar('a').then(() => { finished = true; });
  await flush(); assert.equal(finished, false); assert.equal(clears, 0);
  resolveSave(); await disconnecting; await flush();
  assert.equal(creates, 1); assert.equal(clears, 1); assert.equal(saved, false);
  assert.equal((await f.manager.obter('a')).sessionEnabled, false);
});

test('envio é sequencial, espaçado, normalizado e confirmação não depende do metadado', async () => {
  const f = fixture(); await f.manager.conectar('a'); await f.open();
  f.controls.failMetadata = true;
  assert.deepEqual(await f.manager.enviar('a', '(11) 99999-9999', 'Arrumação 101'), { enviado: true, aceito: true });
  const queued = f.manager.enviar('a', '11999999999', 'Limpeza 102'); await flush();
  assert.equal(f.sends.length, 1); await f.advance(2_000); assert.equal((await queued).enviado, true);
  assert.equal(f.sends.length, 2); assert.equal(f.sends[0].jid, '5511999999999@s.whatsapp.net');
  assert.equal(f.sends[1].at - f.sends[0].at, 2_000);
  await f.manager.salvar('a', { ativo: false });
  assert.equal((await f.manager.enviar('a', '11999999999', 'Pausado')).enviado, false); assert.equal(f.sends.length, 2);
  await f.manager.shutdown();
});

test('teste tem intervalo por tenant e não envia quando desconectado', async () => {
  const f = fixture();
  assert.equal((await f.manager.testar('a', '11999999999')).enviado, false);
  await assert.rejects(f.manager.testar('a', '11999999999'), error => error.status === 429);
  assert.equal((await f.manager.testar('b', '11999999999')).enviado, false);
  await f.advance(30_000); assert.equal((await f.manager.testar('a', '11999999999')).enviado, false);
  assert.equal(f.sockets.length, 0);
});

test('renew antigo concluído depois de desconectar não envia mensagem pelo socket anterior', async () => {
  let renewCount = 0, resolveRenew;
  const f = fixture({ overrides: { lease: {
    acquire: async () => true, release: async () => {},
    renew: () => ++renewCount === 2 ? new Promise(resolve => { resolveRenew = resolve; }) : Promise.resolve(true),
  } } });
  await f.manager.conectar('a'); await f.open();
  const sending = f.manager.enviar('a', '11999999999', 'Não enviar após logout'); await flush();
  await f.manager.desconectar('a'); resolveRenew(true);
  assert.equal((await sending).enviado, false); assert.equal(f.sends.length, 0);
});

test('restore ocupado retenta uma vez após TTL; shutdown preserva conta e cancela timers', async () => {
  const f = fixture({ registered: true }); f.configs.set('a', { driver: 'web', sessionEnabled: true });
  f.controls.acquire = false; await f.manager.conectar('a', { restoring: true });
  assert.equal((await f.manager.obter('a')).status, 'ocupado');
  f.controls.acquire = true; await f.advance(125_000); assert.equal(f.sockets.length, 1);
  await f.open(); await f.manager.shutdown();
  assert.equal(f.calls.clear, 0); assert.equal(f.calls.logout, 0); assert.equal(f.holds.size, 0);
  assert.equal(f.configs.get('a').sessionEnabled, true); assert.equal(f.scheduled.size, 0);
});

test('nenhum evento inicial termina a espera com erro limitado sem apagar conta ou preferência', async () => {
  for (const registered of [false, true]) {
    const f = fixture({ registered }); f.configs.set('a', { ativo: true });
    await f.manager.conectar('a');
    await f.advance(30_001);
    const result = await f.manager.obter('a');
    assert.equal(result.status, 'erro'); assert.equal(result.diagnostico.etapa, 'tempo_esgotado');
    assert.equal(result.ativo, true); assert.equal(result.sessionEnabled, true);
    assert.equal(f.calls.clear, 0); assert.equal(f.calls.logout, 0); assert.equal(f.calls.end, 1);
    assert.equal(f.holds.size, 0); assert.equal(f.scheduled.size, 0);
    await f.manager.shutdown();
  }
});

test('QR ou conexão inicial confirmados cancelam o watchdog sem alterar o pareamento existente', async () => {
  const qr = fixture(); await qr.manager.conectar('a'); await qr.emit(qr.sockets[0], { qr: 'fixture-qr' });
  await qr.advance(30_001); assert.equal((await qr.manager.obter('a')).status, 'aguardando_qr'); await qr.manager.shutdown();
  const connected = fixture({ registered: true }); await connected.manager.conectar('a'); await connected.open();
  await connected.advance(90_000); assert.equal((await connected.manager.obter('a')).status, 'conectado'); await connected.manager.shutdown();
});

test('auth store atrasado expira a preparação e é fechado ao chegar sem tocar a tentativa nova', async () => {
  let releaseStore, creates = 0, lateClosed = 0;
  const lateStore = { state: { creds: { registered: true }, keys: {} }, close: async () => { lateClosed++; } };
  const f = fixture({ overrides: { createAuthStore: async () => ++creates === 1 ? new Promise(resolve => { releaseStore = resolve; })
    : { state: { creds: { registered: false }, keys: {} }, close: async () => {} } } });
  f.configs.set('a', { ativo: true });
  const initial = f.manager.conectar('a'); await flush();
  assert.equal((await f.manager.obter('a')).diagnostico.etapa, 'preparando_acesso');
  await f.advance(20_001); assert.equal((await initial).status, 'erro');
  assert.equal(f.holds.size, 0); assert.equal(f.calls.clear, 0);
  await f.manager.conectar('a'); assert.equal(f.sockets.length, 1);
  releaseStore(lateStore); await flush();
  assert.equal(lateClosed, 1); assert.equal(f.sockets.length, 1); assert.equal(f.holds.size, 1);
  assert.equal((await f.manager.obter('a')).status, 'conectando'); assert.equal((await f.manager.obter('a')).ativo, true);
  await f.manager.shutdown();
});

test('socket factory atrasada recebe aborto e o socket tardio é encerrado sem afetar a reconexão', async () => {
  let releaseSocket, attempts = 0, firstSignal, lateEnds = 0, currentEnds = 0;
  const late = { ev: new EventEmitter(), end() { lateEnds++; } };
  const current = { ev: new EventEmitter(), end() { currentEnds++; } };
  const f = fixture({ registered: true, overrides: { createSocket: async options => {
    if (++attempts === 1) { firstSignal = options.signal; return new Promise(resolve => { releaseSocket = resolve; }); }
    return current;
  } } });
  f.configs.set('a', { ativo: true });
  const initial = f.manager.conectar('a'); await flush(); await f.advance(20_001);
  assert.equal((await initial).status, 'erro'); assert.equal(firstSignal.aborted, true); assert.equal(f.calls.clear, 0);
  await f.manager.conectar('a'); releaseSocket(late); await flush();
  assert.equal(lateEnds, 1); assert.equal(currentEnds, 0); assert.equal(f.calls.acquire, 2); assert.equal(f.holds.size, 1);
  assert.equal((await f.manager.obter('a')).status, 'conectando');
  await f.manager.shutdown(); assert.equal(currentEnds, 1);
});

test('tentativa que expirou aguarda a fila do auth store fechar antes de iniciar outro socket', async () => {
  let releaseClose, creates = 0, sockets = 0;
  const closing = new Promise(resolve => { releaseClose = resolve; });
  const f = fixture({ overrides: {
    createAuthStore: async () => {
      const first = ++creates === 1;
      return { state: { creds: { registered: true }, keys: {} }, close: () => first ? closing : Promise.resolve() };
    },
    createSocket: async () => { sockets++; return sockets === 1 ? new Promise(() => {}) : { ev: new EventEmitter(), end() {} }; },
  } });
  const initial = f.manager.conectar('a'); await flush(); await f.advance(20_001);
  assert.equal((await f.manager.obter('a')).status, 'erro');
  const retry = f.manager.conectar('a'); await flush(); assert.equal(creates, 1); assert.equal(sockets, 1);
  releaseClose(); await initial; await retry;
  assert.equal(creates, 2); assert.equal(sockets, 2); assert.equal(f.calls.clear, 0);
  await f.manager.shutdown();
});

test('lease que chega após expiração é liberado com a identidade antiga e não cria socket', async () => {
  let releaseAcquire, acquired = 0, released = 0;
  const f = fixture({ overrides: { lease: {
    acquire: async () => ++acquired === 1 ? new Promise(resolve => { releaseAcquire = resolve; }) : false,
    renew: async () => true, release: async () => { released++; },
  } } });
  const initial = f.manager.conectar('a'); await flush(); await f.advance(20_001);
  assert.equal((await initial).status, 'erro');
  assert.equal((await f.manager.conectar('a')).status, 'ocupado');
  releaseAcquire(true); await flush(); assert.equal(released, 1); assert.equal(f.sockets.length, 0);
  assert.equal((await f.manager.obter('a')).status, 'ocupado'); await f.manager.shutdown();
});

test('diagnóstico expõe somente etapa e código numérico, sem payload ou texto privado do SDK', async () => {
  const f = fixture(); await f.manager.conectar('a');
  await f.emit(f.sockets[0], { connection: 'close', lastDisconnect: { error: { output: { statusCode: 405 }, message: 'PRIVATE_SDK_PAYLOAD' } } });
  const { diagnostico } = await f.manager.obter('a');
  assert.deepEqual(Object.keys(diagnostico).sort(), ['atualizadoEm', 'codigoDesconexao', 'etapa']);
  assert.equal(diagnostico.etapa, 'reconectando'); assert.equal(diagnostico.codigoDesconexao, 405);
  assert.equal(Number.isFinite(Date.parse(diagnostico.atualizadoEm)), true); assert(!JSON.stringify(diagnostico).includes('PRIVATE'));
  await f.manager.shutdown();
});
