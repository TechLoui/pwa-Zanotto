import crypto from 'node:crypto';

/** API Key v1.1: HMAC de "timestamp.rawBody"; sem fallback para o formato antigo. */
export function verificarAssinatura(apiKey, rawBody, assinatura, now = Date.now()) {
  if (typeof apiKey !== 'string' || !apiKey || !Buffer.isBuffer(rawBody) || typeof assinatura !== 'string') return false;
  const fields = assinatura.split(',').map(field => field.trim().split('='));
  if (fields.length !== 2 || fields.some(field => field.length !== 2)) return false;
  const parts = Object.fromEntries(fields);
  if (!/^\d+$/.test(parts.t || '') || !/^[0-9a-f]{64}$/i.test(parts.v1 || '')) return false;
  const timestamp = Number(parts.t);
  if (!Number.isSafeInteger(timestamp) || Math.abs(now / 1000 - timestamp) > 300) return false;
  const expected = crypto.createHmac('sha256', apiKey)
    .update(Buffer.concat([Buffer.from(`${parts.t}.`), rawBody])).digest();
  const received = Buffer.from(parts.v1, 'hex');
  return expected.length === received.length && crypto.timingSafeEqual(expected, received);
}
