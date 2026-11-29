/**
 * Cliente HTTP do Artax PMS (API v1.1).
 * Docs: https://artaxnet.com/developer/documentation (exige login)
 *
 * - Autenticação: API Key privada em "Authorization: Bearer <api_key>"
 *   (gerada no Artax em Configurações da API).
 * - Limite: 100 req / 60s → 429. Com 102 no mesmo intervalo a chave pode ser
 *   DESATIVADA automaticamente. Por isso o limitador abaixo segura bem antes.
 */
import { env } from '../../config/env.js';
import { HttpError } from '../../utils/httpError.js';

const LIMITE_POR_MINUTO = 60; // margem de segurança (Artax: 100)
const JANELA_MS = 60_000;
const historico = new Map(); // empresaId -> timestamps das últimas requisições

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

async function aguardarVaga(empresaId) {
  for (;;) {
    const agora = Date.now();
    const lista = (historico.get(empresaId) || []).filter((t) => agora - t < JANELA_MS);
    if (lista.length < LIMITE_POR_MINUTO) {
      lista.push(agora);
      historico.set(empresaId, lista);
      return;
    }
    await dormir(JANELA_MS - (agora - lista[0]) + 50);
  }
}

export class ArtaxClient {
  constructor({ empresaId, apiKey, baseUrl = env.artaxBaseUrl }) {
    this.empresaId = empresaId;
    this.apiKey = apiKey;
    this.baseUrl = baseUrl;
  }

  async request(method, path, { query, body } = {}) {
    const url = new URL(this.baseUrl + path);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v == null) continue;
        if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(`${k}[]`, item));
        else url.searchParams.set(k, v);
      }
    }

    await aguardarVaga(this.empresaId);
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(20_000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const msg = data?.error || res.statusText;
      const err = new HttpError(
        res.status === 422 ? 422 : 502,
        `Artax ${method} ${path} → ${res.status}: ${msg}`,
        data?.details
      );
      err.artaxStatus = res.status;
      throw err;
    }
    return data;
  }

  get(path, query) { return this.request('GET', path, { query }); }
  post(path, body) { return this.request('POST', path, { body }); }
  put(path, body) { return this.request('PUT', path, { body }); }
  patch(path, body) { return this.request('PATCH', path, { body }); }
}
