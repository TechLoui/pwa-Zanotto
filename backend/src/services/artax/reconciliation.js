/** Serializa efeitos do mesmo quarto sem manter a fila depois da conclusão. */
export function createRoomQueue() {
  const queues = new Map();
  return async (key, work) => {
    const previous = queues.get(key) || Promise.resolve();
    const current = previous.catch(() => {}).then(work);
    queues.set(key, current);
    try { return await current; }
    finally { if (queues.get(key) === current) queues.delete(key); }
  };
}

/** Decide usando o estado ATUAL, e não o estado que existia ao enfileirar. */
export function reconciliationAction(limpeza, quarto) {
  if (!limpeza.artaxPendente) return 'none';
  if (!quarto?.artaxId) return 'skip';
  const active = ['pendente', 'em_andamento'].includes(limpeza.status);
  if (active && quarto.limpezaAtivaId !== limpeza.id) return 'skip';
  if (!active && quarto.limpezaAtivaId) return 'skip';
  if (!active && limpeza.status === 'cancelada' && limpeza.cancelamentoDireto === true) return quarto.statusLimpeza === 'sujo' ? 'dirty' : 'skip';
  if (!active) return 'close';
  // No primeiro envio de check-out, a unidade já veio suja do Artax.
  if (['checkout', 'artax'].includes(limpeza.origem)
    && !limpeza.artaxTentativas && quarto.statusArtax === 'dirty') return 'create';
  return 'open';
}
