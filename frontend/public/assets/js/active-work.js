// A validated server pointer selects the workflow. No client-side clock or job mutation here.
export function createActiveWorkCoordinator({ api, usuarioId, empresaId, getServerTimeAnchor, toast = () => {} }) {
  const main = document.getElementById('conteudo'), workspace = document.querySelector('.app-workspace');
  const surface = document.createElement('section'); surface.id = 'active-work-surface'; surface.className = 'active-work-surface'; surface.hidden = true;
  surface.setAttribute('aria-label', 'Seu atendimento atual'); surface.tabIndex = -1;
  workspace?.insertBefore(surface, main);
  // Work dialogs must remain in the top layer while the dashboard engine is hidden.
  main?.querySelectorAll('#demand-photos-dialog,#demand-confirm-dialog').forEach(dialog => {
    document.body.appendChild(dialog);
    dialog.addEventListener('close', () => { if (selected && !document.querySelector('dialog[open]')) surface.focus({ preventScroll: true }); });
  });
  const records = { limpeza: new Map(), demanda: new Map() };
  let selected = null, verified = false, generation = 0, pending = null, screen = null, screenPromise = null, renderFrame = 0, refreshing = false, returning = null;
  let renderedSnapshot = null, renderedSource = null, renderedFresh = false;
  let noteRead = null;
  const noteRevision = record => Number.isSafeInteger(record?.orientacaoRevisao) ? record.orientacaoRevisao : 0;
  const open = record => ['pendente', 'em_andamento'].includes(record?.status);
  const pointer = value => value && ['limpeza', 'demanda'].includes(value.tipo) && typeof value.id === 'string' && value.id ? { kind: value.tipo, id: value.id } : null;
  const identity = value => value ? `${value.kind}:${value.id}` : '';
  const pathFor = () => '/demandas';
  function sourceFor(value = selected) {
    if (!value) return null;
    return main?.querySelector(`[${value.kind === 'demanda' ? 'data-demand-id' : 'data-my-cleaning-id'}="${CSS.escape(value.id)}"]`) || null;
  }
  function buttons(source = sourceFor(), kind = selected?.kind) {
    if (!source) return {};
    if (kind === 'demanda') return { start: source.querySelector('[data-demand-action=iniciar]'), photo: source.querySelector('[data-demand-action=foto]'), finish: source.querySelector('[data-demand-action=concluir]'), photos: source.querySelector('[data-demand-action=fotos]') };
    return { start: source.querySelector('[data-acao=iniciar]'), photo: source.querySelector('[data-foto]'), finish: source.querySelector('[data-acao=concluir]') };
  }
  function actionState(kind, id) {
    const current = selected && selected.kind === kind && selected.id === id, source = current ? sourceFor() : null, controls = buttons(source, kind);
    const blocked = !current || !verified || !source || document.hidden;
    const photoLabel = source?.querySelector('.maid-photo-heading span,.demand-photo-summary span')?.textContent || '';
    const minimum = photoLabel.match(/\/\s*(\d+)|mínimo\s+(\d+)/i);
    return {
      busy: blocked || Boolean(returning) || source?.closest('[aria-busy=true]') != null,
      startDisabled: blocked || !controls.start || controls.start.disabled,
      photoDisabled: blocked || !controls.photo || controls.photo.disabled,
      finishDisabled: blocked || !controls.finish || controls.finish.disabled,
      minPhotos: minimum ? Number(minimum[1] || minimum[2]) : 0,
      restrictionMessage: source?.dataset.workRestriction || '',
    };
  }
  function perform(action, context) {
    if (!verified || !selected || selected.kind !== context.kind || selected.id !== context.id || document.hidden) {
      if (action === 'minibar-finish') throw new Error('Aguarde a sincronização do atendimento antes de concluir.');
      return;
    }
    if (action === 'return') return returnToStart(context);
    if (['pause', 'resume', 'minibar-catalog', 'minibar-save', 'minibar-finish'].includes(action)) return changeRoomWork(action, context);
    const source = sourceFor(), controls = buttons(source);
    let button = controls[action];
    if (action === 'remove' && source && context.photoId) button = source.querySelector(`[data-remover="${CSS.escape(context.photoId)}"]`);
    if (action === 'finish' && button && context.reposicaoVersao !== undefined) button.dataset.reposicaoVersao = String(context.reposicaoVersao);
    if (button && !button.disabled) button.click();
  }
  async function changeRoomWork(action, { kind, id, itens, versao }) {
    const snapshot = records.limpeza.get(id);
    if (kind !== 'limpeza' || snapshot?.record.status !== 'em_andamento') throw new Error('Atualize o atendimento antes de continuar.');
    if (action === 'minibar-catalog') return api.get('/limpezas/frigobar/catalogo');
    const path = `/limpezas/${encodeURIComponent(id)}`, ticket = generation;
    try {
      if (action === 'minibar-finish') {
        await api.post(path + '/concluir', { itensReposicao: itens, reposicaoVersao: versao });
        toast('Reposição concluída');
        return;
      }
      const patch = action === 'minibar-save'
        ? { reposicaoFrigobar: await api.put(path + '/frigobar', { itens, versao }) }
        : await api.post(path + '/pausa', { pausada: action === 'pause' });
      const latest = records.limpeza.get(id);
      if (ticket !== generation || selected?.id !== id || selected?.kind !== kind || !open(latest?.record)) return;
      records.limpeza.set(id, { ...latest, record: mergeRoomWork({ ...latest.record, ...patch }, latest.record),
        anchor: getServerTimeAnchor() || latest.anchor });
      showCurrent();
    } finally {
      if (ticket === generation && !document.hidden) window.dispatchEvent(new CustomEvent('zanotto:work-refresh'));
    }
  }
  function mergeRoomWork(record, previous) {
    if ((previous?.pausaVersao ?? 0) > (record.pausaVersao ?? 0)) {
      const { pausaVersao, pausadaEm, tempoPausadoMs, conclusaoLiberadaEm, temporizacaoValida } = previous;
      record = { ...record, pausaVersao, pausadaEm, tempoPausadoMs, conclusaoLiberadaEm, temporizacaoValida };
    }
    if ((previous?.reposicaoFrigobar?.versao ?? 0) > (record.reposicaoFrigobar?.versao ?? 0)) {
      record = { ...record, reposicaoFrigobar: previous.reposicaoFrigobar };
    }
    return record;
  }
  async function recheckReturnState() {
    // Fence any verification/snapshot started before the back request. A new
    // running service must never inherit the old pending screen's actions.
    generation++; verified = false; screen?.suspend();
    try {
      await verify();
      if (!document.hidden) {
        window.dispatchEvent(new CustomEvent('zanotto:work-refresh'));
        if (!selected) {
          window.scrollTo?.({ top: 0, behavior: 'instant' });
          window.dispatchEvent(new CustomEvent('zanotto:operation-idle'));
        }
      }
    } catch (error) {
      if (!document.hidden && error.code !== 'SESSION_READ_ABORTED') window.dispatchEvent(new CustomEvent('zanotto:work-verification-failed', { detail: { message: error.message } }));
      throw error;
    }
  }
  async function returnToStart(context) {
    const record = records[context.kind]?.get(context.id)?.record;
    if (returning || !record || record.camareiraId !== usuarioId || record.status !== 'pendente' || record.iniciadoEm != null) return;
    const request = { generation, kind: context.kind, id: context.id }; returning = request; screen?.update();
    try {
      await api.post('/auth/voltar-inicio', { tipo: context.kind, id: context.id });
      if (request.generation !== generation || document.hidden) return;
      await recheckReturnState();
    } catch (error) {
      // Another device may have started the service while this button was open.
      // Restore that authoritative execution instead of releasing the workflow.
      if (request.generation === generation && !document.hidden && error.status === 409) await recheckReturnState();
      throw error;
    } finally { if (returning === request) returning = null; screen?.update(); }
  }
  async function ensureScreen() {
    if (screen) return screen;
    if (!screenPromise) screenPromise = import(window.APP_CONFIG.workScreenModuleUrl).then(module => {
      screen = module.createWorkScreen({ root: surface, usuarioId, empresaId, getServerTimeAnchor, onAction: perform, getActionState: actionState });
      return screen;
    }).finally(() => { screenPromise = null; });
    return screenPromise;
  }
  function waiting(message = 'Retomando seu atendimento…', retry = false) {
    // A resumed pointer can arrive before the hidden source controller reloads.
    // Keep its last painted workflow readable, with every action suspended.
    if (screen && selected && renderedSnapshot?.record?.id === selected.id && surface.querySelector('.work-screen')) {
      screen.suspend(); return;
    }
    if (surface.querySelector('[data-work-waiting]')) return;
    // If the placeholder replaces a workflow, discard that screen's render
    // signature too; an identical record must still paint after it returns.
    screen?.hide(); renderedSnapshot = renderedSource = null; renderedFresh = false; surface.hidden = false;
    surface.replaceChildren();
    const block = document.createElement('div'); block.className = 'active-work-waiting'; block.dataset.workWaiting = '';
    const text = document.createElement('p'); text.textContent = message; text.setAttribute('role', 'status'); block.appendChild(text);
    if (retry) { const button = document.createElement('button'); button.type = 'button'; button.className = 'btn btn-secundario'; button.textContent = 'Tentar novamente'; button.addEventListener('click', () => location.reload()); block.appendChild(button); }
    surface.appendChild(block);
  }
  function release(previous = selected) {
    const completed = Boolean(previous);
    selected = null; document.body.classList.remove('has-active-work'); surface.hidden = true;
    screen?.hide({ completed });
    renderedSnapshot = renderedSource = null; renderedFresh = false;
    if (completed) window.dispatchEvent(new CustomEvent('zanotto:work-released'));
  }
  function focusEvent() { if (selected) window.dispatchEvent(new CustomEvent('zanotto:work-focus', { detail: { kind: selected.kind, id: selected.id } })); }
  function showCurrent() {
    if (!selected || !screen || surface.hidden) return;
    const snapshot = records[selected.kind].get(selected.id), source = sourceFor();
    if (!snapshot || !source || !open(snapshot.record)) { waiting(); return; }
    const fresh = verified && snapshot.generation === generation;
    if (snapshot === renderedSnapshot && source === renderedSource && fresh === renderedFresh && screen.update) { screen.update(); return; }
    renderedSnapshot = snapshot; renderedSource = source; renderedFresh = fresh;
    screen.show({ kind: selected.kind, record: snapshot.record, source, anchor: snapshot.anchor, fresh });
  }
  function queueRender() {
    if (!selected || renderFrame) return;
    renderFrame = requestAnimationFrame(() => { renderFrame = 0; showCurrent(); });
  }
  async function accept(value, ticket) {
    const previous = selected;
    selected = pointer(value?.execucao) || pointer(value?.trabalho);
    verified = true;
    if (!selected) { release(previous); return true; }
    if (location.pathname.replace(/\/$/, '') !== pathFor(selected).replace(/\/$/, '')) {
      location.replace('/demandas'); return false;
    }
    document.body.classList.add('has-active-work'); surface.hidden = false;
    if (!screen) waiting();
    await ensureScreen();
    // A late screen import belongs to the latest foreground verification.
    if (ticket !== generation || document.hidden) return false;
    surface.hidden = false; focusEvent(); showCurrent(); return true;
  }
  function verify(seed) {
    if (pending?.generation === generation) return pending.promise;
    const ticket = generation;
    const entry = { generation: ticket, promise: null };
    entry.promise = (async () => {
      const value = seed === undefined ? await api.get('/auth/execucao-ativa') : seed;
      if (ticket !== generation || document.hidden) return false;
      const accepted = await accept(value, ticket);
      return ticket === generation && !document.hidden && accepted;
    })().finally(() => { if (pending === entry) pending = null; });
    pending = entry; return entry.promise;
  }
  function refreshAfterMutation() {
    if (refreshing || document.hidden) return;
    const ticket = generation;
    refreshing = true;
    verify().catch(error => {
      if (ticket !== generation || document.hidden || error.code === 'SESSION_READ_ABORTED') return;
      verified = false; screen?.suspend();
      window.dispatchEvent(new CustomEvent('zanotto:work-verification-failed', { detail: { message: error.message } }));
    }).finally(() => { refreshing = false; });
  }
  async function refreshNotes() {
    if (!verified || document.hidden || selected?.kind !== 'limpeza') return;
    const id = selected.id, ticket = generation;
    if (noteRead?.id === id && noteRead.generation === ticket) { noteRead.again = true; return; }
    const request = { id, generation: ticket, again: false }; noteRead = request;
    try {
      const update = await api.get(`/limpezas/${encodeURIComponent(id)}/orientacao`);
      if (ticket !== generation || !verified || document.hidden || selected?.kind !== 'limpeza' || selected.id !== id || update?.id !== id) return;
      const snapshot = records.limpeza.get(id);
      if (!snapshot || !open(snapshot.record) || noteRevision(update) <= noteRevision(snapshot.record)) return;
      // Merge just the instructions. The execution clock, photos and source stay intact.
      records.limpeza.set(id, { ...snapshot, record: { ...snapshot.record, observacao: update.observacao || '',
        orientacaoRevisao: update.orientacaoRevisao, orientacaoAlteradaEm: update.orientacaoAlteradaEm } });
      queueRender(); toast('Orientações atualizadas. Confira em Detalhes.');
    } catch { /* Reconnection/focus will retry without blocking the current service. */ }
    finally {
      if (noteRead === request) noteRead = null;
      if (request.again && ticket === generation && !document.hidden) void refreshNotes();
    }
  }
  window.addEventListener('zanotto:work-updated', event => {
    const { kind, records: items } = event.detail || {};
    if (!records[kind] || !Array.isArray(items)) return;
    const next = new Map();
    for (let record of items) {
      if (record?.camareiraId !== usuarioId || typeof record.id !== 'string') continue;
      const previous = records[kind].get(record.id)?.record;
      if (kind === 'limpeza') record = mergeRoomWork(record, previous);
      if (kind === 'limpeza' && noteRevision(previous) > noteRevision(record)) record = { ...record,
        observacao: previous.observacao, orientacaoRevisao: previous.orientacaoRevisao, orientacaoAlteradaEm: previous.orientacaoAlteradaEm };
      const serverEpochMs = Date.parse(record.servidorAgora || '');
      next.set(record.id, { record, generation, anchor: Number.isFinite(serverEpochMs) ? { serverEpochMs, performanceMs: performance.now() } : getServerTimeAnchor() });
    }
    records[kind] = next;
    if (selected?.kind === kind) {
      if (next.has(selected.id) && open(next.get(selected.id).record)) {
        const record = next.get(selected.id).record;
        // A newly occupied suite can pause a queued cleaning without cancelling it.
        // Recheck the server focus so the worker can continue with other demands.
        if (verified && record.status === 'pendente' && sourceFor()?.dataset.workRestriction) refreshAfterMutation();
        focusEvent(); queueRender();
      }
      else if (verified) refreshAfterMutation();
    }
  });
  window.addEventListener('zanotto:operation-change', event => {
    if (event.detail?.collections?.includes('limpezas')) void refreshNotes();
    // The dashboard holds list refreshes during an open workflow. A queued room
    // still needs a lightweight focus check when its occupancy changes.
    if (!verified || selected?.kind !== 'limpeza' || records.limpeza.get(selected.id)?.record.status !== 'pendente'
      || !event.detail?.collections?.includes('quartos')) return;
    refreshAfterMutation();
  });
  window.addEventListener('zanotto:work-mutation', refreshAfterMutation);
  window.addEventListener('zanotto:work-conflict', refreshAfterMutation);
  window.addEventListener('zanotto:suspend', () => { generation++; verified = false; screen?.suspend(); });
  document.addEventListener('click', async event => {
    const button = event.target.closest?.('[data-work-select]');
    if (!button || button.disabled || selected || !verified) return;
    const kind = button.dataset.workKind, id = button.dataset.workId;
    const record = records[kind]?.get(id)?.record;
    if (!record || record.camareiraId !== usuarioId || record.status !== 'pendente') return;
    button.disabled = true;
    try {
      await api.post(kind === 'demanda' ? `/demandas/${encodeURIComponent(id)}/assumir` : '/limpezas/assumir', kind === 'demanda' ? {} : { quartoId: record.quartoId });
    } catch (error) { toast(error.message || 'Não foi possível abrir o atendimento. Tente novamente.', true); }
    finally { if (button.isConnected) button.disabled = false; }
  });
  document.addEventListener('click', event => {
    if (!selected) return;
    const trigger = event.target.closest?.('a,button[data-property-trigger],button[data-toggle-more],button[data-action=logout]');
    if (!trigger || trigger.closest('#active-work-surface,[data-work-help-dialog],dialog[open]')) return;
    event.preventDefault(); event.stopImmediatePropagation(); surface.focus({ preventScroll: true });
  }, true);
  new MutationObserver(changes => {
    if (changes.some(change => change.type === 'attributes' || [...change.addedNodes].some(node => node.nodeType === 1))) queueRender();
  }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });
  return { verify, suspend() { generation++; verified = false; screen?.suspend(); }, get selected() { return selected; } };
}
