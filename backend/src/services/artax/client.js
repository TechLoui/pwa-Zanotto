/**
 * Artax PMS: credencial privada somente no servidor.
 * O orçamento é compartilhado por credencial neste processo, inclusive quando
 * cadastrada em mais de uma empresa. Não contabiliza chamadas de outros apps
 * que usam a mesma conta Artax. Use uma réplica no Railway.
 */
import { createHash } from 'node:crypto';
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';
import { artaxMonitoring } from './monitoring.js';

const bounded = (value, fallback, min, max) => {
  const n = Number(value);
  return Number.isFinite(n) && value !== undefined ? Math.min(max, Math.max(min, n)) : fallback;
};
const defaults = Object.freeze({
  requestsPerMinute: bounded(process.env.ARTAX_REQUESTS_PER_MINUTE, 30, 1, 60),
  windowMs: 60_000,
  timeoutMs: bounded(process.env.ARTAX_TIMEOUT_MS, 20_000, 100, 60_000),
  maxQueueWaitMs: bounded(process.env.ARTAX_MAX_QUEUE_WAIT_MS, 25_000, 100, 120_000),
  cacheTtlMs: bounded(process.env.ARTAX_GET_CACHE_MS, 10_000, 0, 30_000),
  maxPending: 100,
});
const sharedBudgets = new Map();
const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));
export const artaxRequestsPerMinute = defaults.requestsPerMinute;

/** Aceita Retry-After em segundos ou HTTP-date, sem repetir antes do prazo. */
export function retryAfterMs(value, now = Date.now()) {
  if (value == null || String(value).trim() === '') return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
  const date = Date.parse(value);
  return Number.isFinite(date) ? Math.max(0, date - now) : null;
}

function unavailable(message, retryMs = 0) {
  const error = new HttpError(503, message);
  error.retryAfterSeconds = Math.max(1, Math.ceil(retryMs / 1000));
  return error;
}

export class ArtaxClient {
  constructor({ empresaId, apiKey, authMode = 'api_key', clientId, clientSecret, baseUrl = env.artaxBaseUrl, ...options }) {
    this.empresaId = empresaId;
    this.authMode = authMode;
    if (!['api_key', 'legacy'].includes(authMode)) throw new TypeError('Modo de autenticação Artax inválido');
    if (authMode === 'api_key' && (typeof apiKey !== 'string' || !apiKey.trim())) {
      throw new TypeError('API Key Artax ausente');
    }
    if (authMode === 'legacy' && (!clientId || !clientSecret)) throw new TypeError('ClientId e ClientSecret Artax obrigatórios');
    this.authHeaders = Object.freeze(authMode === 'legacy'
      ? { ClientId: clientId, ClientSecret: clientSecret }
      : { Authorization: `Bearer ${apiKey}` });
    this.baseUrl = baseUrl.replace(/\/$/, '');
    // Dependências opcionais permitem testes sem rede nem relógio real.
    this.fetch = options.fetchImpl || globalThis.fetch;
    this.now = options.now || Date.now;
    this.sleep = options.sleep || sleep;
    this.monitoring = options.monitoring || artaxMonitoring;
    this.policy = { ...defaults, ...options.policy };
    const budgets = options.budgets || sharedBudgets;
    const credential = authMode === 'legacy' ? [clientId, clientSecret] : [apiKey];
    const fingerprint = createHash('sha256').update(JSON.stringify([this.baseUrl, authMode, ...credential])).digest('hex');
    if (!budgets.has(fingerprint)) budgets.set(fingerprint, {
      tail: Promise.resolve(), timestamps: [], nextAt: 0, blockedUntil: 0,
      throttles: 0, pending: 0, cache: new Map(), inFlight: new Map(), generation: 0,
    });
    this.budget = budgets.get(fingerprint);
  }

  observe(event, fields) {
    // Observability must never change scheduling, retry behavior or responses.
    try { this.monitoring?.[event]?.(this.empresaId, fields); } catch {}
  }

  async request(method, path, { query, body, fresh = false } = {}) {
    const url = new URL(this.baseUrl + path);
    if (query) {
      for (const [key, value] of Object.entries(query)) {
        if (value == null) continue;
        if (Array.isArray(value)) value.forEach(item => url.searchParams.append(`${key}[]`, item));
        else url.searchParams.set(key, value);
      }
    }
    url.searchParams.sort();
    const read = method === 'GET';
    const cacheKey = `${this.empresaId}\0${url.href}`;
    const state = this.budget;
    // The shared mirror must observe a new remote state, rather than stamp a
    // previously cached/default in-flight response as a fresh observation.
    const flightKey = fresh ? `fresh\0${state.generation}\0${cacheKey}` : cacheKey;
    if (read) {
      const cached = state.cache.get(cacheKey);
      if (!fresh && cached?.expiresAt > this.now()) {
        this.observe('recordSaving', { method, path, tipo: 'cache' });
        return structuredClone(cached.data);
      }
      state.cache.delete(cacheKey);
      if (state.inFlight.has(flightKey)) {
        this.observe('recordSaving', { method, path, tipo: 'deduplicacao' });
        return structuredClone(await state.inFlight.get(flightKey));
      }
    } else {
      // Uma alteração pode tornar qualquer página da governança obsoleta.
      state.generation++;
      state.cache.clear();
      state.inFlight.clear();
    }

    let generation = state.generation;
    const operation = this.perform(method, path, url, body, () => { generation = state.generation; });
    if (read) state.inFlight.set(flightKey, operation);
    try {
      const data = await operation;
      // Detalhes de reserva precisam refletir o status atual do webhook.
      if (read && !path.startsWith('/booking/') && generation === state.generation && this.policy.cacheTtlMs > 0) {
        for (const [key, cached] of state.cache) if (cached.expiresAt <= this.now()) state.cache.delete(key);
        if (state.cache.size >= 100) state.cache.delete(state.cache.keys().next().value);
        state.cache.set(cacheKey, { data: structuredClone(data), expiresAt: this.now() + this.policy.cacheTtlMs });
      }
      return structuredClone(data);
    } finally {
      if (read && state.inFlight.get(flightKey) === operation) state.inFlight.delete(flightKey);
    }
  }

  async perform(method, path, url, body, onDispatch) {
    const deadline = this.now() + this.policy.maxQueueWaitMs;
    // Escritas não são repetidas: timeout pode ocorrer depois de a ordem ter sido criada.
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.enqueue(async () => {
          onDispatch?.();
          let res;
          const started = this.now();
          try {
            res = await this.fetch(url, {
              method,
              headers: {
                ...this.authHeaders, Accept: 'application/json',
                ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
              },
              body: body !== undefined ? JSON.stringify(body) : undefined,
              signal: AbortSignal.timeout(this.policy.timeoutMs),
            });
          } catch (cause) {
            this.observe('recordHttp', { method, path, status: null, durationMs: Math.max(0, this.now() - started),
              attempt: attempt + 1, errorType: cause?.name === 'TimeoutError' ? 'timeout' : 'rede' });
            const error = new HttpError(cause?.name === 'TimeoutError' ? 504 : 502, 'Não foi possível consultar o Artax. Tente novamente em instantes.');
            error.retryable = true;
            throw error;
          }
          const data = await res.json().catch(() => null);
          this.observe('recordHttp', { method, path, status: res.status, durationMs: Math.max(0, this.now() - started), attempt: attempt + 1 });
          if (!res.ok) {
            const state = this.budget;
            if (res.status === 429) {
              state.throttles++;
              const fallback = Math.min(300_000, 60_000 * 2 ** (state.throttles - 1));
              const pause = Math.max(1000, retryAfterMs(res.headers.get('retry-after'), this.now()) ?? fallback);
              state.blockedUntil = Math.max(state.blockedUntil, this.now() + pause);
            } else if (res.status === 401 || res.status === 403) {
              state.blockedUntil = Math.max(state.blockedUntil, this.now() + 300_000);
            }
            const error = new HttpError(res.status === 422 ? 422 : res.status === 429 ? 503 : 502,
              `Artax ${method} ${path} → ${res.status}: ${typeof data?.error === 'string' ? data.error : res.statusText}`, data?.details);
            error.artaxStatus = res.status;
            error.retryable = [429, 502, 503, 504].includes(res.status);
            error.retryAfterSeconds = Math.ceil(Math.max(0, state.blockedUntil - this.now()) / 1000);
            throw error;
          }
          this.budget.throttles = 0;
          return data;
        }, deadline, method !== 'GET', { method, path });
      } catch (error) {
        if (method !== 'GET' || attempt >= 1 || !error.retryable) throw error;
        const delay = Math.max(1000, this.budget.blockedUntil - this.now());
        if (this.now() + delay > deadline) throw error;
        await this.sleep(delay);
      }
    }
  }

  async enqueue(send, deadline, invalidate = false, observation = {}) {
    const state = this.budget;
    if (state.pending >= this.policy.maxPending) {
      this.observe('recordBlocked', observation);
      throw unavailable('Fila do Artax ocupada. Aguarde antes de sincronizar novamente.');
    }
    if (state.blockedUntil > deadline) {
      this.observe('recordBlocked', observation);
      throw unavailable('Artax em pausa para proteger o limite da API. Aguarde antes de tentar novamente.', state.blockedUntil - this.now());
    }
    state.pending++;
    const previous = state.tail;
    let release;
    state.tail = new Promise(resolve => { release = resolve; });
    try {
      await previous;
      for (;;) {
        const now = this.now();
        state.timestamps = state.timestamps.filter(time => now - time < this.policy.windowMs);
        const windowAt = state.timestamps.length >= this.policy.requestsPerMinute
          ? state.timestamps[0] + this.policy.windowMs : 0;
        const at = Math.max(state.nextAt, state.blockedUntil, windowAt);
        if (Math.max(at, now) > deadline) {
          this.observe('recordBlocked', observation);
          throw unavailable('Artax ocupado. Aguarde antes de tentar novamente.', at - now);
        }
        if (at <= now) break;
        await this.sleep(at - now);
      }
      const now = this.now();
      state.timestamps.push(now);
      state.nextAt = now + Math.ceil(this.policy.windowMs / this.policy.requestsPerMinute);
      return await send();
    } finally {
      if (invalidate) { state.generation++; state.cache.clear(); }
      state.pending--;
      release();
    }
  }

  get(path, query) { return this.request('GET', path, { query }); }
  getFresh(path, query) { return this.request('GET', path, { query, fresh: true }); }
  post(path, body) { return this.request('POST', path, { body }); }
  put(path, body) { return this.request('PUT', path, { body }); }
  patch(path, body) { return this.request('PATCH', path, { body }); }
}
