import { db } from '../config/firebase.js';
import { env } from '../config/env.js';
import { enviar } from '../services/whatsapp.service.js';
import { createRoomServiceReminderRunner } from '../services/servicoQuarto.reminders.js';
import { renderizarModelo } from '../services/whatsapp/modelos.service.js';
import { contextoLembretePedido } from '../services/whatsapp/contextos.js';

export const renderizarLembrete = (empresaId, pedido) => renderizarModelo(empresaId, 'lembrete_servico_quarto', contextoLembretePedido(pedido, env.publicAppUrl));
const runner = createRoomServiceReminderRunner({ db, notify: enviar, publicAppUrl: env.publicAppUrl, renderMessage: renderizarLembrete });
let running = false, timer = null, startTimer = null;
async function tick() {
  if (running) return; running = true;
  try {
    const tenants = await db.collection('empresas').where('ativo', '==', true).get();
    for (const tenant of tenants.docs) {
      try { await runner.processarEmpresa(tenant.id); }
      catch { console.warn('[servico-quarto] Não foi possível processar os lembretes da propriedade.'); }
    }
  } catch { console.warn('[servico-quarto] Não foi possível consultar os lembretes.'); }
  finally { running = false; }
}
export function iniciarLembretesServicoQuarto() {
  if (timer || process.env.SERVICO_QUARTO_JOBS_ENABLED === 'false') return;
  startTimer = setTimeout(tick, 10_000); startTimer.unref();
  timer = setInterval(tick, 60_000); timer.unref();
}
export function pararLembretesServicoQuarto() { clearTimeout(startTimer); clearInterval(timer); startTimer = timer = null; }
