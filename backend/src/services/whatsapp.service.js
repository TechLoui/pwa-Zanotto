import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { env } from '../config/env.js';
import { encrypt, decrypt } from '../utils/crypto.js';
import QRCode from 'qrcode';
import { createFirestoreAuthStore } from './whatsapp/auth-store.js';
import { createFirestoreLease } from './whatsapp/lease.js';
import { createWebSessionManager, normalizarTelefone } from './whatsapp/web-session.js';
import { renderizarModelo } from './whatsapp/modelos.service.js';
import { createWhatsappVersionResolver } from './whatsapp/web-version.js';

const ref = empresaId => tenantCollection(empresaId, 'config').doc('whatsapp');
let sdkPromise;
const sdk = () => sdkPromise ||= Promise.all([import('@whiskeysockets/baileys'), import('pino')]);
const resolveWebVersion = createWhatsappVersionResolver();

/** Injectable socket factory supports emulator tests without opening WhatsApp. */
export function createWhatsappService(overrides = {}) {
  const readConfig = overrides.readConfig || (async empresaId => (await ref(empresaId).get()).data() || {});
  const writeConfig = overrides.writeConfig || (async (empresaId, fields) => {
    await ref(empresaId).set({ ...fields, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
  });
  const createAuthStore = overrides.createAuthStore || (empresaId => createFirestoreAuthStore(empresaId, { db, encrypt, decrypt }));
  const manager = createWebSessionManager({
    readConfig, writeConfig, createAuthStore,
    testMessage: empresaId => renderizarModelo(empresaId, 'teste_conexao', { link: new URL('/', env.publicAppUrl).href }),
    lease: overrides.lease || createFirestoreLease({ db }),
    qrToDataURL: overrides.qrToDataURL || (qr => QRCode.toDataURL(qr, { type: 'image/png', width: 320, margin: 2, errorCorrectionLevel: 'M' })),
    createSocket: overrides.createSocket || (async options => {
      const [baileys, pino] = await sdk();
      const { signal, ...socketOptions } = options;
      signal?.throwIfAborted();
      const version = await resolveWebVersion(baileys.fetchLatestWaWebVersion, { signal });
      signal?.throwIfAborted();
      const logger = pino.default({ level: 'silent' });
      return baileys.default({ ...socketOptions, version, logger, browser: baileys.Browsers.ubuntu('Chrome'),
        auth: { creds: options.auth.creds, keys: baileys.makeCacheableSignalKeyStore(options.auth.keys, logger) } });
    }),
    ...overrides,
  });
  async function enviar(empresaId, telefone, mensagem) {
    const config = await readConfig(empresaId);
    // Environment-only compatibility for the deployed connector and local regression fake.
    // The management interface cannot configure this mode or reveal its secrets.
    if (config.driver !== 'web' && env.whatsapp.driver === 'webhook' && env.whatsapp.webhookUrl) {
      const numero = normalizarTelefone(telefone);
      if (!numero || typeof mensagem !== 'string' || !mensagem.trim() || mensagem.length > 4000) return { enviado: false, motivo: 'Telefone ou mensagem inválida' };
      try {
        const result = await fetch(env.whatsapp.webhookUrl, { method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(12_000),
          headers: { 'Content-Type': 'application/json', ...(env.whatsapp.token ? { Authorization: `Bearer ${env.whatsapp.token}` } : {}) },
          body: JSON.stringify({ telefone: numero, mensagem }),
        });
        return result.ok ? { enviado: true, aceito: true } : { enviado: false, motivo: 'O disparador não confirmou o envio' };
      } catch { return { enviado: false, motivo: 'Não foi possível enviar a notificação' }; }
    }
    return manager.enviar(empresaId, telefone, mensagem);
  }
  return { obterConfig: manager.obter, salvarConfig: manager.salvar, conectar: manager.conectar,
    desconectar: manager.desconectar, testar: manager.testar, enviar, shutdown: manager.shutdown };
}

const service = createWhatsappService();
export const obterConfig = service.obterConfig;
export const salvarConfig = service.salvarConfig;
export const conectar = service.conectar;
export const desconectar = service.desconectar;
export const testar = service.testar;
export const enviar = service.enviar;
export const shutdownSessoes = service.shutdown;

/** Never pair on boot: only restore accounts that were already registered. */
export async function restaurarSessoes() {
  const empresas = await db.collection('empresas').where('ativo', '==', true).get();
  let restauradas = 0;
  for (const empresa of empresas.docs) {
    const config = (await ref(empresa.id).get()).data();
    if (config?.driver !== 'web' || config.sessionEnabled !== true) continue;
    let store;
    try {
      store = await createFirestoreAuthStore(empresa.id, { db, encrypt, decrypt });
      const registered = store.hasCredentials && store.state.creds.registered === true;
      await store.close();
      if (registered) { await service.conectar(empresa.id, { restoring: true }); restauradas++; }
    } catch { await store?.close?.().catch(() => {}); console.warn('[whatsapp] Não foi possível restaurar uma sessão. Conecte novamente pelo painel.'); }
  }
  return { restauradas };
}
