const { executionTiming, formatDuration } = await import(window.APP_CONFIG?.serviceTimerModuleUrl || new URL('./service-timer.js', import.meta.url).href);
const { workHelpMarkup } = await import(window.APP_CONFIG?.workHelpModuleUrl || new URL('./work-help.js', import.meta.url).href);

const esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
const usableAnchor = value => value && Number.isFinite(value.serverEpochMs) && Number.isFinite(value.performanceMs);
const setText = (element, value) => { if (element && element.textContent !== value) element.textContent = value; };

export function createWorkScreen({ root, usuarioId, empresaId, getServerTimeAnchor = () => null, onAction = () => {}, onHelp = null, getActionState = () => ({}) }) {
  let current = null, stage = 1, trusted = false, actionPending = false, interval = null, photosSignature = null, renderSignature = null, actionError = '', focusWithin = false;
  let minibar = null, minibarOpenedFor = null;
  root.classList.add('work-screen-root');
  root.hidden = true;
  const storageKey = item => `zanotto:work-stage:${[usuarioId, empresaId, item.kind, item.record.id].map(value => encodeURIComponent(String(value || ''))).join(':')}`;
  const detailsDialog = document.createElement('dialog');
  detailsDialog.className = 'dialog work-details-dialog'; detailsDialog.setAttribute('aria-labelledby', 'work-details-title');
  detailsDialog.innerHTML = '<div class="work-details-heading"><h2 id="work-details-title" tabindex="-1">Detalhes do serviço</h2><button type="button" class="work-details-close" aria-label="Fechar detalhes">×</button></div><div data-work-details-content></div>';
  document.body.appendChild(detailsDialog);
  detailsDialog.querySelector('.work-details-close').addEventListener('click', () => detailsDialog.close());
  detailsDialog.addEventListener('close', () => { if (trusted && !root.hidden) root.querySelector('[data-work-screen-action="details"]')?.focus({ preventScroll: true }); });
  function readStage(item) { try { const saved = Number(localStorage.getItem(storageKey(item))); return [1, 2, 3].includes(saved) ? saved : null; } catch { return null; } }
  function saveStage() { if (current) try { localStorage.setItem(storageKey(current), String(stage)); } catch {} }
  function sourceButton(action) {
    if (!current?.source) return null;
    const selectors = current.kind === 'demanda'
      ? { start: '[data-demand-action="iniciar"]', photo: '[data-demand-action="foto"]', finish: '[data-demand-action="concluir"]', photos: '[data-demand-action="fotos"]' }
      : { start: '[data-acao="iniciar"]', photo: '[data-foto]', finish: '[data-acao="concluir"]' };
    return selectors[action] ? current.source.querySelector(selectors[action]) : null;
  }
  function actions() {
    const supplied = getActionState(current?.kind, current?.record.id) || {};
    return {
      ...supplied,
      busy: actionPending || supplied.busy === true,
      startDisabled: supplied.startDisabled ?? Boolean(sourceButton('start')?.disabled),
      photoDisabled: supplied.photoDisabled ?? Boolean(sourceButton('photo')?.disabled),
      finishDisabled: supplied.finishDisabled ?? Boolean(sourceButton('finish')?.disabled),
    };
  }
  function timing() {
    const anchor = current?.anchor;
    const synchronized = trusted && usableAnchor(anchor) && navigator.onLine !== false && !document.hidden;
    // The last server anchor can keep the elapsed display readable during a
    // reconnect. It cannot authorize review/finalization until verified again.
    const now = usableAnchor(anchor) ? anchor.serverEpochMs + Math.max(0, performance.now() - anchor.performanceMs) : NaN;
    const clock = executionTiming(current?.record, now);
    return { ...clock, synchronized, canConclude: synchronized && clock.canConclude };
  }
  function minimumLabel() {
    const record = current.record;
    const minimum = record.tempoMinimoMinAplicado ?? record.tempoMinimoMin;
    return Number.isInteger(minimum) && minimum >= 0 ? minimum ? `${minimum} minuto${minimum === 1 ? '' : 's'}` : 'Sem tempo mínimo' : 'Confirmado ao iniciar';
  }
  function identity() {
    if (current.kind !== 'demanda') return { label: 'Quarto', place: current.record.quartoNumero || 'Não informado', title: current.record.servicoNome || 'Limpeza' };
    return current.record.tipo === 'avulsa' ? { label: 'Tarefa avulsa', place: current.record.local || null, title: current.record.titulo || 'Tarefa' } : { label: 'Área', place: current.record.areaNome || 'Área adicional', title: current.record.titulo || 'Demanda' };
  }
  const artwork = name => new URL(`../img/icons-modern/${name}.webp`, import.meta.url).href;
  function areaArtwork() {
    if (current.record.tipo === 'avulsa') return 'demands';
    const name = String(current.record.areaNome || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    return /restaurante/.test(name) ? 'restaurant' : /recepcao/.test(name) ? 'reception' : /deck/.test(name) ? 'deck' : /moveis|mobiliario/.test(name) ? 'outdoor-furniture' : 'areas';
  }
  function renderDetails() {
    if (!current) return;
    const place = identity(), record = current.record;
    detailsDialog.querySelector('[data-work-details-content]').innerHTML = `<div class="work-details-service"><img src="${artwork(current.kind === 'demanda' ? areaArtwork() : record.servicoId === 'arrumacao' ? 'arrumacao' : 'housekeeping')}" width="46" height="46" alt=""><div><small>${esc(place.label)}${place.place ? ` ${esc(place.place)}` : ''}</small><strong>${esc(place.title)}</strong></div></div><dl class="work-details-summary"><div><dt>Tempo mínimo</dt><dd>${esc(minimumLabel())}</dd></div><div><dt>Situação</dt><dd>${record.status === 'em_andamento' ? 'Em execução' : 'Aguardando início'}</dd></div></dl>${record.descricao || record.observacao ? `<section class="work-screen-note"><h3>Orientações</h3><p>${esc(record.descricao || record.observacao)}</p></section>` : ''}`;
  }
  function openDetails() {
    if (!trusted || !current || actions().busy) return;
    renderDetails(); if (!detailsDialog.open) detailsDialog.showModal();
    detailsDialog.scrollTop = 0; detailsDialog.querySelector('h2').focus({ preventScroll: true });
  }
  const canPauseRoomWork = () => current?.kind === 'limpeza' && ['limpeza', 'arrumacao'].includes(current.record.servicoId ?? 'limpeza');
  const minibarOnly = () => current?.kind === 'limpeza' && current.record.servicoId === 'reposicao-frigobar';
  const supportsRoomExtras = () => canPauseRoomWork() || minibarOnly();
  async function openMinibar(context) {
    const [module, catalog] = await Promise.all([
      import(window.APP_CONFIG?.workMinibarModuleUrl || new URL('./work-minibar.js', import.meta.url).href),
      onAction('minibar-catalog', context),
    ]);
    if (!trusted || stage !== 3 || current?.record.id !== context.id || !Array.isArray(catalog)) return;
    minibar ||= module.createMinibarDialog({ esc });
    const finish = minibarOnly();
    minibar.open({
      catalog, record: current.record, finish,
      onSave: (itens, versao) => onAction(finish ? 'minibar-finish' : 'minibar-save', { ...context, itens, versao }),
      onClose: () => { if (trusted && current?.record.id === context.id) root.querySelector('[data-work-screen-action="minibar"]')?.focus({ preventScroll: true }); },
    });
  }
  function setStage(next) {
    if (!current || actions().busy) return;
    stage = next; actionError = ''; saveStage(); render(); schedule();
    root.querySelector('[data-work-stage-heading]')?.focus({ preventScroll: true });
    if (document.body.classList.contains('has-active-work')) window.scrollTo({ top: 0, behavior: 'instant' });
    else root.scrollIntoView?.({ block: 'start', behavior: 'auto' });
  }
  function render() {
    if (!current) return;
    const restoreFocus = root.contains(document.activeElement) || (focusWithin && document.activeElement === document.body);
    const { record } = current, place = identity();
    const simpleReposicao = minibarOnly();
    const canReturn = record.status === 'pendente' && record.iniciadoEm == null;
    const returnButton = canReturn ? '<button type="button" class="work-screen-return" data-work-screen-action="return">Voltar ao início</button>' : '';
    const serviceArtwork = record.servicoId === 'reposicao-frigobar' ? 'room-service' : record.servicoId === 'arrumacao' ? 'arrumacao' : 'housekeeping';
    const paused = Boolean(record.pausadaEm);
    const executionButton = paused
      ? '<button type="button" class="btn work-screen-primary" data-work-screen-action="resume">Retomar serviço</button>'
      : '<button type="button" class="btn work-screen-primary" data-work-screen-action="review" disabled>Finalizar</button>';
    const pauseButton = canPauseRoomWork() && !paused ? '<button type="button" class="work-screen-details-button work-screen-pause" data-work-screen-action="pause"><span aria-hidden="true">Ⅱ</span><span>Pausar</span></button>' : '';
    root.innerHTML = `<section class="work-screen" aria-labelledby="work-screen-title">
      <header class="work-screen-header">
        <div class="work-screen-identity">
          <div><p>${esc(place.label)}${place.place ? ` <strong class="work-screen-place">${esc(place.place)}</strong>` : ''}</p><h1 id="work-screen-title">${esc(place.title)}</h1></div>
          <img class="work-screen-service-icon" src="${artwork(current.kind === 'demanda' ? areaArtwork() : serviceArtwork)}" alt="" width="60" height="60">
        </div>
        ${simpleReposicao ? '' : `<ol class="work-screen-steps" aria-label="Etapas do atendimento">${['Detalhes', 'Execução', 'Conferência'].map((name, index) => `<li class="${stage === index + 1 ? 'is-current' : stage > index + 1 ? 'is-done' : ''}" ${stage === index + 1 ? 'aria-current="step"' : ''}><span>${index + 1}</span>${name}</li>`).join('')}</ol>`}
      </header>
      <div class="work-screen-body" data-work-stage="${stage}">
        ${simpleReposicao ? `<div class="work-screen-actions">
          <button type="button" class="btn work-screen-primary" data-work-screen-action="${canReturn ? 'start' : 'minibar'}"${canReturn ? '' : ' aria-haspopup="dialog"'}>Marcar produtos repostos</button>
          ${canReturn ? returnButton : workHelpMarkup(record, esc, current.kind)}
        </div>` : stage === 1 ? `<h2 class="sr-only" data-work-stage-heading tabindex="-1">Detalhes do atendimento</h2>
          <dl class="work-screen-details"><div><dt><img src="${artwork('history')}" alt="" width="28" height="28">Tempo mínimo</dt><dd>${esc(minimumLabel())}</dd></div></dl>
          ${record.descricao || record.observacao ? `<div class="work-screen-note"><h3>Orientações</h3><p>${esc(record.descricao || record.observacao)}</p></div>` : ''}
          ${actions().restrictionMessage ? `<p class="work-screen-note" role="status">${esc(actions().restrictionMessage)}</p>` : ''}
          <div class="work-screen-actions"><button type="button" class="btn work-screen-primary" data-work-screen-action="advance">Avançar</button>${returnButton}</div>`
        : stage === 2 ? `<h2 class="sr-only" data-work-stage-heading tabindex="-1">Execução do atendimento</h2>
          <div class="work-clock" data-work-clock><div class="work-clock-ring" aria-hidden="true"></div>${record.status === 'pendente' ? '<button type="button" class="work-clock-center work-start-button" data-work-screen-action="start"><strong>Iniciar</strong></button>' : '<div class="work-clock-center" role="timer" aria-label="Tempo de execução"><span class="work-clock-caption">TEMPO EM EXECUÇÃO</span><strong data-work-elapsed>—:—:—</strong><small data-work-clock-label>Conferindo horário…</small></div>'}</div>
          <div class="work-screen-actions">${record.status === 'em_andamento' ? `${executionButton}<div class="work-screen-secondary-actions"><button type="button" class="work-screen-details-button" data-work-screen-action="details" aria-haspopup="dialog"><img src="${artwork('services')}" width="23" height="23" alt=""><span>Ver detalhes</span></button>${pauseButton}${workHelpMarkup(record, esc, current.kind)}</div>` : returnButton}</div>`
        : `<h2 class="sr-only" data-work-stage-heading tabindex="-1">Conferência</h2><div class="work-screen-photos" data-work-screen-photos></div>
          ${supportsRoomExtras() ? `<button type="button" class="work-screen-minibar" data-work-screen-action="minibar" aria-haspopup="dialog"><img src="${artwork('room-service')}" width="26" height="26" alt=""><strong data-work-minibar-label>Registrar reposição</strong><span data-work-minibar-count></span></button>` : ''}
          <p class="work-screen-final-status" data-work-final-status role="status"></p>
          <div class="work-screen-actions"><button type="button" class="btn work-screen-primary" data-work-screen-action="finish" disabled>Finalizar serviço</button>${workHelpMarkup(record, esc, current.kind)}<button type="button" class="btn work-screen-back" data-work-screen-action="back">Voltar à execução</button></div>`}
      </div>
    </section>`;
    const error = document.createElement('p'); error.className = 'work-screen-error'; error.dataset.workScreenError = ''; error.setAttribute('role', 'alert'); error.hidden = true; root.querySelector('.work-screen-body').append(error);
    renderSignature = signature(); photosSignature = null;
    update();
    if (restoreFocus) root.querySelector('[data-work-stage-heading]')?.focus({ preventScroll: true });
  }
  function renderPhotos(state) {
    const target = root.querySelector('[data-work-screen-photos]');
    if (!target) return;
    let markup = state.photosHTML ?? current.source?.querySelector('.fotos')?.outerHTML;
    if (!markup) {
      const photos = current.record.fotos || [];
      const required = Number.isInteger(state.minPhotos) && state.minPhotos > 0 ? state.minPhotos : 0;
      const count = required ? `${photos.length} / ${required} obrigatória${required === 1 ? '' : 's'}` : `${photos.length} enviada${photos.length === 1 ? '' : 's'} · opcional`;
      markup = `<div class="work-proof-heading"><strong>Fotos do serviço</strong><span>${esc(count)}</span></div>${photos.length ? `<div class="work-proof-grid">${photos.map((photo, index) => `<figure>${typeof photo.url === 'string' && /^(https?:|data:image\/)/.test(photo.url) ? `<img src="${esc(photo.url)}" alt="Foto ${index + 1} do serviço">` : `<div class="work-proof-placeholder">Foto ${index + 1}<span>Registro enviado</span></div>`}${current.kind !== 'demanda' ? `<button type="button" class="btn btn-link" data-work-screen-action="remove" data-photo-id="${esc(photo.id)}">Remover foto</button>` : ''}</figure>`).join('')}</div><button type="button" class="btn btn-secundario" data-work-screen-action="photos">Ver fotos enviadas</button>` : '<p class="work-proof-empty">Nenhuma foto enviada ainda.</p>'}<button type="button" class="btn btn-secundario" data-work-screen-action="photo">${photos.length ? 'Adicionar outra foto' : 'Tirar foto do serviço'}</button>`;
    }
    if (markup === photosSignature) return;
    const activePhotoControl = target.contains(document.activeElement) ? document.activeElement.closest('[data-work-screen-action]')?.dataset.workScreenAction : null;
    photosSignature = markup; target.innerHTML = markup;
    target.querySelectorAll('[data-foto],[data-demand-action="foto"]').forEach(button => { button.dataset.workScreenAction = 'photo'; button.removeAttribute('data-foto'); button.removeAttribute('data-demand-action'); });
    target.querySelectorAll('[data-remover],[data-demand-remove-photo]').forEach(button => { button.dataset.workScreenAction = 'remove'; button.dataset.photoId = button.dataset.remover || button.dataset.demandRemovePhoto; button.removeAttribute('data-remover'); button.removeAttribute('data-demand-remove-photo'); });
    target.querySelectorAll('[data-demand-action="fotos"]').forEach(button => { button.dataset.workScreenAction = 'photos'; button.removeAttribute('data-demand-action'); });
    target.querySelectorAll('[data-service-timer]').forEach(element => element.remove());
    target.querySelectorAll('small.muted,.work-proof-empty').forEach(element => element.remove());
    target.querySelectorAll('[data-fotos]').forEach(element => element.removeAttribute('data-fotos'));
    // The source owns photo mutations; copied controls are routed through the
    // same callbacks rather than installing duplicate API handlers.
    target.querySelectorAll('button').forEach(button => { button.type = 'button'; });
    const cameraButton = target.querySelector('[data-work-screen-action="photo"]');
    if (cameraButton) {
      const hasPhotos = Boolean(current.record.fotos?.length), icon = document.createElement('img'), title = document.createElement('span');
      const pendingPhoto = cameraButton.dataset.pendingPhoto === 'true';
      cameraButton.classList.add('work-camera-card'); cameraButton.classList.toggle('has-photos', hasPhotos);
      cameraButton.setAttribute('aria-label', pendingPhoto ? 'Retomar foto salva neste aparelho' : hasPhotos ? 'Tirar outra foto com a câmera' : 'Abrir câmera para tirar foto');
      icon.src = artwork('camera-proof'); icon.alt = ''; icon.width = 64; icon.height = 64; icon.setAttribute('aria-hidden', 'true');
      title.textContent = pendingPhoto ? 'Retomar foto salva' : hasPhotos ? 'Tirar outra foto' : 'Tirar foto'; cameraButton.replaceChildren(icon, title);
    }
    if (activePhotoControl) (target.querySelector(`[data-work-screen-action="${activePhotoControl}"]:not(:disabled)`) || root.querySelector('[data-work-stage-heading]'))?.focus({ preventScroll: true });
  }
  function update() {
    if (!current || root.hidden) return;
    const state = actions(), clock = timing(), running = current.record.status === 'em_andamento';
    const clockElement = root.querySelector('[data-work-clock]');
    if (clockElement) {
      const duration = clock.minimumMinutes * 60000;
      const progress = clock.valid && duration > 0 ? Math.min(1, clock.elapsedMs / duration) : clock.canConclude ? 1 : 0;
      const angle = `${progress * 360}deg`;
      if (clockElement.style.getPropertyValue('--work-progress') !== angle) clockElement.style.setProperty('--work-progress', angle);
      clockElement.classList.toggle('is-running', running);
      clockElement.classList.toggle('is-ready', clock.synchronized && clock.canConclude);
      clockElement.classList.toggle('is-unsynced', running && (!clock.synchronized || !clock.valid));
      setText(clockElement.querySelector('[data-work-elapsed]'), clock.valid ? formatDuration(clock.elapsedMs) : '—:—:—');
      setText(clockElement.querySelector('[data-work-clock-label]'), clock.paused ? 'Pausado' : clock.synchronized && clock.canConclude ? 'Tempo mínimo cumprido' : clock.valid ? `Mínimo: ${minimumLabel()}` : 'Horário não confirmado');
    }
    const timingLabel = !running ? `Tempo mínimo: ${minimumLabel()}` : !clock.synchronized ? 'Sincronizando horário com o servidor…' : !clock.valid ? 'Não foi possível confirmar o início. Atualize sua conexão para continuar.' : clock.remainingMs > 0 ? `Faltam ${formatDuration(Math.ceil(clock.remainingMs / 1000) * 1000)} para a conferência` : 'Tudo pronto para conferir e finalizar.';
    if (stage === 3) {
      renderPhotos(state);
      const quantity = current.record.reposicaoFrigobar?.itens?.reduce((sum, item) => sum + item.quantidade, 0) || 0;
      setText(root.querySelector('[data-work-minibar-label]'), quantity ? 'Editar reposição' : 'Registrar reposição');
      setText(root.querySelector('[data-work-minibar-count]'), quantity ? `${quantity} ${quantity === 1 ? 'unidade' : 'unidades'}` : 'Opcional');
    }
    root.querySelectorAll('[data-work-screen-action]').forEach(button => {
      const action = button.dataset.workScreenAction;
      let disabled = !trusted || state.busy;
      if (action === 'return') disabled ||= current.record.status !== 'pendente' || current.record.iniciadoEm != null;
      if (action === 'start') disabled ||= running || current.record.status !== 'pendente' || state.startDisabled;
      if (action === 'review') { disabled ||= !running || !clock.synchronized || !clock.canConclude; setText(button, running && clock.valid && clock.remainingMs > 0 ? `Finalizar · ${formatDuration(Math.ceil(clock.remainingMs / 1000) * 1000)}` : 'Finalizar'); }
      if (action === 'finish') disabled ||= !running || !clock.synchronized || !clock.canConclude || state.finishDisabled;
      if (action === 'photo') disabled ||= !running || state.photoDisabled;
      if (action === 'remove') disabled ||= !running || state.photoDisabled;
      if (action === 'pause' || action === 'resume') disabled ||= !running || !clock.synchronized || !clock.valid;
      if (action === 'minibar') disabled ||= !running || !clock.canConclude;
      if (button.disabled !== disabled) button.disabled = disabled;
    });
    root.querySelectorAll('[data-work-help]').forEach(button => {
      const disabled = !trusted || state.busy;
      if (button.disabled !== disabled) button.disabled = disabled;
    });
    const finalStatus = root.querySelector('[data-work-final-status]');
    if (finalStatus) { setText(finalStatus, !clock.synchronized || !clock.valid ? timingLabel : ''); if (finalStatus.hidden === Boolean(finalStatus.textContent)) finalStatus.hidden = !finalStatus.textContent; }
    const busy = String(state.busy);
    if (root.getAttribute('aria-busy') !== busy) root.setAttribute('aria-busy', busy);
    const error = root.querySelector('[data-work-screen-error]'); if (error) { if (error.hidden !== !actionError) error.hidden = !actionError; setText(error, actionError); }
    const checklist = root.querySelector('[data-work-screen-action="minibar"]');
    if (minibarOnly() && checklist && !checklist.disabled && minibarOpenedFor !== current.record.id) {
      minibarOpenedFor = current.record.id;
      queueMicrotask(() => { if (checklist.isConnected && !checklist.disabled) checklist.click(); });
    }
  }
  async function handleClick(event) {
    if (!current) return;
    const help = event.target.closest('[data-work-help]');
    if (help && onHelp && !help.disabled) { event.stopPropagation(); onHelp({ kind: current.kind, id: current.record.id, record: current.record }); return; }
    const button = event.target.closest('[data-work-screen-action]');
    if (!button || button.disabled || actions().busy || !trusted) return;
    const action = button.dataset.workScreenAction, clock = timing();
    if (action === 'details') { openDetails(); return; }
    if (action === 'advance') { setStage(2); return; }
    if (action === 'back') { setStage(2); return; }
    if (action === 'review') { if (clock.synchronized && clock.canConclude) setStage(3); return; }
    if (action === 'return' && (current.record.status !== 'pendente' || current.record.iniciadoEm != null)) return;
    if (action === 'start' && (current.record.status !== 'pendente' || actions().startDisabled)) return;
    if (action === 'finish' && (!clock.synchronized || !clock.canConclude || actions().finishDisabled)) return;
    if (['photo', 'remove'].includes(action) && (current.record.status !== 'em_andamento' || actions().photoDisabled)) return;
    actionPending = true; actionError = ''; update();
    const context = { kind: current.kind, id: current.record.id, photoId: button.dataset.photoId,
      ...(supportsRoomExtras() ? { reposicaoVersao: current.record.reposicaoFrigobar?.versao ?? 0 } : {}) };
    try {
      if (action === 'minibar') await openMinibar(context);
      else await onAction(action, context);
    }
    catch (error) { if (error.code !== 'SESSION_READ_ABORTED') actionError = error.message || 'Não foi possível concluir a ação. Tente novamente.'; }
    finally { actionPending = false; update(); }
  }
  root.addEventListener('click', handleClick);
  const onFocusIn = () => { focusWithin = true; };
  const onFocusOut = event => { if (event.relatedTarget && !root.contains(event.relatedTarget)) focusWithin = false; };
  root.addEventListener('focusin', onFocusIn); root.addEventListener('focusout', onFocusOut);
  const onHidden = () => { if (document.hidden) suspend(); };
  const onOffline = () => suspend();
  document.addEventListener('visibilitychange', onHidden); window.addEventListener('offline', onOffline);
  function schedule() {
    if (interval !== null) clearInterval(interval);
    interval = null;
    if (!trusted || root.hidden || document.hidden || current?.record.status !== 'em_andamento') return;
    if (stage === 2 && !current.record.pausadaEm) interval = setInterval(update, 1000);
  }
  function suspend() { trusted = false; schedule(); minibar?.close(); if (detailsDialog.open) detailsDialog.close(); detailsDialog.querySelector('[data-work-details-content]').replaceChildren(); update(); }
  function signature() {
    const record = current?.record;
    // Notes are inline only on Details. During execution/review update their
    // dialog without replacing the timer, camera controls or photo previews.
    return record ? JSON.stringify([current.kind, record.id, record.status, stage, record.tipo, record.local, record.quartoNumero, record.areaNome, record.servicoId, record.servicoNome, record.titulo, record.descricao, stage === 1 ? record.observacao : null, record.tempoMinimoMin, record.tempoMinimoMinAplicado, record.pedidoCancelamento, record.pausadaEm]) : null;
  }
  function show({ kind, record, source = null, anchor = null, fresh = true }) {
    if (!record || !['pendente', 'em_andamento'].includes(record.status)) return;
    const same = current?.kind === kind && current?.record.id === record.id;
    if (!same && detailsDialog.open) detailsDialog.close();
    if (!same || record.pausadaEm || !fresh) minibar?.close();
    const candidate = anchor || getServerTimeAnchor();
    const observed = Date.parse(record.servidorAgora || '');
    const clockAnchor = usableAnchor(candidate) ? { ...candidate } : same && usableAnchor(current.anchor) ? current.anchor : Number.isFinite(observed) ? { serverEpochMs: observed, performanceMs: performance.now() } : null;
    current = { kind, record, source, anchor: clockAnchor };
    if (!same) { stage = readStage(current) || (record.status === 'em_andamento' ? 2 : 1); actionError = ''; }
    stage = record.status === 'pendente' ? Math.min(stage, 2) : Math.max(stage, 2);
    if (minibarOnly()) stage = record.status === 'em_andamento' ? 3 : 1;
    if (record.pausadaEm) stage = 2;
    trusted = fresh;
    if (!trusted) { if (detailsDialog.open) detailsDialog.close(); detailsDialog.querySelector('[data-work-details-content]').replaceChildren(); }
    root.hidden = false; saveStage(); if (renderSignature !== signature()) render(); else update(); if (detailsDialog.open) renderDetails(); schedule();
  }
  function hide({ completed = false } = {}) {
    if (completed && current) try { localStorage.removeItem(storageKey(current)); } catch {}
    minibar?.close();
    minibarOpenedFor = null;
    if (interval) clearInterval(interval); interval = null; root.hidden = true; trusted = false; if (detailsDialog.open) detailsDialog.close(); detailsDialog.querySelector('[data-work-details-content]').replaceChildren(); current = null; photosSignature = null; renderSignature = null; focusWithin = false; root.replaceChildren();
  }
  return { show, suspend, hide, update, destroy() { hide(); minibar?.destroy(); detailsDialog.remove(); root.removeEventListener('click', handleClick); root.removeEventListener('focusin', onFocusIn); root.removeEventListener('focusout', onFocusOut); document.removeEventListener('visibilitychange', onHidden); window.removeEventListener('offline', onOffline); } };
}
