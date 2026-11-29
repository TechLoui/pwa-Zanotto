/** Deduplica disparos concorrentes e impede repetição manual da mesma sync. */
export function createSyncGuard({ cooldownMs = 60_000, now = Date.now } = {}) {
  const entries = new Map();
  return {
    invalidate(key) {
      const entry = entries.get(key);
      if (entry) { entry.generation++; entry.until = 0; entry.result = undefined; }
    },
    async run(key, work, reuse = value => value) {
      let entry = entries.get(key);
      if (entry?.promise) return entry.promise;
      if (entry?.until > now()) return reuse(structuredClone(entry.result), entry.until);
      if (!entry) {
        entry = { generation: 0, until: 0 };
        entries.set(key, entry);
      }
      const generation = entry.generation;
      // A microtask registra a promessa antes de work executar ou falhar.
      entry.promise = Promise.resolve().then(work);
      try {
        const result = await entry.promise;
        if (generation === entry.generation && cooldownMs > 0) {
          entry.result = structuredClone(result);
          entry.until = now() + cooldownMs;
        }
        return result;
      } finally {
        entry.promise = null;
        if (!cooldownMs) entries.delete(key);
      }
    },
  };
}

const configured = Number(process.env.ARTAX_SYNC_COOLDOWN_MS);
export const syncGuard = createSyncGuard({
  cooldownMs: Number.isFinite(configured) && process.env.ARTAX_SYNC_COOLDOWN_MS !== undefined
    ? Math.max(0, Math.min(300_000, configured)) : 60_000,
});
export const checkoutGuard = createSyncGuard({ cooldownMs: 0 });
