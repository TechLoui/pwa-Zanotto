// Cliente da API Node: injeta o token do Firebase e a empresa ativa (super admin).
const { getToken, logout } = await import(window.APP_CONFIG.authModuleUrl);

const API_URL = window.APP_CONFIG.apiUrl;
// Hidden/offline reads must not hold the next foreground verification behind an
// abandoned mobile connection. Writes keep their original, unambiguous result.
const pendingReads = new Set();
const suspendedRead = () => Object.assign(new Error('A consulta foi suspensa para retomar a conexão.'), {
  name: 'AbortError', code: 'SESSION_READ_ABORTED',
});
window.addEventListener?.('zanotto:suspend', () => {
  for (const read of pendingReads) read.abort(suspendedRead());
});
function beginRead() {
  if (typeof AbortController !== 'function') return null;
  const read = new AbortController(); pendingReads.add(read); return read;
}
function checkRead(read) { if (read?.signal.aborted) throw read.signal.reason || suspendedRead(); }
function awaitRead(operation, signal) {
  if (!signal) return operation;
  // Racing also settles callers when a suspended transport or SDK promise does
  // not react to abort. The underlying token promise remains owned by Firebase.
  return new Promise((resolve, reject) => {
    const aborted = () => { cleanup(); reject(signal.reason || suspendedRead()); };
    const cleanup = () => signal.removeEventListener('abort', aborted);
    signal.addEventListener('abort', aborted, { once: true });
    Promise.resolve(operation).then(value => { cleanup(); if (signal.aborted) aborted(); else resolve(value); }, error => {
      cleanup(); reject(signal.aborted ? signal.reason || suspendedRead() : error);
    });
    if (signal.aborted) aborted();
  });
}
function transportSignal(path, read) {
  const timeout = AbortSignal.timeout(path === '/integracoes/artax/sincronizar' ? 120000 : path.startsWith('/relatorios/produtividade?') ? 60000 : 25000);
  if (!read) return { signal: timeout, release() {} };
  if (typeof AbortSignal.any === 'function') return { signal: AbortSignal.any([read.signal, timeout]), release() {} };
  const controller = new AbortController(), sources = [read.signal, timeout], listeners = [];
  for (const source of sources) {
    const listener = () => controller.abort(source.reason);
    source.addEventListener('abort', listener, { once: true }); listeners.push([source, listener]);
    if (source.aborted) listener();
  }
  return { signal: controller.signal, release() { listeners.forEach(([source, listener]) => source.removeEventListener('abort', listener)); } };
}
// Fix the validated property for this page. Another tab may change localStorage
// while this page is still showing the previous property's records or forms.
let tenantContext = null;
let managementContext = false;
export function setManagementContext(value) { managementContext = value === true; }
let serverTimeAnchor = null;
export const getServerTimeAnchor = () => serverTimeAnchor ? { ...serverTimeAnchor } : null;
function observeServerTime(response, data) {
  const source = data?.servidorAgora || data?.limpeza?.servidorAgora
    || (Array.isArray(data) ? data.find(item => item?.servidorAgora)?.servidorAgora : data?.itens?.find?.(item => item?.servidorAgora)?.servidorAgora);
  const epoch = Date.parse(source || response.headers?.get?.('Date') || '');
  if (Number.isFinite(epoch) && globalThis.performance?.now) {
    // Anchor at arrival, conservatively excluding transit time. Never use the device wall clock.
    serverTimeAnchor = { serverEpochMs: epoch, performanceMs: performance.now() };
  }
}
export function setTenantContext(empresaId) {
  if (empresaId !== null && (typeof empresaId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId))) {
    throw new TypeError('Propriedade inválida');
  }
  tenantContext = empresaId;
}

async function request(method, path, body, retry = true, empresaAtiva = tenantContext, management = managementContext, inheritedRead) {
  const ownsRead = ['GET', 'HEAD'].includes(method) && inheritedRead === undefined;
  const read = ownsRead ? beginRead() : inheritedRead;
  let transport;
  try {
    checkRead(read);
    let fetchPath = path;
    if (management && method === 'GET' && /^\/(?:limpezas|demandas|financeiro|quartos)(?:[/?]|$)/.test(path)) {
      const [pathname, search = ''] = path.split('?'), query = new URLSearchParams(search);
      query.set('gestao', '1'); fetchPath = `${pathname}?${query}`;
    }
    const ehArquivo = body instanceof Blob;
    const headers = { 'Content-Type': ehArquivo ? (body.type || 'application/octet-stream') : 'application/json' };
    let token;
    try { token = await awaitRead(getToken(), read?.signal); }
    catch (error) { checkRead(read); if (error.status === 401) { await logout(); error.sessionCleared = true; } throw error; }
    checkRead(read);
    if (token) headers.Authorization = `Bearer ${token}`;

    if (empresaAtiva) headers['X-Empresa-Id'] = empresaAtiva;

    transport = transportSignal(path, read);
    const res = await awaitRead(fetch(API_URL + fetchPath, {
      method,
      headers,
      cache: 'no-store',
      signal: transport.signal,
      body: ehArquivo ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }), read ? transport.signal : null);
    checkRead(read);

    if (res.status === 401 && retry) {
      try { await awaitRead(getToken(true), read?.signal); }
      catch (error) { checkRead(read); if (error.status === 401) { await logout(); error.sessionCleared = true; } throw error; }
      checkRead(read);
      return await request(method, path, body, false, empresaAtiva, management, read);
    }
    if (res.status === 401) {
      await logout();
      const error = new Error('Sua sessão precisa ser confirmada novamente.'); error.status = 401; error.sessionCleared = true; throw error;
    }

    const data = res.status === 204 ? null : await awaitRead(res.json().catch(() => null), read ? transport.signal : null);
    checkRead(read);
    observeServerTime(res, data);
    if (!res.ok) {
      const err = new Error(data?.error || `Erro ${res.status}`);
      err.status = res.status;
      err.details = data?.details;
      if (['EXECUCAO_JA_EM_ANDAMENTO', 'TRABALHO_NAO_SELECIONADO'].includes(err.details?.codigo) && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('zanotto:work-conflict'));
      throw err;
    }
    if (method === 'POST' && (/^\/(?:limpezas|demandas)\/(?:assumir|[^/]+\/(?:assumir|iniciar|concluir|cancelar))$/.test(path) || /^\/servico-quarto\/pedidos\/[^/]+\/(?:iniciar|preparar)$/.test(path)) && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('zanotto:work-mutation'));
    }
    return data;
  } finally {
    transport?.release();
    if (ownsRead && read) pendingReads.delete(read);
  }
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  patch: (p, b) => request('PATCH', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};
