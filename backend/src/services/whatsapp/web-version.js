// Shared protocol metadata only. No phone, account, QR or auth-store data.
const valid = value => Array.isArray(value) && value.length === 3 && value[0] === 2 && value[1] === 3000
  && Number.isSafeInteger(value[2]) && value[2] >= 10000000 && value[2] < 10000000000;
const unavailable = () => Object.assign(new Error('Não foi possível confirmar a versão do WhatsApp Web. Tente novamente em instantes.'), { code: 'WHATSAPP_VERSION_UNAVAILABLE' });

export function createWhatsappVersionResolver({ now = Date.now, ttlMs = 6 * 3600000, retryMs = 300000,
  staleMs = 7 * 86400000, timeoutMs = 8000, timers = globalThis } = {}) {
  let cached = null, pending = null, nextAttempt = 0;
  async function refresh(fetchVersion) {
    const controller = new AbortController();
    let timer;
    try {
      const timeout = new Promise((_, reject) => { timer = timers.setTimeout(() => { controller.abort(); reject(unavailable()); }, timeoutMs); });
      const result = await Promise.race([Promise.resolve().then(() => fetchVersion({ signal: controller.signal })), timeout]);
      if (result?.isLatest !== true || !valid(result.version)) throw unavailable();
      cached = { version: [...result.version], at: now() }; nextAttempt = now() + ttlMs;
      return [...cached.version];
    } catch {
      nextAttempt = now() + retryMs;
      if (cached && now() - cached.at <= staleMs) return [...cached.version];
      throw unavailable();
    } finally { if (timer) timers.clearTimeout(timer); }
  }
  function forCaller(operation, signal) {
    if (!signal) return operation;
    signal.throwIfAborted();
    let abort;
    return Promise.race([operation, new Promise((_, reject) => {
      abort = () => reject(signal.reason || new DOMException('Aborted', 'AbortError'));
      signal.addEventListener('abort', abort, { once: true });
    })]).finally(() => signal.removeEventListener('abort', abort));
  }
  return async function resolve(fetchVersion, { signal } = {}) {
    signal?.throwIfAborted();
    if (typeof fetchVersion !== 'function') throw unavailable();
    if (now() < nextAttempt && cached && now() - cached.at <= staleMs) return [...cached.version];
    if (now() < nextAttempt && !pending) throw unavailable();
    if (!pending) pending = refresh(fetchVersion).finally(() => { pending = null; });
    return [...await forCaller(pending, signal)];
  };
}
