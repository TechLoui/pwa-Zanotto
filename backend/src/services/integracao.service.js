import crypto from 'node:crypto';
import { db, FieldValue } from '../config/firebase.js';
import { env } from '../config/env.js';
import { encrypt, decrypt } from '../utils/crypto.js';
import { badRequest } from '../utils/httpError.js';
import { toJson } from '../utils/serialize.js';
import { ArtaxClient } from './artax/client.js';
import * as artax from './artax/adapter.js';

const ref = (empresaId) => db.collection('empresas').doc(empresaId).collection('integracoes').doc('artax');

async function lerConfig(empresaId) {
  const doc = await ref(empresaId).get();
  return doc.exists ? doc.data() : null;
}

export const urlWebhook = (empresaId) => `${env.apiPublicUrl}/api/webhooks/artax/${empresaId}`;

/** Config para exibir no painel (a chave nunca sai do backend). */
export async function obterConfigPublica(empresaId) {
  const c = await lerConfig(empresaId);
  const base = { webhookUrl: urlWebhook(empresaId) };
  if (!c) return { ...base, configurado: false, ativo: false };
  const { apiKeyEnc, ...resto } = c;
  return { ...base, configurado: Boolean(apiKeyEnc), ...toJson(resto), apiKey: apiKeyEnc ? '••••••••' : null };
}

export async function salvarConfig(empresaId, { apiKey, clientId, ativo }) {
  const atual = (await lerConfig(empresaId)) || {};
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (apiKey) patch.apiKeyEnc = encrypt(String(apiKey).trim());
  if (clientId !== undefined) patch.clientId = String(clientId || '').trim() || null;
  if (ativo !== undefined) patch.ativo = Boolean(ativo);

  if ({ ...atual, ...patch }.ativo && !(patch.apiKeyEnc || atual.apiKeyEnc)) {
    throw badRequest('Informe a API Key privada do Artax para ativar a integração');
  }
  await ref(empresaId).set(patch, { merge: true });
  return obterConfigPublica(empresaId);
}

export async function registrarSync(empresaId, { erro = null } = {}) {
  await ref(empresaId).set({ ultimoSyncEm: FieldValue.serverTimestamp(), ultimoErro: erro }, { merge: true });
}

export async function registrarWebhook(empresaId, evento) {
  await ref(empresaId).set({ ultimoWebhookEm: FieldValue.serverTimestamp(), ultimoWebhookEvento: evento }, { merge: true });
}

/** { client, config, apiKey } ou null se a empresa não tem integração ativa. */
export async function obterArtax(empresaId) {
  const c = await lerConfig(empresaId);
  if (!c || !c.ativo || !c.apiKeyEnc) return null;
  const apiKey = decrypt(c.apiKeyEnc);
  return { client: new ArtaxClient({ empresaId, apiKey }), config: c, apiKey };
}

/**
 * Valida a assinatura do webhook do Artax.
 * - Atual: X-Signature "t={unix},v1={hmac}", HMAC-SHA256 de "{t}.{raw body}" com a API Key privada; |agora - t| <= 300s.
 * - Legado (até 01/01/2027): X-Signature = HMAC-SHA256 hex apenas do body.
 */
export async function validarAssinaturaWebhook(empresaId, rawBody, assinatura) {
  const integ = await obterArtax(empresaId);
  if (!integ) return false;
  return verificarAssinatura(integ.apiKey, rawBody, assinatura);
}

export function verificarAssinatura(apiKey, rawBody, assinatura) {
  if (!assinatura) return false;
  const hmac = (msg) => crypto.createHmac('sha256', apiKey).update(msg).digest('hex');
  const iguais = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

  const partes = Object.fromEntries(String(assinatura).split(',').map((p) => p.trim().split('=')));
  if (partes.t && partes.v1) {
    const t = Number(partes.t);
    if (!Number.isFinite(t) || Math.abs(Date.now() / 1000 - t) > 300) return false;
    return iguais(hmac(Buffer.concat([Buffer.from(`${partes.t}.`), rawBody])), partes.v1);
  }
  return iguais(hmac(rawBody), String(assinatura).trim());
}

// ---------- Operações de governança (nunca travam o fluxo do app) ----------

async function comArtax(empresaId, quarto, fn) {
  if (!quarto?.artaxId) return { enviado: false, motivo: 'quarto sem vínculo com Artax' };
  try {
    const integ = await obterArtax(empresaId);
    if (!integ) return { enviado: false, motivo: 'integração inativa' };
    return { enviado: true, ...(await fn(integ.client)) };
  } catch (err) {
    console.warn(`[artax] empresa ${empresaId}, quarto ${quarto.numero}: ${err.message}`);
    return { enviado: false, motivo: err.message };
  }
}

/** Hóspede/governança pediu limpeza: marca sujo e cria a ordem de serviço no Artax. */
export function artaxAbrirLimpeza(empresaId, quarto, { obs } = {}) {
  return comArtax(empresaId, quarto, async (client) => {
    await artax.atualizarStatus(client, [{ artaxId: quarto.artaxId, status: artax.STATUS_ARTAX.DIRTY }]);
    const ordem = await artax.criarOrdem(client, quarto.artaxId, { obs });
    return { ordemStartDate: ordem.start_date };
  });
}

/** Cria só a ordem (check-out: o Artax já deixa a unidade suja). */
export function artaxCriarOrdem(empresaId, quarto, { obs } = {}) {
  return comArtax(empresaId, quarto, async (client) => {
    const ordem = await artax.criarOrdem(client, quarto.artaxId, { obs });
    return { ordemStartDate: ordem.start_date };
  });
}

/** Limpeza concluída: fecha a ordem (ou marca clean). */
export function artaxConcluirLimpeza(empresaId, quarto, { startDate, obs } = {}) {
  return comArtax(empresaId, quarto, (client) => artax.fecharOrdem(client, quarto.artaxId, { startDate, obs }));
}
