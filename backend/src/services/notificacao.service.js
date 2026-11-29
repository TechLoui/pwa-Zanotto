/**
 * Envio de WhatsApp.
 * - driver "console": só escreve no log (padrão, para desenvolvimento)
 * - driver "webhook": POST { telefone, mensagem } em WHATSAPP_WEBHOOK_URL
 *   com Authorization: Bearer WHATSAPP_TOKEN. O endereço deve aceitar esse
 *   contrato; APIs nativas de provedores exigem um adaptador específico.
 * Configurações próprias da propriedade têm prioridade sobre o ambiente.
 */
import { env } from '../config/env.js';
import { enviar as enviarPelaPropriedade } from './whatsapp.service.js';
import { renderizarModelo } from './whatsapp/modelos.service.js';

/** Notification failure must not undo an already committed assignment. */
export async function enviarMensagemModelo(empresaId, telefone, modeloId, variaveis) {
  try {
    const mensagem = await renderizarModelo(empresaId, modeloId, variaveis);
    return await enviarWhatsApp(telefone, mensagem, { empresaId });
  } catch {
    return { enviado: false, motivo: 'Não foi possível preparar a mensagem de WhatsApp. Confira o modelo da propriedade.' };
  }
}

function normalizarTelefone(tel) {
  const digitos = String(tel || '').replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.startsWith('55') ? digitos : `55${digitos}`;
}

export async function enviarWhatsApp(telefone, mensagem, { empresaId } = {}) {
  if (empresaId) return enviarPelaPropriedade(empresaId, telefone, mensagem);
  const numero = normalizarTelefone(telefone);
  if (!numero) return { enviado: false, motivo: 'sem telefone' };

  try {
    if (env.whatsapp.driver === 'webhook') {
      if (!env.whatsapp.webhookUrl) throw new Error('WHATSAPP_WEBHOOK_URL não configurada');
      const res = await fetch(env.whatsapp.webhookUrl, {
        method: 'POST',
        signal: AbortSignal.timeout(12_000),
        redirect: 'manual',
        headers: {
          'Content-Type': 'application/json',
          ...(env.whatsapp.token ? { Authorization: `Bearer ${env.whatsapp.token}` } : {}),
        },
        body: JSON.stringify({ telefone: numero, mensagem }),
      });
      if (!res.ok) throw new Error(`provedor respondeu ${res.status}`);
    } else {
      return { enviado: false, simulado: true, motivo: 'Disparador não configurado' };
    }
    return { enviado: true };
  } catch (err) {
    console.warn(`[whatsapp] falha ao enviar para ${numero}: ${err.message}`);
    return { enviado: false, motivo: err.message };
  }
}

const ORIGEM_TEXTO = {
  checkout: 'check-out do hóspede',
  hospede: 'solicitação do hóspede',
  manual: 'solicitação da governança',
  artax: 'marcado como sujo no Artax',
};

export function mensagemNovaLimpeza({ nomeCamareira, quarto, origem, servicoNome = 'Limpeza', observacao }) {
  const primeiroNome = String(nomeCamareira || '').split(' ')[0];
  return (
    `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! 🧹\n` +
    `Serviço: *${servicoNome}* no quarto *${quarto.numero}* (${ORIGEM_TEXTO[origem] || origem}).\n` +
    (observacao ? `Observação: ${observacao}\n` : '') +
    `Abra o app: ${env.publicAppUrl}/`
  );
}
