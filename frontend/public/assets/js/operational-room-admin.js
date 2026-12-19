const { sortRoomsNumerically, roomDisplayStatus, roomWorkClasses, roomWorkMarkup, roomConditionsMarkup, roomCleaningRestriction, roomOccupancyState } = await import(globalThis.window?.APP_CONFIG?.roomWaitModuleUrl || new URL('./room-wait.js', import.meta.url).href);

const serviceIds = new Set(['limpeza', 'arrumacao']);
const states = { limpo: { label: 'Limpo', icon: 'clean' }, em_limpeza: { label: 'Limpando', icon: 'progress' }, sujo: { label: 'Sujo', icon: 'pending' } };
const text = value => typeof value === 'string' ? value.trim() : '';
let instance = 0;

export function operationalRoomIdentity(room) {
  const full = text(String(room?.numero ?? room?.nome ?? '')) || 'Quarto';
  const number = full.match(/\(\s*(\d+)\s*\)\s*$/);
  const title = number ? number[1] : full;
  let category = text(room?.tipo || (number ? full.replace(/\s*\(\s*\d+\s*\)\s*$/, '') : room?.nome || ''))
    .replace(/\s*\|\s*Pousada Casa Zanotto\s*$/i, '').replace(/\s*\|\s*/g, ' · ');
  if (category.localeCompare(full, 'pt-BR', { sensitivity: 'base' }) === 0) category = '';
  return { full, title, category };
}
export function operationalRoomState(room) {
  return roomDisplayStatus(room);
}
export function operationalRequestRooms(rooms) {
  return sortRoomsNumerically((Array.isArray(rooms) ? rooms : []).filter(room => room && typeof room.id === 'string' && room.id && room.ativo !== false));
}
export function operationalRequestServices(records) {
  return (Array.isArray(records) ? records : []).filter(service => service && serviceIds.has(service.id) && service.ativo === true)
    .filter((service, index, all) => all.findIndex(item => item.id === service.id) === index)
    .sort((a, b) => Number(a.id !== 'limpeza') - Number(b.id !== 'limpeza'));
}
export function operationalAssignableMaids(records) {
  return (Array.isArray(records) ? records : []).filter(person => person && typeof person.uid === 'string' && person.uid
    && text(person.nome) && ['livre', 'em_atendimento'].includes(person.status))
    .filter((person, index, all) => all.findIndex(item => item.uid === person.uid) === index)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
export function operationalRoomOccupied(room, now = Date.now()) {
  return roomOccupancyState(room, now) === 'ocupado';
}
const canRequest = room => Boolean(room && !roomCleaningRestriction(room) && !room.limpezaAtivaId && !['pendente', 'em_andamento'].includes(room.limpezaAtiva?.status) && operationalRoomState(room) !== 'em_limpeza');
export const operationalManageableRoom = room => Boolean(room?.limpezaAtiva?.id
  && ['pendente', 'em_andamento'].includes(room.limpezaAtiva.status) && serviceIds.has(room.limpezaAtiva.servicoId || 'limpeza')
  && room.limpezaAtiva.origem !== 'hospede' && !room.limpezaAtiva.pedidoQuartoId && !room.limpezaAtiva.solicitacaoHospedeId);

/** A room-only dispatch desk. Execution remains in Governança. No PMS calls or polling. */
export function createOperationalRoomAdmin({ root, usuario, api, toast = () => {}, createManualRefresh, esc = value => String(value ?? '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])) }) {
  if (!(root instanceof HTMLElement) || !usuario?.uid || !api?.get || !api?.post) throw new TypeError('Painel de solicitações inválido.');
  const key = `ora-${++instance}`;
  const image = (name, size = 30) => `<img src="/assets/img/icons-modern/${name}.webp" width="${size}" height="${size}" alt="" aria-hidden="true">`;
  root.classList.add('operational-room-admin');
  root.innerHTML = `<header class="ora-heading"><div><h1>Quartos <span data-ora-total>—</span></h1></div><button type="button" class="btn btn-primary ora-request" data-ora-new disabled>${image('housekeeping', 30)}<span>Solicitar serviço</span></button></header>
    <div class="ora-toolbar"><div class="ora-filters" role="group" aria-label="Filtrar quartos">${[['', 'Todos', 'rooms'], ['limpo', 'Limpos', 'clean'], ['em_limpeza', 'Limpando', 'progress'], ['sujo', 'Sujos', 'pending']].map(([value, label, icon]) => `<button type="button" data-ora-filter="${value}" aria-pressed="${value === ''}">${image(icon, 25)}<span>${label}</span><b data-ora-count="${value}">—</b></button>`).join('')}</div><button type="button" class="ora-refresh" data-ora-refresh>Atualizar</button></div>
    <p class="ora-feedback" data-ora-feedback role="status">Carregando quartos…</p><button type="button" class="btn btn-secundario ora-retry" data-ora-retry hidden>Tentar novamente</button><div class="ora-rooms" data-ora-rooms></div>
    <dialog class="ora-dialog" aria-labelledby="${key}-title"><form novalidate><header class="ora-dialog-heading"><h2 id="${key}-title">Solicitar serviço</h2><button type="button" class="ora-close" data-ora-close aria-label="Fechar solicitação"><span aria-hidden="true">×</span></button></header>
      <ol class="ora-steps" aria-label="Etapas da solicitação">${['Quarto', 'Serviço', 'Camareira'].map((label, index) => `<li data-ora-step-label="${index}"><span>${index + 1}</span>${label}</li>`).join('')}</ol>
      <div class="ora-dialog-body"><section data-ora-step="0"><h3 tabindex="-1">Qual quarto?</h3><div class="ora-room-options" data-ora-room-options></div><p class="ora-hint" data-ora-no-rooms hidden>Nenhum quarto disponível para uma nova solicitação.</p></section>
      <section data-ora-step="1" hidden><p class="ora-selected-room" data-ora-selected-room></p><h3 tabindex="-1">Qual serviço?</h3><p class="ora-occupancy-hint" data-ora-occupancy-hint hidden>Suíte ocupada. Ao solicitar, você autoriza o atendimento durante a hospedagem.</p><div class="ora-service-options" data-ora-services></div></section>
      <section data-ora-step="2" hidden><div class="ora-request-summary" data-ora-summary></div><h3 tabindex="-1">Quem vai receber?</h3><p class="ora-roster-feedback" data-ora-roster-feedback role="status"></p><button type="button" class="btn btn-secundario" data-ora-roster-retry hidden>Tentar novamente</button><div class="ora-maids" data-ora-maids></div><label class="ora-observation">Orientação <span>(opcional)</span><textarea name="observacao" rows="2" maxlength="300" placeholder="Algum cuidado especial?"></textarea></label></section></div>
      <footer class="ora-dialog-footer"><p class="ora-error" data-ora-error role="alert" hidden></p><button type="button" class="btn btn-secundario" data-ora-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-ora-next>Continuar</button><button type="submit" class="btn btn-primary" data-ora-submit hidden>Solicitar serviço</button></footer>
    </form></dialog>`;
  const $ = selector => root.querySelector(selector);
  const dialog = $('.ora-dialog'), form = dialog.querySelector('form');
  const inDialog = selector => dialog.querySelector(selector);
  // The page lifecycle owns this portal and closes it before switching tabs.
  document.body.append(dialog);
  const events = new AbortController(), listen = (element, type, listener) => element.addEventListener(type, listener, { signal: events.signal });
  let rooms = [], services = [], maids = [], filter = '', selectedRoom = '', selectedService = '', selectedMaid = '', step = 0;
  let verified = true, disposed = false, posting = false, epoch = 0, roomsLoaded = false, catalogLoaded = false, roomPending = null, rosterPending = null, rosterCache = null, rosterLoading = false;
  let manualRefresh = null;
  let requestManager = null;
  const alive = version => !disposed && verified && version === epoch;
  const roomById = id => rooms.find(room => room.id === id);
  const serviceById = id => services.find(service => service.id === id);
  const serviceAllowed = id => Boolean(serviceById(id));
  const showError = message => { const error = inDialog('[data-ora-error]'); error.textContent = message || ''; error.hidden = !message; };
  function controls() {
    $('[data-ora-new]').disabled = !verified || posting || !roomsLoaded || !services.length || !rooms.some(canRequest);
    if (manualRefresh) manualRefresh.setBusy(!verified || posting || Boolean(roomPending));
    else $('[data-ora-refresh]').disabled = !verified || posting || Boolean(roomPending);
    $('[data-ora-retry]').disabled = !verified || posting || Boolean(roomPending);
    inDialog('[data-ora-next]').disabled = posting || !verified || (step === 0 ? !canRequest(roomById(selectedRoom)) : !serviceAllowed(selectedService));
    inDialog('[data-ora-submit]').disabled = posting || !verified || rosterLoading || !canRequest(roomById(selectedRoom)) || !serviceAllowed(selectedService)
      || !maids.some(person => person.uid === selectedMaid);
    inDialog('[data-ora-back]').disabled = posting || !verified;
    inDialog('[data-ora-close]').disabled = posting;
    form.querySelectorAll('input,textarea').forEach(input => { input.disabled = posting || !verified; });
    // Safari can drop the submit click when textarea blur/change replaces the
    // button's text node between pointerdown and click. Preserve its contents
    // unless the request state actually changes.
    const submit = inDialog('[data-ora-submit]'), label = posting ? 'Solicitando…' : 'Solicitar serviço';
    if (submit.textContent !== label) submit.textContent = label;
  }
  function renderRooms() {
    $('[data-ora-total]').textContent = roomsLoaded ? rooms.length : '—';
    root.querySelectorAll('[data-ora-count]').forEach(element => { element.textContent = roomsLoaded ? (element.dataset.oraCount ? rooms.filter(room => operationalRoomState(room) === element.dataset.oraCount).length : rooms.length) : '—'; });
    const visible = rooms.filter(room => !filter || operationalRoomState(room) === filter);
    $('[data-ora-rooms]').innerHTML = visible.map(room => {
      const identity = operationalRoomIdentity(room), state = operationalRoomState(room), task = room.limpezaAtiva, owner = task?.camareiraId ? text(task.camareiraNome) || 'Camareira responsável' : '';
      const ownerLabel = task?.status === 'em_andamento' ? 'Em execução por' : 'Aguardando início por';
      return `<button type="button" class="ora-room is-${state}${roomWorkClasses(task)}${canRequest(room) || operationalManageableRoom(room) ? ' is-available' : ''}" data-ora-room="${esc(room.id)}" aria-label="${esc(canRequest(room) ? `Solicitar serviço para ${identity.full}` : `${identity.full}. ${states[state].label}${owner ? `. ${ownerLabel} ${owner}` : roomCleaningRestriction(room) === 'manutencao' ? '. Em manutenção' : roomCleaningRestriction(room) ? '. Bloqueado' : '. Serviço já solicitado'}`)}"${(!canRequest(room) && !operationalManageableRoom(room)) || !verified ? ' disabled' : ''}><span class="ora-room-top"><span>Quarto</span>${image(states[state].icon, 32)}</span><strong class="ora-room-number${identity.title.length > 8 ? ' is-name' : ''}">${esc(identity.title)}</strong>${identity.category ? `<span class="ora-room-category">${esc(identity.category)}</span>` : ''}<span class="ora-room-state">${states[state].label}</span>${roomConditionsMarkup(room, Date.now())}${roomWorkMarkup(task, esc, { restricted: Boolean(roomCleaningRestriction(room)) })}${operationalManageableRoom(room) ? '<span class="ora-room-manage">Gerenciar serviço</span>' : ''}</button>`;
    }).join('');
    if (!visible.length && roomsLoaded) $('[data-ora-rooms]').innerHTML = '<p class="ora-empty">Nenhum quarto neste filtro.</p>';
    controls();
  }
  function renderRoomOptions() {
    const available = rooms.filter(canRequest);
    inDialog('[data-ora-room-options]').innerHTML = available.map(room => {
      const identity = operationalRoomIdentity(room);
      return `<label class="ora-choice ora-room-choice"><input type="radio" name="quartoId" value="${esc(room.id)}" data-ora-room-option${selectedRoom === room.id ? ' checked' : ''}><span>${image('rooms', 30)}<strong>${esc(identity.title)}</strong>${identity.category ? `<small>${esc(identity.category)}</small>` : ''}</span></label>`;
    }).join('');
    inDialog('[data-ora-no-rooms]').hidden = available.length > 0;
  }
  function renderServices() {
    const room = roomById(selectedRoom);
    inDialog('[data-ora-occupancy-hint]').hidden = !operationalRoomOccupied(room);
    inDialog('[data-ora-services]').innerHTML = services.map(service => `<label class="ora-choice ora-service-choice"><input type="radio" name="servicoId" value="${esc(service.id)}" data-ora-service${selectedService === service.id ? ' checked' : ''}><span>${image(service.id === 'limpeza' ? 'housekeeping' : 'arrumacao', 44)}<strong>${esc(service.nome || (service.id === 'limpeza' ? 'Limpeza' : 'Arrumação'))}</strong><i aria-hidden="true"></i></span></label>`).join('');
  }
  function renderMaids() {
    inDialog('[data-ora-maids]').innerHTML = maids.map(person => {
      const busy = person.status === 'em_atendimento';
      return `<label class="ora-choice ora-maid-choice"><input type="radio" name="camareiraId" value="${esc(person.uid)}" data-ora-assignee${person.uid === selectedMaid ? ' checked' : ''}><span><strong>${esc(person.nome)}</strong><span class="ora-maid-state${busy ? ' is-busy' : ''}">${busy ? image('progress', 25) : '<i class="ora-free-check" aria-hidden="true">✓</i>'}${busy ? 'Em atendimento' : 'Livre'}</span>${busy && text(person.emAtendimento?.local) ? `<small>${esc(person.emAtendimento.local)}</small>` : ''}${person.pendentes > 0 ? `<small>${esc(String(person.pendentes))} na fila</small>` : ''}</span></label>`;
    }).join('');
    controls();
  }
  async function loadRoster({ force = false } = {}) {
    if (!verified || disposed || !dialog.open || step !== 2) return;
    const version = epoch;
    rosterLoading = true; inDialog('[data-ora-roster-feedback]').textContent = 'Consultando camareiras…'; inDialog('[data-ora-roster-retry]').hidden = true; controls();
    try {
      let records;
      if (!force && rosterCache && performance.now() - rosterCache.at < 60000) records = rosterCache.records;
      else {
        if (!rosterPending || rosterPending.epoch !== version) {
          const pending = { epoch: version, promise: null };
          pending.promise = api.get('/limpezas/responsaveis').then(response => {
            if (!Array.isArray(response?.itens)) throw new Error('Não foi possível consultar as camareiras.');
            const valid = operationalAssignableMaids(response.itens);
            if (alive(version)) rosterCache = { at: performance.now(), records: valid };
            return valid;
          }).finally(() => { if (rosterPending === pending) rosterPending = null; });
          rosterPending = pending;
        }
        records = await rosterPending.promise;
      }
      if (!alive(version) || !dialog.open || step !== 2) return;
      maids = records;
      if (!maids.some(person => person.uid === selectedMaid)) selectedMaid = '';
      inDialog('[data-ora-roster-feedback]').textContent = maids.length ? '' : 'Nenhuma camareira disponível para direcionar.';
      renderMaids();
    } catch (error) {
      if (!alive(version) || !dialog.open) return;
      maids = []; renderMaids(); inDialog('[data-ora-roster-feedback]').textContent = error.message || 'Não foi possível consultar as camareiras.'; inDialog('[data-ora-roster-retry]').hidden = false;
    } finally { if (alive(version)) { rosterLoading = false; controls(); } }
  }
  function setStep(value) {
    step = Math.min(2, Math.max(0, value)); showError('');
    if (step === 1) renderServices();
    dialog.querySelectorAll('[data-ora-step]').forEach(section => { section.hidden = Number(section.dataset.oraStep) !== step; });
    dialog.querySelectorAll('[data-ora-step-label]').forEach(label => { const position = Number(label.dataset.oraStepLabel); label.classList.toggle('is-complete', position < step); if (position === step) label.setAttribute('aria-current', 'step'); else label.removeAttribute('aria-current'); });
    inDialog('[data-ora-back]').hidden = step === 0; inDialog('[data-ora-next]').hidden = step === 2; inDialog('[data-ora-submit]').hidden = step !== 2;
    const room = operationalRoomIdentity(roomById(selectedRoom)), service = serviceById(selectedService);
    inDialog('[data-ora-selected-room]').textContent = `Quarto ${room.title}`;
    inDialog('[data-ora-summary]').innerHTML = `${image(service?.id === 'arrumacao' ? 'arrumacao' : 'housekeeping', 32)}<span>Quarto <strong>${esc(room.title)}</strong> · <strong>${esc(service?.nome || '')}</strong></span>`;
    inDialog('.ora-dialog-body').scrollTop = 0; controls();
    if (dialog.open) inDialog(`[data-ora-step="${step}"] h3`).focus({ preventScroll: true });
    if (step === 2) void loadRoster();
  }
  function open(roomId = '') {
    if (!verified || posting || disposed || !roomsLoaded || !services.length || document.body.classList.contains('has-active-work')) return;
    selectedRoom = canRequest(roomById(roomId)) ? roomId : ''; selectedService = ''; selectedMaid = ''; maids = [];
    form.reset(); renderRoomOptions(); renderServices(); renderMaids(); setStep(selectedRoom ? 1 : 0); dialog.showModal(); inDialog(`[data-ora-step="${step}"] h3`).focus({ preventScroll: true });
  }
  async function manageRoom(roomId) {
    const room = roomById(roomId), version = epoch;
    if (!operationalManageableRoom(room) || !verified || posting || disposed || document.body.classList.contains('has-active-work')) return;
    posting = true; controls();
    try {
      if (!requestManager) {
        const { createPendingServiceEditor } = await import(window.APP_CONFIG?.pendingServiceEditorModuleUrl || new URL('./pending-service-editor.js', import.meta.url).href);
        if (!alive(version)) return;
        requestManager = createPendingServiceEditor({ root, api, ownId: usuario.uid, allowCancel: true, allowComplete: true,
          getAssignees: async () => operationalAssignableMaids((await api.get('/limpezas/responsaveis')).itens) });
      }
      const updated = await requestManager.open({ ...room.limpezaAtiva, quartoNumero: room.numero }, services);
      if (alive(version) && updated) { rosterCache = null; toast(updated.status === 'concluida' ? 'Serviço feito · quarto limpo e valor a receber registrado' : updated.status === 'cancelada' ? 'Serviço cancelado' : 'Serviço atualizado'); await refresh(); }
    } catch (error) { if (alive(version)) toast(error.message || 'Não foi possível atualizar o serviço.', true); }
    finally { posting = false; if (!disposed) controls(); }
  }
  async function refresh({ forceServices = false } = {}) {
    if (disposed || !verified) return false;
    if (roomPending?.epoch === epoch) return roomPending.promise;
    const version = epoch, pending = { epoch: version, promise: null };
    pending.promise = (async () => {
      const readArray = async path => { const value = await api.get(path); if (!Array.isArray(value)) throw new Error('Resposta de atualização inválida.'); return value; };
      const results = await Promise.allSettled([readArray('/quartos'), !catalogLoaded || forceServices ? readArray('/servicos') : Promise.resolve(services)]);
      if (!alive(version)) return false;
      if (results[0].status === 'fulfilled' && Array.isArray(results[0].value)) { rooms = operationalRequestRooms(results[0].value); roomsLoaded = true; }
      if (results[1].status === 'fulfilled' && Array.isArray(results[1].value)) { services = operationalRequestServices(results[1].value); catalogLoaded = true; }
      const feedback = $('[data-ora-feedback]');
      feedback.textContent = results.some(result => result.status === 'rejected') ? 'Não foi possível atualizar tudo. Tente novamente.' : !services.length ? 'Limpeza e Arrumação estão indisponíveis no momento.' : '';
      feedback.hidden = !feedback.textContent; $('[data-ora-retry]').hidden = !results.some(result => result.status === 'rejected'); renderRooms(); return results.every(result => result.status === 'fulfilled');
    })().catch(error => { if (alive(version)) { $('[data-ora-feedback]').textContent = error.message || 'Não foi possível carregar os quartos.'; $('[data-ora-feedback]').hidden = false; $('[data-ora-retry]').hidden = false; } return false; }).finally(() => { if (roomPending === pending) roomPending = null; if (!disposed) controls(); });
    roomPending = pending; controls(); return pending.promise;
  }
  listen(root, 'click', event => {
    const filterButton = event.target.closest('[data-ora-filter]');
    if (filterButton) { filter = filterButton.dataset.oraFilter; root.querySelectorAll('[data-ora-filter]').forEach(button => button.setAttribute('aria-pressed', String(button === filterButton))); renderRooms(); return; }
    if (event.target.closest('[data-ora-new]')) open();
    const roomButton = event.target.closest('[data-ora-room]'); if (roomButton && !roomButton.disabled) {
      if (operationalManageableRoom(roomById(roomButton.dataset.oraRoom))) void manageRoom(roomButton.dataset.oraRoom);
      else open(roomButton.dataset.oraRoom);
    }
    if (event.target.closest('[data-ora-retry]') || !manualRefresh && event.target.closest('[data-ora-refresh]')) void refresh({ forceServices: true });
  });
  listen(dialog, 'click', event => {
    if (event.target.closest('[data-ora-close]') && !posting) dialog.close();
    if (event.target.closest('[data-ora-back]') && !posting) setStep(step - 1);
    if (event.target.closest('[data-ora-next]') && !inDialog('[data-ora-next]').disabled) setStep(step + 1);
    if (event.target.closest('[data-ora-roster-retry]') && !posting) void loadRoster({ force: true });
  });
  listen(dialog, 'change', event => {
    if (posting || !verified) return;
    const input = event.target;
    if (input.matches('[data-ora-room-option]')) selectedRoom = canRequest(roomById(input.value)) ? input.value : '';
    if (input.matches('[data-ora-service]')) selectedService = serviceAllowed(input.value) ? input.value : '';
    if (input.matches('[data-ora-assignee]')) selectedMaid = maids.some(person => person.uid === input.value) ? input.value : '';
    showError(''); controls();
  });
  listen(dialog, 'cancel', event => { if (posting) event.preventDefault(); });
  listen(form, 'submit', async event => {
    event.preventDefault();
    if (step !== 2 || inDialog('[data-ora-submit]').disabled || !verified || posting) return;
    const version = epoch, body = { quartoId: selectedRoom, servicoId: selectedService, camareiraId: selectedMaid, observacao: form.elements.observacao.value.trim() };
    posting = true; showError(''); controls();
    try {
      const result = await api.post('/limpezas', body);
      rosterCache = null;
      if (!alive(version)) return;
      dialog.close(); toast(result?.criada === false ? 'Este quarto já tem um serviço solicitado.' : 'Serviço direcionado'); await refresh();
    } catch (error) {
      if (alive(version) && dialog.open) {
        showError(error.message || 'Não foi possível solicitar o serviço.');
      }
    }
    finally { posting = false; if (!disposed) controls(); }
  });
  const suspend = () => { verified = false; epoch++; rosterCache = null; maids = []; selectedMaid = ''; rosterLoading = false; requestManager?.close(); if (dialog.open) dialog.close(); renderRooms(); };
  listen(window, 'zanotto:suspend', suspend); listen(window, 'zanotto:work-focus', suspend);
  listen(window, 'zanotto:resume', () => { if (disposed) return; verified = true; controls(); if (roomsLoaded) void refresh(); });
  function dispose() { if (disposed) return; disposed = true; verified = false; epoch++; events.abort(); requestManager?.dispose(); if (dialog.open) dialog.close(); dialog.remove(); }
  if (createManualRefresh) manualRefresh = createManualRefresh($('[data-ora-refresh]'), () => refresh({ forceServices: true }), { label: 'Atualizar' });
  controls();
  return { refresh, dispose, destroy: dispose, get busy() { return posting || Boolean(roomPending); } };
}
