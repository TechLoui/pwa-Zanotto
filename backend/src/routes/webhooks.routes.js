/**
 * Webhook do Artax. Cadastre no Artax (Configurações da API) a URL:
 *   {API_PUBLIC_URL}/api/webhooks/artax/{empresaId}
 *
 * - Corpo bruto (express.raw) para validar o HMAC sobre os bytes recebidos.
 * - Responde 200 logo após validar (Artax exige 2xx em até 5s) e processa em seguida.
 * - Entregas repetidas são ignoradas pelo "id" (UUID) do payload.
 */
import { Router } from 'express';
import { FieldValue, tenantCollection } from '../config/firebase.js';
import { validarAssinaturaWebhook, registrarWebhook } from '../services/integracao.service.js';
import { processarCheckout } from '../jobs/artaxSync.job.js';

const router = Router();

router.post('/artax/:empresaId', async (req, res) => {
  const { empresaId } = req.params;
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');

  try {
    const valido = await validarAssinaturaWebhook(empresaId, raw, req.get('X-Signature'));
    if (!valido) return res.status(401).json({ error: 'Assinatura inválida' });
  } catch (err) {
    console.error('[webhook artax] erro ao validar:', err.message);
    return res.status(500).json({ error: 'Erro interno' });
  }

  let payload;
  try {
    payload = JSON.parse(raw.toString('utf8'));
  } catch {
    return res.status(400).json({ error: 'JSON inválido' });
  }

  res.status(200).json({ ok: true });

  // Processamento depois da resposta
  const evento = payload.event || req.get('X-Artaxnet-Event');
  try {
    await registrarWebhook(empresaId, evento);
    if (evento === 'webhook-test' || !payload.id) return;

    const entrega = tenantCollection(empresaId, 'artax_webhooks').doc(String(payload.id));
    try {
      await entrega.create({ evento, bookingId: payload.data?.booking_id ?? null, recebidoEm: FieldValue.serverTimestamp() });
    } catch {
      return; // já recebida
    }

    if (evento === 'booking_checkout' && payload.data?.booking_id) {
      const r = await processarCheckout(empresaId, payload.data.booking_id);
      await entrega.update({ resultado: r });
    }
  } catch (err) {
    console.error(`[webhook artax] empresa ${empresaId}, evento ${evento}:`, err.message);
  }
});

export default router;
