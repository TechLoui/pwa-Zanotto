// Preserve cancellation causes on Safari versions without AbortSignal.reason.
const reasons = new WeakMap();
const schedule = globalThis.setTimeout.bind(globalThis), cancel = globalThis.clearTimeout.bind(globalThis);
const aborted = () => Object.assign(new Error('A consulta foi interrompida.'), { name: 'AbortError' });

export function getAbortReason(signal, fallback = aborted()) {
  return reasons.has(signal) ? reasons.get(signal) : signal?.reason !== undefined ? signal.reason : fallback;
}

export function abortWithReason(controller, reason = aborted()) {
  if (controller.signal.aborted) return;
  reasons.set(controller.signal, reason);
  controller.abort(reason);
}

/** A clearable deadline, optionally cancelled with one of its parent signals. */
export function createRequestSignal(milliseconds, parents = []) {
  const controller = new AbortController(), listeners = [];
  let timer = null, released = false;
  function release() {
    if (released) return;
    released = true;
    if (timer !== null) cancel(timer);
    timer = null;
    for (const [parent, listener] of listeners) parent.removeEventListener('abort', listener);
    listeners.length = 0;
  }
  function abort(reason) {
    if (released) return;
    abortWithReason(controller, reason);
    release();
  }
  for (const parent of parents) {
    if (parent.aborted) { abort(getAbortReason(parent)); break; }
    const listener = () => abort(getAbortReason(parent));
    parent.addEventListener('abort', listener, { once: true });
    listeners.push([parent, listener]);
  }
  if (!released) timer = schedule(() => abort(Object.assign(
    new Error('A conexão demorou mais que o esperado. Tente novamente.'), { name: 'TimeoutError' },
  )), milliseconds);
  return { signal: controller.signal, release };
}
