// Elapsed time comes from persisted execution timestamps and a server clock
// anchor. No credentials, per-second writes, or device wall clock are used.
export function formatDuration(milliseconds) {
  const numeric = Number(milliseconds), total = Number.isFinite(numeric) ? Math.max(0, Math.floor(numeric / 1000)) : 0;
  const hours = Math.floor(total / 3600), minutes = Math.floor(total / 60) % 60, seconds = total % 60;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

const timestamp = value => typeof value === 'string' && value ? Date.parse(value) : NaN;
export function executionTiming(record, serverNowMs = NaN) {
  const startedAt = timestamp(record?.iniciadoEm), minimum = record?.tempoMinimoMinAplicado ?? 0;
  const minimumValid = Number.isInteger(minimum) && minimum >= 0 && minimum <= 1440;
  const running = record?.status === 'em_andamento', finished = record?.status === 'concluida';
  const paused = running && record.pausadaEm != null;
  const stoppedAt = record?.pausadaEm == null ? Infinity : timestamp(record.pausadaEm);
  const endedAt = Math.min(finished ? timestamp(record.concluidoEm) : serverNowMs, stoppedAt);
  const pausedTotal = record?.tempoPausadoMs ?? 0;
  const configuredRelease = timestamp(record?.conclusaoLiberadaEm);
  const releaseAt = record?.conclusaoLiberadaEm == null && minimum === 0 ? startedAt + pausedTotal : configuredRelease;
  const valid = (running || finished) && record?.temporizacaoValida !== false && minimumValid && Number.isFinite(startedAt)
    && Number.isSafeInteger(pausedTotal) && pausedTotal >= 0 && Number.isFinite(endedAt) && endedAt >= startedAt + pausedTotal
    && (finished || Number.isFinite(releaseAt) && releaseAt >= startedAt + minimum * 60000 + pausedTotal);
  return {
    running, paused, finished, valid, startedAt, minimumMinutes: minimumValid ? minimum : null, releaseAt,
    elapsedMs: valid ? endedAt - startedAt - pausedTotal : null,
    remainingMs: valid && running ? Math.max(0, releaseAt - endedAt) : null,
    canConclude: Boolean(valid && running && !paused && serverNowMs >= releaseAt),
  };
}

export function timerMarkup(record, escape) {
  if (!['em_andamento', 'concluida'].includes(record?.status)) return '';
  return `<div class="service-timer" data-service-timer="${escape(record.id)}" aria-label="Tempo do serviço"><div class="service-timer-heading"><span>${record.status === 'concluida' ? 'Tempo de execução' : 'Tempo em execução'}</span><strong data-service-elapsed>—:—:—</strong></div><div class="service-timer-detail"><span data-service-minimum></span><span data-service-remaining></span></div><small data-service-timer-status>Sincronizando horário…</small></div>`;
}

/** One local repaint per second for the whole list, never a request per tick. */
export function createServiceTimerController({ root, getServerTimeAnchor = () => null, onChange = () => {}, deadlineOnly = false }) {
  let records = new Map(), anchor = null, trusted = false, timer = null;
  const usableAnchor = value => value && Number.isFinite(value.serverEpochMs) && Number.isFinite(value.performanceMs);
  const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
  const visible = () => typeof document === 'undefined' || !document.hidden;
  const now = () => trusted && usableAnchor(anchor) && online() && visible()
    ? anchor.serverEpochMs + Math.max(0, performance.now() - anchor.performanceMs) : NaN;
  const state = record => ({ ...executionTiming(record, now()), synchronized: trusted && online() && visible() });
  const text = (element, value) => { if (element && element.textContent !== value) element.textContent = value; };
  function render() {
    if (!deadlineOnly) root?.querySelectorAll('[data-service-timer]').forEach(element => {
      const record = records.get(element.dataset.serviceTimer); if (!record) return;
      const timing = state(record), synchronized = timing.finished || timing.synchronized;
      text(element.querySelector('[data-service-elapsed]'), timing.valid ? formatDuration(timing.elapsedMs) : '—:—:—');
      text(element.querySelector('[data-service-minimum]'), timing.minimumMinutes == null ? 'Regra de tempo indisponível' : timing.minimumMinutes ? `Mínimo: ${timing.minimumMinutes} min` : 'Sem tempo mínimo configurado');
      text(element.querySelector('[data-service-remaining]'), timing.valid && timing.running && timing.remainingMs > 0 ? `Faltam ${formatDuration(Math.ceil(timing.remainingMs / 1000) * 1000)}` : '');
      text(element.querySelector('[data-service-timer-status]'), !synchronized ? 'Sincronizando horário com o servidor…' : !timing.valid ? 'Não foi possível confirmar o horário de início.' : timing.finished ? 'Tempo registrado na conclusão' : timing.paused ? 'Serviço pausado' : timing.canConclude ? timing.minimumMinutes ? 'Tempo mínimo cumprido' : 'Finalização disponível' : 'O serviço poderá ser finalizado após o tempo mínimo.');
      element.classList.toggle('is-ready', timing.canConclude || timing.finished && timing.valid);
      element.classList.toggle('is-unsynced', !synchronized || !timing.valid);
    });
    onChange();
  }
  function schedule() {
    stop();
    if (!trusted || !online() || !visible()) return;
    if (!deadlineOnly) {
      if ([...records.values()].some(record => record.status === 'em_andamento' && !record.pausadaEm)) timer = setInterval(render, 1000);
      return;
    }
    let remaining = Infinity;
    for (const record of records.values()) {
      const clock = state(record);
      if (clock.running && !clock.paused && clock.valid && clock.remainingMs > 0) remaining = Math.min(remaining, clock.remainingMs);
    }
    if (Number.isFinite(remaining)) timer = setTimeout(() => { render(); schedule(); }, Math.ceil(remaining));
  }
  function stop() { if (timer !== null) (deadlineOnly ? clearTimeout : clearInterval)(timer); timer = null; }
  function suspend() { trusted = false; render(); schedule(); }
  function sync(items, options = {}) {
    records = new Map((Array.isArray(items) ? items : []).map(record => [record.id, record]));
    anchor = options.anchor || getServerTimeAnchor();
    if (!usableAnchor(anchor)) {
      const observed = [...records.values()].map(record => timestamp(record.servidorAgora)).find(Number.isFinite);
      anchor = Number.isFinite(observed) ? { serverEpochMs: observed, performanceMs: performance.now() } : null;
    }
    trusted = usableAnchor(anchor) && online() && visible(); render(); schedule();
  }
  const hidden = () => { if (!visible()) suspend(); };
  const restored = event => { if (event.persisted) suspend(); };
  document.addEventListener('visibilitychange', hidden);
  window.addEventListener('offline', suspend); window.addEventListener('pagehide', suspend); window.addEventListener('pageshow', restored); window.addEventListener('zanotto:suspend', suspend);
  const controller = { sync, suspend, render, state, get synchronized() { return trusted && online() && visible(); }, destroy() {
    stop();
    document.removeEventListener('visibilitychange', hidden); window.removeEventListener('offline', suspend); window.removeEventListener('pagehide', suspend); window.removeEventListener('pageshow', restored); window.removeEventListener('zanotto:suspend', suspend);
  } };
  return window.__zanottoOwnPageController?.(controller) ?? controller;
}
