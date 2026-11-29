/**
 * Envio de WhatsApp.
 * - driver "console": só escreve no log (padrão, para desenvolvimento)
 * - driver "webhook": POST { telefone, mensagem } em WHATSAPP_WEBHOOK_URL
 *   com Authorization: Bearer WHATSAPP_TOKEN. Serve para Z-API, Evolution,
 *   um n8n/Make, etc. — ajuste o corpo conforme o provedor escolhido.
 */
import { env } from '../config/env.js';

function normalizarTelefone(tel) {
  const digitos = String(tel || '').replace(/\D/g, '');
  if (!digitos) return null;
  return digitos.startsWith('55') ? digitos : `55${digitos}`;
}

export async function enviarWhatsApp(telefone, mensagem) {
  const numero = normalizarTelefone(telefone);
  if (!numero) return { enviado: false, motivo: 'sem telefone' };

  try {
    if (env.whatsapp.driver === 'webhook') {
      if (!env.whatsapp.webhookUrl) throw new Error('WHATSAPP_WEBHOOK_URL não configurada');
      const res = await fetch(env.whatsapp.webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(env.whatsapp.token ? { Authorization: `Bearer ${env.whatsapp.token}` } : {}),
        },
        body: JSON.stringify({ telefone: numero, mensagem }),
      });
      if (!res.ok) throw new Error(`provedor respondeu ${res.status}`);
    } else {
      console.log(`[whatsapp:console] para ${numero}: ${mensagem}`);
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

export function mensagemNovaLimpeza({ nomeCamareira, quarto, origem }) {
  const primeiroNome = String(nomeCamareira || '').split(' ')[0];
  return (
    `Olá${primeiroNome ? `, ${primeiroNome}` : ''}! 🧹\n` +
    `O quarto *${quarto.numero}* precisa ser limpo (${ORIGEM_TEXTO[origem] || origem}).\n` +
    `Abra o app: ${env.publicAppUrl}/`
  );
}
