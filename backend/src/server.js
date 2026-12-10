import { createApp } from './app.js';
import { env } from './config/env.js';
import { iniciarJobs } from './jobs/artaxSync.job.js';
import { iniciarLembretesServicoQuarto, pararLembretesServicoQuarto } from './jobs/servicoQuarto.job.js';
import { restaurarSessoes, shutdownSessoes } from './services/whatsapp.service.js';
import { iniciarRecorrencias,pararRecorrencias } from './jobs/recorrencias.job.js';
import {iniciarSincronizacaoOperacional,pararSincronizacaoOperacional} from './jobs/operationSync.job.js';
import {shutdownOperationEvents} from './services/operationEvents.service.js';
import { iniciarPush, pararPush } from './jobs/push.job.js';

const app = createApp();
iniciarSincronizacaoOperacional();
const server = app.listen(env.port, '0.0.0.0', () => {
  console.log(`API rodando na porta ${env.port} (${env.nodeEnv})`);
  iniciarJobs();
  iniciarLembretesServicoQuarto();
  iniciarRecorrencias();
  iniciarPush();
  if (!process.env.FIRESTORE_EMULATOR_HOST && process.env.WHATSAPP_AUTO_RESTORE !== 'false') {
    restaurarSessoes().catch(() => console.warn('Não foi possível restaurar as conexões WhatsApp. Reconecte pelo painel.'));
  }
});

let encerrando = false;
async function encerrar() {
  if (encerrando) return;
  encerrando = true;
  pararLembretesServicoQuarto();
  pararRecorrencias();
  pararPush();
  pararSincronizacaoOperacional();
  shutdownOperationEvents();
  const deadline = setTimeout(() => process.exit(1), 15_000);
  deadline.unref();
  server.close();
  try { await shutdownSessoes(); }
  catch { console.warn('Encerramento das conexões WhatsApp pendente.'); }
  process.exit(0);
}
process.once('SIGTERM', encerrar);
process.once('SIGINT', encerrar);
