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

/** Full cleaning has vacancy restrictions; tidying can happen during a stay. */
export const servicoDeLimpezaCompleta = registro => (registro?.servicoId ?? 'limpeza') === 'limpeza';
/** Both housekeeping services leave the room clean when completed. */
export const servicoAlteraGovernanca = registro => ['limpeza', 'arrumacao'].includes(registro?.servicoId ?? 'limpeza');
const estadoApp = status => status === 'clean' ? 'limpo' : status === 'dirty' ? 'sujo' : null;
const estadoConhecido = status => ['limpo', 'sujo'].includes(status) ? status : null;
export function capturarEstadoAnteriorServico(quarto, registro = {}) {
  return {
    statusArtaxAntesServico: ['clean', 'dirty'].includes(registro.statusArtaxAntesServico) ? registro.statusArtaxAntesServico
      : ['clean', 'dirty'].includes(quarto?.statusArtax) ? quarto.statusArtax : null,
    statusQuartoAntesServico: estadoConhecido(registro.statusQuartoAntesServico) || estadoConhecido(quarto?.statusLimpeza),
  };
}
/** A non-cleaning completion must preserve the newest observed remote state. */
export function estadoQuartoPreservado(quarto, registro = {}) {
  const marker = quarto?.statusArtaxDuranteServico;
  return (registro.id && marker?.limpezaId === registro.id ? estadoApp(marker.status) : null)
    || estadoApp(quarto?.statusArtax) || estadoApp(registro.statusArtaxAntesServico)
    || estadoConhecido(registro.statusQuartoAntesServico) || 'sujo';
}

/** Decide usando o estado ATUAL, e não o estado que existia ao enfileirar. */
export function reconciliationAction(limpeza, quarto) {
  if (!limpeza.artaxPendente) return 'none';
  if (!servicoAlteraGovernanca(limpeza)) return 'skip';
  if (!quarto?.artaxId) return 'skip';
  const active = ['pendente', 'em_andamento'].includes(limpeza.status);
  if (active && quarto.limpezaAtivaId !== limpeza.id) return 'skip';
  if (!active && quarto.limpezaAtivaId) return 'skip';
  if (!active && limpeza.status === 'cancelada') return quarto.statusLimpeza === 'sujo' ? 'dirty' : 'skip';
  if (!active) return 'close';
  // No primeiro envio de check-out, a unidade já veio suja do Artax.
  if (['checkout', 'artax'].includes(limpeza.origem)
    && !limpeza.artaxTentativas && quarto.statusArtax === 'dirty') return 'create';
  return 'open';
}
