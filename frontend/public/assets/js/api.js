// Cliente da API Node: injeta o token do Firebase e a empresa ativa (super admin).
import { getToken, logout } from './auth.js';

const API_URL = window.APP_CONFIG.apiUrl;
// Fix the validated property for this page. Another tab may change localStorage
// while this page is still showing the previous property's records or forms.
let tenantContext = null;
export function setTenantContext(empresaId) {
  if (empresaId !== null && (typeof empresaId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId))) {
    throw new TypeError('Propriedade inválida');
  }
  tenantContext = empresaId;
}

async function request(method, path, body, retry = true, empresaAtiva = tenantContext) {
  const ehArquivo = body instanceof Blob;
  const headers = { 'Content-Type': ehArquivo ? (body.type || 'application/octet-stream') : 'application/json' };
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  if (empresaAtiva) headers['X-Empresa-Id'] = empresaAtiva;

  const res = await fetch(API_URL + path, {
    method,
    headers,
    cache: 'no-store',
    signal: AbortSignal.timeout(path === '/integracoes/artax/sincronizar' ? 120000 : 25000),
    body: ehArquivo ? body : body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && retry) {
    await getToken(true); // token pode ter expirado/sido revogado
    return request(method, path, body, false, empresaAtiva);
  }
  if (res.status === 401) {
    await logout();
    return;
  }

  const data = res.status === 204 ? null : await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.error || `Erro ${res.status}`);
    err.status = res.status;
    err.details = data?.details;
    throw err;
  }
  return data;
}

export const api = {
  get: (p) => request('GET', p),
  post: (p, b) => request('POST', p, b),
  patch: (p, b) => request('PATCH', p, b),
  put: (p, b) => request('PUT', p, b),
  del: (p) => request('DELETE', p),
};
