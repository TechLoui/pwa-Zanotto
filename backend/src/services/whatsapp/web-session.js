import { randomUUID } from 'node:crypto';
import { badRequest, HttpError } from '../../utils/httpError.js';

export function normalizarTelefone(value) {
  if (typeof value !== 'string' || !/^[+\d\s().-]+$/.test(value)) return null;
  let digits = value.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return /^[1-9]\d{9,14}$/.test(digits) ? digits : null;
}

const PAIRING_MS = 180_000;
const RETRIES = [5_000, 15_000, 30_000];
const safeNumber = id => typeof id === 'string' ? id.split('@')[0].split(':')[0].replace(/\D/g, '').slice(0, 15) || null : null;
const timestamp = value => value?.toDate ? value.toDate().toISOString() : value || null;

/** No SDK/Firebase/network at import; all sockets, clocks and storage are injected. */
export function createWebSessionManager({ createSocket, createAuthStore, lease, qrToDataURL, readConfig, writeConfig,
  now = Date.now, timers = globalThis, ownerId = randomUUID(), heartbeatMs = 40_000, occupiedRetryMs = 125_000,
  setupTimeoutMs = 20_000, firstResponseTimeoutMs = 30_000,
  sendTimeoutMs = 15_000, messageIntervalMs = 2_000, maxQueue = 30,
  testMessage = async () => 'Casa Zanotto · Teste de conexão da plataforma de gestão.' } = {}) {
  const entries = new Map();
  let shuttingDown = false;
  const entry = id => {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw badRequest('Propriedade inválida');
    if (!entries.has(id)) entries.set(id, { id, generation: 0, status: 'desconectado', socket: null, store: null,
      qr: null, qrExpiry: null, retries: 0, pendingSends: 0, nextSendAt: 0, sendTail: Promise.resolve(), persistTail: Promise.resolve() });
    return entries.get(id);
  };
  const identity = (e, generation) => ({ ownerId, generation });
  const valid = (e, generation) => !shuttingDown && e.generation === generation;
  const live = (e, generation, socket) => valid(e, generation) && e.socket === socket;
  function stage(e, etapa) { e.stage = etapa; e.stageUpdatedAt = new Date(now()).toISOString(); }
  const schedule = (fn, ms) => { const handle = timers.setTimeout(fn, ms); handle?.unref?.(); return handle; };
  const persist = (e, generation, patch) => {
    const work = e.persistTail.then(() => e.generation === generation ? writeConfig(e.id, patch) : undefined);
    e.persistTail = work.catch(() => {});
    return work;
  };
  const command = (e, work) => {
    const result = (e.commandTail || Promise.resolve()).then(work);
    e.commandTail = result.catch(() => {});
    return result;
  };
  function clearTimers(e) {
    for (const name of ['retryTimer', 'pairingTimer', 'heartbeatTimer', 'occupiedTimer', 'firstResponseTimer']) {
      if (e[name]) timers.clearTimeout(e[name]);
      e[name] = null;
    }
  }
  function detach(e) {
    const socket = e.socket;
    if (socket && e.handlers) {
      socket.ev.off?.('connection.update', e.handlers.connection);
      socket.ev.off?.('creds.update', e.handlers.creds);
    }
    e.socket = null; e.handlers = null;
    return socket;
  }
  async function deadline(work, ms, signal) {
    let handle, onAbort;
    try { return await Promise.race([Promise.resolve().then(work), new Promise((_, reject) => {
      handle = schedule(() => reject(Object.assign(new Error('timeout'), { code: 'WHATSAPP_SETUP_TIMEOUT' })), ms);
      if (signal) {
        onAbort = () => reject(Object.assign(new Error('cancelled'), { code: 'WHATSAPP_SETUP_ABORTED' }));
        if (signal.aborted) onAbort(); else signal.addEventListener('abort', onAbort, { once: true });
      }
    })]); }
    finally { if (handle) timers.clearTimeout(handle); if (onAbort) signal.removeEventListener('abort', onAbort); }
  }
  async function finish(e, generation, { clearAuth = false, logout = false, disable = false, status = 'desconectado', error = null, release = true, etapa = status } = {}) {
    if (e.generation !== generation) return;
    e.generation++;
    e.setupController?.abort(); e.setupController = null;
    const nextGeneration = e.generation;
    clearTimers(e);
    const socket = detach(e), store = e.store; e.store = null;
    const owned = e.leaseOwned; e.leaseOwned = false;
    e.status = status; e.error = error; e.qr = null; e.qrExpiry = null;
    stage(e, etapa);
    const wasOnline = e.online; e.online = false;
    const work = (async () => {
      // Fence local callbacks immediately; drain accepted auth writes before deleting.
      const closing = store?.close?.();
      let authorized = owned;
      if (clearAuth || logout || disable) {
        try { authorized = owned && await lease.renew(e.id, identity(e, generation)); } catch { authorized = false; }
        if (!authorized) { e.status = 'ocupado'; e.error = 'A sessão está em uso em outra instância.'; stage(e, 'ocupado'); }
      }
      if (authorized && logout && wasOnline && socket) await deadline(() => socket.logout(), 5_000).catch(() => {});
      try { socket?.end?.(new Error('Sessão encerrada')); } catch {}
      await closing;
      if (clearAuth && authorized) {
        const auth = store || await createAuthStore(e.id);
        await auth.clear();
      }
      if (disable && authorized) await persist(e, nextGeneration, { driver: 'web', sessionEnabled: false, ativo: false, numero: null, nomePerfil: null });
      if (release && owned) await lease.release(e.id, identity(e, generation));
    })();
    e.stopPromise = work.catch(() => { e.error = 'Não foi possível encerrar a sessão completamente. Tente novamente.'; });
    await e.stopPromise;
  }
  function heartbeat(e, generation) {
    e.heartbeatTimer = schedule(async () => {
      if (!valid(e, generation) || !e.leaseOwned) return;
      let owned = false;
      try { owned = await lease.renew(e.id, identity(e, generation)); } catch {}
      if (!valid(e, generation)) return;
      if (!owned) return finish(e, generation, { status: 'ocupado', error: 'A sessão está em uso em outra instância.', release: false });
      heartbeat(e, generation);
    }, heartbeatMs);
  }
  async function connection(e, generation, socket, update) {
    if (!live(e, generation, socket)) return;
    if (update.qr && !e.online) {
      stage(e, 'gerando_qr');
      const sequence = e.qrSequence = (e.qrSequence || 0) + 1;
      const png = await qrToDataURL(update.qr);
      if (!live(e, generation, socket) || e.online || now() >= e.pairingDeadline || e.qrSequence !== sequence) return;
      e.qrVisibleUntil = Math.min(e.pairingDeadline, now() + 60_000);
      e.qr = png; e.qrExpiry = new Date(e.qrVisibleUntil).toISOString(); e.status = 'aguardando_qr'; e.error = null;
      if (e.firstResponseTimer) timers.clearTimeout(e.firstResponseTimer); e.firstResponseTimer = null;
      stage(e, 'aguardando_qr');
    }
    if (update.connection === 'open') {
      e.online = true; e.status = 'conectado'; e.qr = null; e.qrExpiry = null; e.error = null;
      if (e.firstResponseTimer) timers.clearTimeout(e.firstResponseTimer); e.firstResponseTimer = null;
      stage(e, 'conectado');
      if (e.pairingTimer) timers.clearTimeout(e.pairingTimer); e.pairingTimer = null;
      // Reset only after a stable connection; rapid open/close cannot loop forever.
      e.openedAt = now();
      const numero = safeNumber(socket.user?.id || e.store?.state?.creds?.me?.id);
      const nomePerfil = String(socket.user?.name || e.store?.state?.creds?.me?.name || '').slice(0, 100) || null;
      await e.store?.saveCreds?.();
      if (live(e, generation, socket)) await persist(e, generation, { driver: 'web', sessionEnabled: true, numero, nomePerfil });
    }
    if (update.connection !== 'close' || !live(e, generation, socket)) return;
    const code = Number(update.lastDisconnect?.error?.output?.statusCode || update.lastDisconnect?.error?.statusCode || 0);
    e.disconnectCode = Number.isInteger(code) && code > 0 && code <= 9999 ? code : null;
    if (e.firstResponseTimer) timers.clearTimeout(e.firstResponseTimer); e.firstResponseTimer = null;
    if ([401, 500, 411, 403].includes(code)) {
      return finish(e, generation, { clearAuth: true, disable: true, status: 'desconectado', error: 'Sessão encerrada. Conecte novamente pelo QR Code.' });
    }
    if (code === 440) return finish(e, generation, { disable: true, status: 'erro', error: 'A conexão foi substituída. Conecte novamente quando estiver disponível.' });
    detach(e); e.online = false; e.qr = null; e.qrExpiry = null;
    const store = e.store;
    // Keep the original store reachable until its queue drains: a concurrent
    // disconnect must clear AFTER these writes, using this same closed store.
    const saving = store?.saveCreds?.();
    const closing = store?.close?.();
    await saving;
    await closing;
    if (e.store === store) e.store = null;
    if (!valid(e, generation)) return;
    if (e.openedAt && now() - e.openedAt >= 60_000) e.retries = 0;
    e.openedAt = null;
    if (e.retries >= RETRIES.length) return finish(e, generation, { status: 'erro', error: 'Não foi possível reconectar. Tente conectar novamente.' });
    e.status = 'reconectando';
    stage(e, 'reconectando');
    const delay = RETRIES[e.retries++];
    e.retryTimer = schedule(() => {
      e.retryTimer = null;
      if (valid(e, generation)) void prepare(e, generation, () => launch(e, generation));
    }, delay);
  }
  async function launch(e, generation) {
    if (!valid(e, generation)) return;
    if (!await lease.renew(e.id, identity(e, generation))) return finish(e, generation, { status: 'ocupado', error: 'A sessão está em uso em outra instância.', release: false });
    if (!valid(e, generation)) return;
    stage(e, 'preparando_acesso');
    const store = await createAuthStore(e.id);
    if (!valid(e, generation)) { await store.close(); return; }
    e.store = store;
    stage(e, 'iniciando_conexao');
    const socket = await createSocket({ auth: store.state, syncFullHistory: false, shouldSyncHistoryMessage: () => false,
      markOnlineOnConnect: false, emitOwnEvents: false, shouldIgnoreJid: () => true, getMessage: async () => undefined,
      enableAutoSessionRecreation: false, enableRecentMessageCache: false, maxMsgRetryCount: 0,
      connectTimeoutMs: 20_000, defaultQueryTimeoutMs: sendTimeoutMs, qrTimeout: 60_000, generateHighQualityLinkPreview: false,
      signal: e.setupController?.signal });
    if (!valid(e, generation)) { try { socket.end?.(new Error('Sessão encerrada')); } catch {} await store.close(); return; }
    e.socket = socket;
    const handlers = {
      connection: update => { void connection(e, generation, socket, update).catch(() => finish(e, generation, { status: 'erro', error: 'Não foi possível atualizar a sessão de WhatsApp.' })); },
      creds: () => { if (live(e, generation, socket)) void store.saveCreds().catch(() => finish(e, generation, { status: 'erro', error: 'Não foi possível salvar a sessão de WhatsApp.' })); },
    };
    e.handlers = handlers;
    socket.ev.on('connection.update', handlers.connection); socket.ev.on('creds.update', handlers.creds);
    if (!store.state.creds.registered && !e.pairingTimer) {
      e.pairingDeadline = now() + PAIRING_MS;
      e.pairingTimer = schedule(() => {
        if (valid(e, generation) && !e.online) void finish(e, generation, { clearAuth: true, disable: true, error: 'O QR Code expirou. Clique em conectar para gerar outro.' });
      }, PAIRING_MS);
    }
    stage(e, store.state.creds.registered ? 'aguardando_conexao' : 'aguardando_qr');
    e.firstResponseTimer = schedule(() => {
      if (live(e, generation, socket) && !e.online && !e.qr) void finish(e, generation, {
        status: 'erro', etapa: 'tempo_esgotado',
        error: 'O WhatsApp não respondeu a tempo. Tente conectar novamente.',
      });
    }, firstResponseTimeoutMs);
  }
  async function prepare(e, generation, work) {
    try { await deadline(work, setupTimeoutMs, e.setupController?.signal); }
    catch (error) {
      if (valid(e, generation)) await finish(e, generation, { status: 'erro',
        etapa: error?.code === 'WHATSAPP_SETUP_TIMEOUT' ? 'tempo_esgotado' : 'erro',
        error: error?.code === 'WHATSAPP_SETUP_TIMEOUT' ? 'A preparação da conexão demorou mais que o esperado. Tente novamente.'
          : 'Não foi possível conectar ao WhatsApp. Tente novamente.' });
    }
  }
  async function start(e, generation, restoring, retryOccupied = true) {
    const acquired = await lease.acquire(e.id, identity(e, generation));
    if (!valid(e, generation)) { if (acquired) await lease.release(e.id, identity(e, generation)); return; }
    if (!acquired) {
      e.status = 'ocupado'; e.error = 'A sessão está em uso em outra instância.'; stage(e, 'ocupado');
      if (restoring && retryOccupied) e.occupiedTimer = schedule(async () => {
        e.occupiedTimer = null;
        const config = await readConfig(e.id).catch(() => ({}));
        if (valid(e, generation) && config.driver === 'web' && config.sessionEnabled === true) {
          e.connectPromise = prepare(e, generation, () => start(e, generation, true, false));
          await e.connectPromise; e.connectPromise = null;
        }
      }, occupiedRetryMs);
      return;
    }
    e.leaseOwned = true;
    await persist(e, generation, { driver: 'web', sessionEnabled: true });
    if (!valid(e, generation)) return;
    heartbeat(e, generation);
    await launch(e, generation);
  }
  async function obter(empresaId) {
    const e = entry(empresaId), config = await readConfig(empresaId);
    return {
      driver: 'web', ativo: config.ativo !== false, sessionEnabled: config.sessionEnabled === true,
      configurado: e.status === 'conectado', status: e.status,
      numero: e.status === 'conectado' ? config.numero || safeNumber(e.socket?.user?.id) : null,
      nomePerfil: e.status === 'conectado' ? config.nomePerfil || null : null,
      qrDataUrl: e.status === 'aguardando_qr' && now() < e.qrVisibleUntil ? e.qr : null,
      qrExpiraEm: e.status === 'aguardando_qr' ? e.qrExpiry : null,
      diagnostico: { etapa: e.stage || 'desconectado', codigoDesconexao: e.disconnectCode || null, atualizadoEm: e.stageUpdatedAt || null },
      ultimoErro: e.error || null, ultimoEnvioEm: timestamp(config.ultimoEnvioEm), ultimoResultado: config.ultimoResultado || null,
    };
  }
  async function salvar(empresaId, input) {
    if (!input || typeof input.ativo !== 'boolean') throw badRequest('Informe se as notificações estão ativas');
    await writeConfig(empresaId, { driver: 'web', ativo: input.ativo });
    return obter(empresaId);
  }
  async function conectar(empresaId, { restoring = false } = {}) {
    const e = entry(empresaId);
    return command(e, async () => {
      if (shuttingDown) throw new HttpError(503, 'O serviço está reiniciando. Tente novamente.');
      await e.stopPromise;
      if (e.connectPromise) { await e.connectPromise; return obter(empresaId); }
      if (e.socket || e.retryTimer || e.occupiedTimer) return obter(empresaId);
      const generation = ++e.generation;
      e.status = 'conectando'; e.error = null; e.retries = 0; e.openedAt = null;
      e.disconnectCode = null; stage(e, 'adquirindo_sessao'); e.setupController = new AbortController();
      e.connectPromise = prepare(e, generation, () => start(e, generation, restoring));
      try { await e.connectPromise; } finally { e.connectPromise = null; }
      return obter(empresaId);
    });
  }
  async function desconectar(empresaId) {
    const e = entry(empresaId);
    return command(e, async () => {
      if (e.connectPromise) await e.connectPromise;
      await e.stopPromise;
      // Acquire before clear: a second instance must never erase the active owner's credentials.
      if (!e.leaseOwned) {
        const generation = ++e.generation;
        const acquired = await lease.acquire(e.id, identity(e, generation));
        if (!acquired) { e.status = 'ocupado'; e.error = 'Desconecte pela instância que está usando esta sessão.'; return obter(empresaId); }
        e.leaseOwned = true;
      }
      await finish(e, e.generation, { clearAuth: true, logout: true, disable: true });
      return obter(empresaId);
    });
  }
  async function enviar(empresaId, telefone, mensagem) {
    const numero = normalizarTelefone(telefone);
    if (!numero) return { enviado: false, motivo: 'Telefone inválido ou ausente' };
    if (typeof mensagem !== 'string' || !mensagem.trim() || mensagem.length > 4000) return { enviado: false, motivo: 'Mensagem inválida' };
    const e = entry(empresaId);
    if ((await readConfig(empresaId)).ativo === false) return { enviado: false, motivo: 'Notificações pausadas para esta propriedade' };
    if (!e.online || !e.socket) return { enviado: false, motivo: 'Conecte o WhatsApp pelo QR Code antes de enviar' };
    if (e.pendingSends >= maxQueue) return { enviado: false, motivo: 'Fila de notificações cheia. Aguarde antes de tentar novamente.' };
    const generation = e.generation, socket = e.socket;
    e.pendingSends++;
    const work = e.sendTail.then(async () => {
      const wait = Math.max(0, e.nextSendAt - now());
      if (wait) await new Promise(resolve => schedule(resolve, wait));
      if (!live(e, generation, socket) || !e.online) return { enviado: false, motivo: 'A sessão foi desconectada antes do envio' };
      if ((await readConfig(empresaId)).ativo === false) return { enviado: false, motivo: 'Notificações pausadas para esta propriedade' };
      if (!await lease.renew(e.id, identity(e, generation))) {
        await finish(e, generation, { status: 'ocupado', error: 'A sessão está em uso em outra instância.', release: false });
        return { enviado: false, motivo: 'Sessão indisponível. Conecte novamente.' };
      }
      if (!live(e, generation, socket) || !e.online) return { enviado: false, motivo: 'A sessão foi desconectada antes do envio' };
      e.nextSendAt = now() + messageIntervalMs;
      try {
        const result = await deadline(() => {
          if (!live(e, generation, socket) || !e.online) throw new Error('Sessão encerrada');
          return socket.sendMessage(`${numero}@s.whatsapp.net`, { text: mensagem });
        }, sendTimeoutMs);
        if (!result?.key?.id) throw new Error('Sem confirmação');
        if (live(e, generation, socket)) await persist(e, generation, { ultimoEnvioEm: new Date(now()).toISOString(), ultimoResultado: 'aceito' }).catch(() => {});
        return { enviado: true, aceito: true };
      } catch {
        if (live(e, generation, socket)) await persist(e, generation, { ultimoEnvioEm: new Date(now()).toISOString(), ultimoResultado: 'falha' });
        return { enviado: false, motivo: 'O envio não foi confirmado. Confira o WhatsApp antes de tentar novamente.' };
      }
    }).catch(() => ({ enviado: false, motivo: 'Não foi possível enviar a notificação.' })).finally(() => { e.pendingSends--; });
    e.sendTail = work.then(() => {});
    return work;
  }
  async function testar(empresaId, telefone) {
    if (!normalizarTelefone(telefone)) throw badRequest('Informe um WhatsApp válido com DDD');
    const e = entry(empresaId);
    if (e.lastTest !== undefined && now() - e.lastTest < 30_000) throw new HttpError(429, 'Aguarde 30 segundos antes de enviar outro teste');
    e.lastTest = now();
    let mensagem;
    try { mensagem = await testMessage(empresaId); }
    catch { return { enviado: false, motivo: 'Não foi possível preparar a mensagem de teste. Confira o modelo da propriedade.', configuracao: await obter(empresaId) }; }
    const result = await enviar(empresaId, telefone, mensagem);
    return { ...result, configuracao: await obter(empresaId) };
  }
  async function shutdown() {
    shuttingDown = true;
    await Promise.all([...entries.values()].map(e => finish(e, e.generation)));
  }
  return { obter, salvar, conectar, desconectar, enviar, testar, shutdown };
}
