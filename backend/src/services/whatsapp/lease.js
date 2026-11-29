const validTenant = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

/** One WhatsApp socket per property, even across Railway and local previews. */
export function createFirestoreLease({ db, now = Date.now, ttlMs = 120_000 }) {
  if (!db?.runTransaction || !Number.isFinite(ttlMs) || ttlMs < 10_000) throw new Error('Configuração de sessão inválida');
  const reference = id => {
    if (!validTenant(id)) throw new Error('Propriedade inválida');
    return db.collection('empresas').doc(id).collection('config').doc('whatsapp_runtime');
  };
  const identity = value => {
    if (!value || typeof value.ownerId !== 'string' || !value.ownerId || value.ownerId.length > 128
      || !['number', 'string'].includes(typeof value.generation)) throw new Error('Identificação de sessão inválida');
    return { ownerId: value.ownerId, generation: value.generation };
  };
  const same = (current, expected) => current?.ownerId === expected.ownerId && current.generation === expected.generation;
  async function acquire(id, owner) {
    const expected = identity(owner), ref = reference(id);
    return db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (current && current.expiresAtMs > now() && !same(current, expected)) return false;
      tx.set(ref, { ...expected, expiresAtMs: now() + ttlMs });
      return true;
    });
  }
  async function renew(id, owner) {
    const expected = identity(owner), ref = reference(id);
    return db.runTransaction(async tx => {
      const current = (await tx.get(ref)).data();
      if (!same(current, expected) || current.expiresAtMs <= now()) return false;
      tx.set(ref, { ...expected, expiresAtMs: now() + ttlMs });
      return true;
    });
  }
  async function release(id, owner) {
    const expected = identity(owner), ref = reference(id);
    await db.runTransaction(async tx => {
      if (same((await tx.get(ref)).data(), expected)) tx.delete(ref);
    });
  }
  return { acquire, renew, release };
}
