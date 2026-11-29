// One in-memory queue for the page's list and sound. No PMS requests or stored guest data.
const INTERVAL_MS = 60_000;
const RETRY_MS = [120_000, 240_000, 300_000];

export function createRoomServiceFeed({ api, usuarioId, empresaId, role = 'camareira', onItems = () => {} }) {
  if (!['camareira', 'gestor', 'super_admin'].includes(role)) throw new TypeError('Perfil sem acesso aos avisos de serviço de quarto.');
  if (!api?.get || typeof usuarioId !== 'string' || !usuarioId.trim() || typeof empresaId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId)) throw new TypeError('Informe o acesso e a propriedade da equipe.');
  const queuePath = role === 'camareira' ? '/servico-quarto/fila' : '/servico-quarto/avisos';
  let active = false, destroyed = false, generation = 0, pending = null, snapshot = null;
  let mutationRevision = 0, mutationBarrier = null;
  let receivedAt = -Infinity, timer = null, failures = 0, retryAt = 0, lastError = null;
  const listeners = new Set();
  const now = () => performance.now();
  const allowed = () => active && !destroyed && !document.hidden && navigator.onLine !== false;
  const current = version => allowed() && generation === version;
  const currentRead = (version, revision) => current(version) && mutationRevision === revision;
  const copy = value => typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  const inactive = () => Object.assign(new Error('Retome a sessão e a conexão para atualizar os pedidos.'), { code: 'ROOM_SERVICE_FEED_SUSPENDED' });
  const replaced = () => Object.assign(new Error('A fila mudou enquanto era atualizada. Confirmando os pedidos…'), { code: 'ROOM_SERVICE_FEED_REPLACED' });
  function clearTimer() { if (timer !== null) clearTimeout(timer); timer = null; }
  function schedule(version) {
    clearTimer();
    if (!current(version)) return;
    const due = lastError ? retryAt : receivedAt + INTERVAL_MS;
    timer = setTimeout(() => { timer = null; void refresh().catch(() => {}); }, Math.max(0, due - now()));
  }
  function publish(response, version, revision) {
    for (const listener of listeners) {
      if (!currentRead(version, revision)) return;
      try { listener(copy(response)); } catch { /* A UI subscriber cannot turn a successful read into a retry. */ }
    }
    if (currentRead(version, revision)) {
      try { Promise.resolve(onItems(copy(response.itens))).catch(() => {}); } catch { /* Sound is optional. */ }
    }
  }
  function readQueue({ force = false } = {}) {
    if (!allowed()) return Promise.reject(inactive());
    const version = generation, revision = mutationRevision;
    if (pending?.version === version && pending.revision === revision) return pending.promise;
    if (!force && snapshot && now() - receivedAt < INTERVAL_MS) return Promise.resolve(copy(snapshot));
    if (!force && lastError && now() < retryAt) return Promise.reject(lastError);
    clearTimer();
    const request = { version, revision, promise: null };
    pending = request;
    request.promise = (async () => {
      try {
        const response = await api.get(queuePath);
        if (!current(version)) throw inactive();
        if (!currentRead(version, revision)) throw replaced();
        if (!response || !Array.isArray(response.itens)) throw new Error('Não foi possível interpretar a fila recebida.');
        snapshot = copy(response); receivedAt = now(); failures = 0; retryAt = 0; lastError = null;
        publish(snapshot, version, revision);
        if (!current(version)) throw inactive();
        if (!currentRead(version, revision)) throw replaced();
        return copy(snapshot);
      } catch (error) {
        if (currentRead(version, revision)) {
          failures += 1; lastError = error; retryAt = now() + RETRY_MS[Math.min(failures - 1, RETRY_MS.length - 1)];
        }
        throw error;
      } finally {
        if (pending === request) pending = null;
        if (currentRead(version, revision)) schedule(version);
      }
    })();
    return request.promise;
  }
  function refresh(options = {}) {
    if (!allowed()) return Promise.reject(inactive());
    return mutationBarrier?.version === generation ? mutationBarrier.promise : readQueue(options);
  }
  function refreshAfterMutation() {
    if (!allowed()) return Promise.reject(inactive());
    mutationRevision += 1;
    clearTimer(); snapshot = null; receivedAt = -Infinity; failures = 0; retryAt = 0; lastError = null;
    if (mutationBarrier?.version === generation) return mutationBarrier.promise;
    const barrier = { version: generation, promise: null };
    mutationBarrier = barrier;
    barrier.promise = (async () => {
      try {
        while (current(barrier.version)) {
          // The read already in flight can describe the state before the POST.
          // Wait for it, but never reuse its response as confirmation of that POST.
          const previous = pending;
          if (previous?.version === barrier.version) await previous.promise.catch(() => {});
          if (!current(barrier.version)) throw inactive();
          const revision = mutationRevision;
          try {
            const response = await readQueue({ force: true });
            if (!current(barrier.version)) throw inactive();
            if (revision === mutationRevision) return response;
          } catch (error) {
            if (!current(barrier.version)) throw inactive();
            if (revision === mutationRevision) throw error;
            // A second POST completed during this read. All callers share the
            // next read rather than accepting an intermediate cached snapshot.
          }
        }
        throw inactive();
      } finally { if (mutationBarrier === barrier) mutationBarrier = null; }
    })();
    return barrier.promise;
  }
  function subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('Informe quem deve receber os pedidos.');
    if (destroyed) return () => {};
    listeners.add(listener);
    if (allowed() && snapshot && now() - receivedAt < INTERVAL_MS) {
      try { listener(copy(snapshot)); } catch { /* Same isolation as fresh publications. */ }
    }
    return () => listeners.delete(listener);
  }
  function suspend() {
    active = false; generation += 1; mutationRevision += 1; mutationBarrier = null; clearTimer();
    snapshot = null; receivedAt = -Infinity; failures = 0; retryAt = 0; lastError = null;
  }
  function resume() {
    if (destroyed) return Promise.reject(inactive());
    const freshSession = !active;
    if (freshSession) { active = true; generation += 1; }
    return refresh({ force: freshSession });
  }
  function destroy() { suspend(); destroyed = true; listeners.clear(); }
  return { refresh, refreshAfterMutation, subscribe, resume, suspend, destroy };
}
