const HOUR_MS = 60 * 60 * 1000;
const COUNT_FIELDS = ['requisicoes', 'sucessos', 'falhas', 'limite429', 'retries', 'cacheHits', 'deduplicadas', 'economizadas', 'bloqueadasLocalmente'];
const methods = new Set(['GET', 'POST', 'PUT', 'PATCH']);
const validTenant = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
const counts = () => Object.fromEntries(COUNT_FIELDS.map(field => [field, 0]));
const hourOf = time => Math.floor(time / HOUR_MS) * HOUR_MS;
const rounded = value => value === null ? null : Math.abs(value) < Number.MAX_SAFE_INTEGER / 100 ? Math.round(value * 100) / 100 : value;

function option(value, fallback, min, max) {
  if (value === undefined) return fallback;
  if (!Number.isInteger(value) || value < min || value > max) throw new TypeError('Limite de métricas Artax inválido');
  return value;
}

function normalizeMethod(value) {
  const method = typeof value === 'string' && value.length <= 10 ? value.toUpperCase() : '';
  return methods.has(method) ? method : 'OUTRO';
}

function normalizePath(value) {
  if (typeof value !== 'string' || value.length > 4096) return '/outro';
  const path = value.split(/[?#]/, 1)[0];
  const route = path.startsWith('/') ? path : '/' + path;
  if (route === '/housekeeping' || route === '/housekeeping/units/status' || route === '/bookings') return route;
  if (/^\/housekeeping\/[^/]+$/.test(route)) return '/housekeeping/:id';
  if (/^\/booking\/[^/]+$/.test(route)) return '/booking/:id';
  return '/outro';
}

function newBucket() {
  return { ...counts(), latencyCount: 0, latencyMean: 0, latencyMax: null };
}

function addLatency(bucket, value) {
  if (value === null) return;
  bucket.latencyCount++;
  bucket.latencyMean += (value - bucket.latencyMean) / bucket.latencyCount;
  bucket.latencyMax = bucket.latencyMax === null ? value : Math.max(bucket.latencyMax, value);
}

function safeMessage(status, errorType) {
  if (status >= 200 && status < 300) return 'Requisição concluída.';
  if (status === 429) return 'Limite de requisições sinalizado pela Artax.';
  if (errorType === 'timeout') return 'Prazo da requisição esgotado.';
  if (status === null) return 'Falha de comunicação com a Artax.';
  return 'A Artax não confirmou a requisição.';
}

/** In-memory process telemetry only: no configuration, SDK, storage or HTTP access. */
export function createArtaxMonitoring({ now = Date.now, windowHours, maxLogs, maxTenants } = {}) {
  if (typeof now !== 'function') throw new TypeError('Relógio de métricas Artax inválido');
  const hours = option(windowHours, 24, 1, 24);
  const logLimit = option(maxLogs, 50, 0, 50);
  const tenantLimit = option(maxTenants, 250, 1, 250);
  const initialTime = now();
  if (typeof initialTime !== 'number' || !Number.isFinite(initialTime) || Math.abs(initialTime) > 8_640_000_000_000_000 - 24 * HOUR_MS) throw new TypeError('Relógio de métricas Artax inválido');
  const inicioEm = new Date(initialTime).toISOString();
  const tenants = new Map();
  const time = () => {
    const value = now();
    return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= 8_640_000_000_000_000 - 24 * HOUR_MS ? value : initialTime;
  };
  const startHour = currentHour => currentHour - (hours - 1) * HOUR_MS;

  function getForRecord(empresaId, at) {
    if (!validTenant(empresaId)) return null;
    const currentHour = hourOf(at), firstHour = startHour(currentHour);
    for (const [id, tenant] of tenants) {
      if (tenant.lastHour < firstHour) { tenants.delete(id); continue; }
      for (const hour of tenant.buckets.keys()) if (hour < firstHour || hour > currentHour) tenant.buckets.delete(hour);
      tenant.logs = tenant.logs.filter(item => item.hour >= firstHour && item.hour <= currentHour);
    }
    let tenant = tenants.get(empresaId);
    if (!tenant) {
      while (tenants.size >= tenantLimit) tenants.delete(tenants.keys().next().value);
      tenant = { buckets: new Map(), logs: [], lastHour: currentHour };
    }
    // Record activity, rather than GET snapshots, determines eviction order.
    tenants.delete(empresaId); tenants.set(empresaId, tenant);
    tenant.lastHour = currentHour;
    if (!tenant.buckets.has(currentHour)) tenant.buckets.set(currentHour, newBucket());
    return { tenant, bucket: tenant.buckets.get(currentHour), hour: currentHour };
  }

  function appendLog(tenant, hour, log) {
    if (!logLimit) return;
    tenant.logs.push({ hour, log });
    if (tenant.logs.length > logLimit) tenant.logs.splice(0, tenant.logs.length - logLimit);
  }

  function recordHttp(empresaId, metadata = {}) {
    const at = time(), state = getForRecord(empresaId, at);
    if (!state) return;
    const { bucket, tenant, hour } = state;
    const status = typeof metadata?.status === 'number' && Number.isInteger(metadata.status) && metadata.status >= 100 && metadata.status <= 599 ? metadata.status : null;
    const latency = typeof metadata?.durationMs === 'number' && Number.isFinite(metadata.durationMs) && metadata.durationMs >= 0 ? metadata.durationMs : null;
    const attempt = typeof metadata?.attempt === 'number' && Number.isSafeInteger(metadata.attempt) && metadata.attempt >= 1 ? metadata.attempt : 1;
    bucket.requisicoes++;
    bucket[status !== null && status >= 200 && status < 300 ? 'sucessos' : 'falhas']++;
    if (status === 429) bucket.limite429++;
    if (attempt > 1) bucket.retries++;
    addLatency(bucket, latency);
    appendLog(tenant, hour, {
      em: new Date(at).toISOString(), tipo: 'http', metodo: normalizeMethod(metadata?.method), rota: normalizePath(metadata?.path),
      status, latenciaMs: rounded(latency), tentativa: attempt, mensagem: safeMessage(status, metadata?.errorType),
    });
  }

  function recordSaving(empresaId, metadata = {}) {
    if (metadata?.tipo !== 'cache' && metadata?.tipo !== 'deduplicacao') return;
    const at = time(), state = getForRecord(empresaId, at);
    if (!state) return;
    const { bucket, tenant, hour } = state;
    bucket[metadata.tipo === 'cache' ? 'cacheHits' : 'deduplicadas']++;
    bucket.economizadas++;
    appendLog(tenant, hour, {
      em: new Date(at).toISOString(), tipo: metadata.tipo, metodo: normalizeMethod(metadata.method ?? 'GET'), rota: normalizePath(metadata.path),
      status: null, latenciaMs: null, tentativa: null,
      mensagem: metadata.tipo === 'cache' ? 'Consulta atendida pelo cache local.' : 'Consulta simultânea reaproveitada.',
    });
  }

  function recordBlocked(empresaId, metadata = {}) {
    const at = time(), state = getForRecord(empresaId, at);
    if (!state) return;
    const { bucket, tenant, hour } = state;
    bucket.bloqueadasLocalmente++;
    appendLog(tenant, hour, {
      em: new Date(at).toISOString(), tipo: 'bloqueio_local', metodo: normalizeMethod(metadata?.method), rota: normalizePath(metadata?.path),
      status: null, latenciaMs: null, tentativa: null, mensagem: 'Requisição bloqueada pelo orçamento local.',
    });
  }

  function snapshot(empresaId) {
    const currentHour = hourOf(time()), firstHour = startHour(currentHour);
    const tenant = validTenant(empresaId) ? tenants.get(empresaId) : undefined;
    const totals = counts();
    let latencyCount = 0, latencyMean = 0, latencyMax = null;
    const serie = Array.from({ length: hours }, (_, index) => {
      const hour = firstHour + index * HOUR_MS;
      const bucket = tenant?.buckets.get(hour);
      const slot = { inicioEm: new Date(hour).toISOString(), ...counts(), latenciaMediaMs: null };
      if (!bucket) return slot;
      for (const field of COUNT_FIELDS) { slot[field] = bucket[field]; totals[field] += bucket[field]; }
      if (bucket.latencyCount) {
        const combined = latencyCount + bucket.latencyCount;
        latencyMean += (bucket.latencyMean - latencyMean) * (bucket.latencyCount / combined);
        latencyCount = combined;
        latencyMax = latencyMax === null ? bucket.latencyMax : Math.max(latencyMax, bucket.latencyMax);
        slot.latenciaMediaMs = rounded(bucket.latencyMean);
      }
      return slot;
    });
    return {
      inicioEm, janelaInicioEm: new Date(firstHour).toISOString(), janelaHoras: hours,
      escopo: 'processo_pwa', armazenamento: 'memoria', reiniciaAoReiniciar: true,
      totais: { ...totals, latenciaMediaMs: latencyCount ? rounded(latencyMean) : null, latenciaMaxMs: rounded(latencyMax) },
      serie,
      logs: tenant ? tenant.logs.filter(item => item.hour >= firstHour && item.hour <= currentHour).slice(-logLimit || undefined).reverse().map(item => ({ ...item.log })) : [],
    };
  }

  return { recordHttp, recordSaving, recordBlocked, snapshot };
}

export const artaxMonitoring = createArtaxMonitoring();
