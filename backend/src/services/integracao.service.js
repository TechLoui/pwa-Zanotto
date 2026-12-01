import { db, FieldValue } from '../config/firebase.js';
import { env } from '../config/env.js';
import { encrypt, decrypt } from '../utils/crypto.js';
import { badRequest } from '../utils/httpError.js';
import { toJson } from '../utils/serialize.js';
import { ArtaxClient, artaxRequestsPerMinute } from './artax/client.js';
import * as artax from './artax/adapter.js';
import { syncGuard } from './artax/syncGuard.js';
import { verificarAssinatura } from './artax/webhookAuth.js';
import { artaxMonitoring } from './artax/monitoring.js';
export { verificarAssinatura } from './artax/webhookAuth.js';

const ref = (empresaId) => db.collection('empresas').doc(empresaId).collection('integracoes').doc('artax');

async function lerConfig(empresaId) {
  const doc = await ref(empresaId).get();
  return doc.exists ? doc.data() : null;
}

export const urlWebhook = (empresaId) => `${env.apiPublicUrl}/api/webhooks/artax/${empresaId}`;

/** Observation only: no decrypt, ArtaxClient, synchronization or configuration write. */
export async function obterMonitoramento(empresaId) {
  const [c, espelhoDoc] = await Promise.all([lerConfig(empresaId), db.collection('empresas').doc(empresaId).collection('config').doc('status_artax').get()]);
  const espelho = espelhoDoc.data();
  const authMode = c?.authMode || (c?.apiKeyEnc ? 'api_key' : 'legacy');
  const configurado = authMode === 'legacy' ? Boolean(c?.clientIdEnc && c?.clientSecretEnc)
    : authMode === 'api_key' && Boolean(c?.apiKeyEnc);
  const ativo = c?.ativo === true;
  let ultimoSyncEm = null;
  try {
    const value = c?.ultimoSyncEm;
    const date = value?.toDate ? value.toDate() : typeof value === 'string' ? new Date(value) : null;
    if (date && Number.isFinite(date.getTime())) ultimoSyncEm = date.toISOString();
  } catch {}
  return {
    configurado, ativo, jobsEnabled: env.jobsEnabled,
    sincronizacaoAutomatica: configurado && ativo && env.jobsEnabled,
    intervaloSyncMin: env.syncIntervalMin, limiteReqMin: artaxRequestsPerMinute,
    // This timestamp records the last ATTEMPT, including failures, not a health probe.
    ultimoSyncEm,
    ultimoErro: c?.ultimoErro ? 'A última tentativa de sincronização registrou uma falha. Consulte os eventos observados pelo PWA.' : null,
    operacaoCompartilhada: {
      habilitada: configurado && ativo, intervaloSegundos: 30, independeDosPaineis: true,
      atualizadoEm: espelho?.updatedAt?.toDate?.().toISOString() || null,
      sucesso: espelho?.success === true, completa: espelho?.complete === true,
      paginas: Number.isInteger(espelho?.pages) ? espelho.pages : 0,
      quartosAlterados: Number.isInteger(espelho?.changed) ? espelho.changed : 0,
      erro: espelho?.success === false ? 'A última consulta de status não foi concluída. O backend respeita o intervalo antes de tentar novamente.' : null,
    },
    telemetria: artaxMonitoring.snapshot(empresaId),
  };
}

/** Config para exibir no painel (a chave nunca sai do backend). */
export async function obterConfigPublica(empresaId) {
  const c = await lerConfig(empresaId);
  const authMode = c?.authMode || (c?.apiKeyEnc ? 'api_key' : 'legacy');
  const base = { webhookUrl: urlWebhook(empresaId), authMode, limiteReqMin: artaxRequestsPerMinute, syncIntervalMin: env.syncIntervalMin,
    webhookDisponivel: authMode === 'api_key',
    webhookMotivo: authMode === 'legacy' ? 'Webhook legado desabilitado. A sincronização periódica continua funcionando.' : null };
  if (!c) return { ...base, configurado: false, ativo: false, apiKey: null, clientId: null, clientSecret: null };
  // Lista explícita: nenhum segredo novo/legado pode vazar por um spread do documento.
  const metadata = Object.fromEntries(['ultimoSyncEm', 'ultimoErro', 'ultimoWebhookEm', 'ultimoWebhookEvento', 'atualizadoEm']
    .filter(key => c[key] !== undefined).map(key => [key, c[key]]));
  return { ...base, ...toJson(metadata), ativo: c.ativo === true,
    configurado: authMode === 'legacy' ? Boolean(c.clientIdEnc && c.clientSecretEnc) : Boolean(c.apiKeyEnc),
    apiKey: c.apiKeyEnc ? '••••••••' : null,
    clientId: c.clientIdEnc ? '••••••••' : null,
    clientSecret: c.clientSecretEnc ? '••••••••' : null };
}

export async function salvarConfig(empresaId, { authMode, apiKey, clientId, clientSecret, ativo }) {
  const atual = (await lerConfig(empresaId)) || {};
  const mode = authMode ?? atual.authMode ?? 'api_key';
  if (!['api_key', 'legacy'].includes(mode)) throw badRequest('authMode deve ser api_key ou legacy');
  if (ativo !== undefined && typeof ativo !== 'boolean') throw badRequest('ativo deve ser verdadeiro ou falso');
  const patch = { authMode: mode, atualizadoEm: FieldValue.serverTimestamp() };
  for (const [name, value] of Object.entries({ apiKey, clientId, clientSecret })) {
    if (value === undefined || value === '') continue; // campo vazio preserva a credencial atual
    if (typeof value !== 'string' || value.length > 4096) throw badRequest(`${name} inválido`);
    const credential = value.trim();
    if (!credential) continue;
    if (credential === '••••••••') throw badRequest(`Informe ${name} ou deixe o campo vazio para preservar`);
    patch[`${name}Enc`] = encrypt(credential);
    if (name === 'clientId') patch.clientId = FieldValue.delete();
  }
  if (ativo !== undefined) patch.ativo = ativo;
  const next = { ...atual, ...patch };
  if (next.ativo && (mode === 'legacy' ? !(next.clientIdEnc && next.clientSecretEnc) : !next.apiKeyEnc)) {
    throw badRequest(mode === 'legacy'
      ? 'Informe ClientId e ClientSecret atuais do Artax para ativar a integração'
      : 'Informe a API Key privada do Artax para ativar a integração');
  }
  await ref(empresaId).set(patch, { merge: true });
  syncGuard.invalidate(empresaId);
  return obterConfigPublica(empresaId);
}

export async function registrarSync(empresaId, { erro = null } = {}) {
  await ref(empresaId).set({ ultimoSyncEm: FieldValue.serverTimestamp(), ultimoErro: erro }, { merge: true });
}

export async function registrarWebhook(empresaId, evento) {
  await ref(empresaId).set({ ultimoWebhookEm: FieldValue.serverTimestamp(), ultimoWebhookEvento: evento }, { merge: true });
}

/** Credenciais descriptografadas apenas em memória; nunca retornadas pelas rotas. */
export async function obterArtax(empresaId) {
  const c = await lerConfig(empresaId);
  if (!c || !c.ativo) return null;
  const authMode = c.authMode || 'api_key';
  if (!['api_key', 'legacy'].includes(authMode)) return null;
  if (authMode === 'legacy' ? !(c.clientIdEnc && c.clientSecretEnc) : !c.apiKeyEnc) return null;
  const empresa = await db.collection('empresas').doc(empresaId).get();
  if (!empresa.exists || empresa.data().ativo !== true) return null;
  const credentials = authMode === 'legacy'
    ? { clientId: decrypt(c.clientIdEnc), clientSecret: decrypt(c.clientSecretEnc) }
    : { apiKey: decrypt(c.apiKeyEnc) };
  return { client: new ArtaxClient({ empresaId, authMode, ...credentials }), config: c, authMode, ...credentials };
}

/**
 * Valida a assinatura do webhook do Artax.
 * - Atual: X-Signature "t={unix},v1={hmac}", HMAC-SHA256 de "{t}.{raw body}" com a API Key privada; |agora - t| <= 300s.
 * - Legado: desabilitado até confirmação independente do contrato de assinatura.
 *   Consultas e escritas ClientId/ClientSecret continuam pela rotina periódica.
 */
export async function validarAssinaturaWebhook(empresaId, rawBody, assinatura) {
  const integ = await obterArtax(empresaId);
  if (!integ || integ.authMode !== 'api_key') return false;
  return verificarAssinatura(integ.apiKey, rawBody, assinatura);
}

// ---------- Operações de governança (nunca travam o fluxo do app) ----------

async function comArtax(empresaId, quarto, fn) {
  if (!quarto?.artaxId) return { enviado: false, motivo: 'quarto sem vínculo com Artax' };
  try {
    const integ = await obterArtax(empresaId);
    if (!integ) return { enviado: false, motivo: 'integração inativa' };
    return { enviado: true, ...(await fn(integ.client)) };
  } catch (err) {
    console.warn('[artax] Falha ao atualizar a governança da propriedade.', {
      empresaId, status: [err.artaxStatus, err.status].find(value => Number.isInteger(value) && value >= 400 && value <= 599) ?? null,
    });
    return { enviado: false, motivo: err.message };
  }
}

/** Hóspede/governança pediu limpeza: marca sujo e cria a ordem de serviço no Artax. */
export function artaxAbrirLimpeza(empresaId, quarto, { obs, startDate } = {}) {
  return comArtax(empresaId, quarto, async (client) => {
    await artax.atualizarStatus(client, [{ artaxId: quarto.artaxId, status: artax.STATUS_ARTAX.DIRTY }]);
    const ordem = await artax.criarOrdem(client, quarto.artaxId, { obs, startDate });
    return { ordemStartDate: ordem.start_date };
  });
}

/** Cria só a ordem (check-out: o Artax já deixa a unidade suja). */
export function artaxCriarOrdem(empresaId, quarto, { obs, startDate } = {}) {
  return comArtax(empresaId, quarto, async (client) => {
    const ordem = await artax.criarOrdem(client, quarto.artaxId, { obs, startDate });
    return { ordemStartDate: ordem.start_date };
  });
}

/** Limpeza concluída: fecha a ordem (ou marca clean). */
export function artaxConcluirLimpeza(empresaId, quarto, { startDate, obs } = {}) {
  return comArtax(empresaId, quarto, (client) => artax.fecharOrdem(client, quarto.artaxId, { startDate, obs }));
}

/** An interrupted cleaning remains dirty; cancellation never closes it as clean. */
export function artaxMarcarSujo(empresaId, quarto) {
  return comArtax(empresaId, quarto, client => artax.atualizarStatus(client,
    [{ artaxId: quarto.artaxId, status: artax.STATUS_ARTAX.DIRTY }]));
}
