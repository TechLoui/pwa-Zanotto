import { processPush, processPushCompany } from '../services/push.service.js';
import { db } from '../config/firebase.js';
let timer, first, running = false;
const wakes = new Map();
/** Coalesce reception writes and the existing API mirrors; never request PMS data here. */
export function wakePushCompany(empresaId) {
  if (process.env.PUSH_JOBS_ENABLED === 'false' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId || '') || wakes.has(empresaId) || wakes.size >= 100) return;
  const timeout = setTimeout(async () => {
    wakes.delete(empresaId);
    try {
      const active = await db.collection('push_aparelhos').where('empresaId', '==', empresaId).limit(1).get();
      if (!active.empty) await processPushCompany(empresaId);
    } catch { /* The periodic scan remains the fallback after an unavailable read. */ }
  }, 1200);
  timeout.unref(); wakes.set(empresaId, timeout);
}
async function tick() {
  if (running) return;
  running = true;
  try { await processPush(); } catch { console.warn('[push] Não foi possível conferir os avisos agora.'); }
  finally { running = false; }
}
export function iniciarPush() {
  if (timer || process.env.PUSH_JOBS_ENABLED === 'false') return;
  first = setTimeout(tick, 12000); first.unref();
  timer = setInterval(tick, 30000); timer.unref();
}
export function pararPush() { clearTimeout(first); clearInterval(timer); first = timer = null; for (const timeout of wakes.values()) clearTimeout(timeout); wakes.clear(); }
