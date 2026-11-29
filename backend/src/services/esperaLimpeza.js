// Waiting time belongs to the dirty cycle, never to the employee's execution clock.
const ORIGINS = new Set(['checkout', 'artax', 'manual', 'hospede']);
const REFERENCES = new Set(['checkout', 'deteccao', 'solicitacao']);
const origin = value => ORIGINS.has(value) ? value : null;
const reference = value => REFERENCES.has(value) ? value : null;
const isMarker = value => value && typeof value === 'object' && !Array.isArray(value);

export function isoEspera(value, now = Date.now()) {
  if (typeof value === 'string' && !/^\d{4}-\d{2}-\d{2}T.+(?:Z|[+-]\d{2}:\d{2})$/i.test(value)) return null;
  try {
    const milliseconds = typeof value?.toMillis === 'function' ? value.toMillis() : value instanceof Date ? value.getTime() : typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(milliseconds) && milliseconds > 0 && milliseconds <= now ? new Date(milliseconds).toISOString() : null;
  } catch { return null; }
}

function markerOf(room, task, now) {
  const saved = isMarker(room?.esperaLimpeza) ? room.esperaLimpeza : isMarker(task?.esperaLimpeza) ? task.esperaLimpeza : null;
  if (saved) return { desde: isoEspera(saved.desde, now), origem: origin(saved.origem), referencia: reference(saved.referencia) };
  // Old tasks contain a real request/detection timestamp. Room creation and last
  // sync timestamps do not establish when the room became dirty.
  const origem = origin(task?.origem), desde = task && task.origem !== 'hospede' ? isoEspera(task.solicitadoEm, now) : null;
  return { desde, origem, referencia: desde ? ['checkout', 'artax'].includes(origem) ? 'deteccao' : 'solicitacao' : null };
}

export function esperaDoQuarto(room, task = null, now = Date.now()) {
  const aguardando = room?.ativo !== false && room?.statusLimpeza === 'sujo' && task?.status !== 'em_andamento';
  return aguardando ? { aguardando: true, ...markerOf(room, task, now) } : { aguardando: false, desde: null, origem: null, referencia: null };
}

/** New observed/requested cycle, retaining any already recorded wait in it. */
export function abrirEspera(room, origem, now = Date.now()) {
  const prior = room?.statusLimpeza !== 'limpo' || room?.statusArtax === 'dirty' ? markerOf(room, null, now) : null;
  return {
    desde: prior?.desde || new Date(now).toISOString(),
    origem: origem === 'checkout' ? 'checkout' : prior?.origem || origin(origem),
    referencia: prior?.desde && prior.referencia ? prior.referencia : ['checkout', 'artax'].includes(origem) ? 'deteccao' : 'solicitacao',
  };
}

/** Claiming a legacy dirty room must not invent its unknown waiting start. */
export function preservarEspera(room, task = null, now = Date.now()) { return markerOf(room, task, now); }

/** Confirmation is metadata only: preserve owner, task origin and execution. */
export function confirmarCheckoutEspera(room, task = null, now = Date.now()) {
  const prior = markerOf(room, task, now);
  return { desde: prior.desde || new Date(now).toISOString(), origem: 'checkout', referencia: prior.desde && prior.referencia ? prior.referencia : 'deteccao' };
}
