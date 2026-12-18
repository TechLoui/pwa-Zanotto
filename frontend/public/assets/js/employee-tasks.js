const [{ createManualRefresh }, { createServiceTimerController, timerMarkup }, { createWorkHelpController, workHelpMarkup }, { sortRoomsByWaiting, roomCheckinInfo, roomCheckinMarkup, roomObservedMarkup, roomServiceAuthorizedDuringStay, roomWorkClasses, roomWorkMarkup }, { createOperationRefresh }] = await Promise.all([
  import(window.APP_CONFIG.refreshCooldownModuleUrl),
  import(window.APP_CONFIG.serviceTimerModuleUrl),
  import(window.APP_CONFIG.workHelpModuleUrl),
  import(window.APP_CONFIG.roomWaitModuleUrl),
  import(window.APP_CONFIG.operationLiveModuleUrl),
]);

const OPEN = new Set(['pendente', 'em_andamento']);
const activeRequest = item => ['aguardando_aceite', 'aceito', 'em_atendimento'].includes(item?.status);
const guestJob = task => task?.origem === 'hospede' || task?.pedidoQuartoId || task?.solicitacaoHospedeId;
const timestamp = value => Number.isFinite(Date.parse(value || '')) ? Date.parse(value) : Infinity;
const fullCleaning = record => !record?.servicoId || record.servicoId === 'limpeza';
const tidyService = record => record?.servicoId === 'arrumacao';
const executing = record => ['em_andamento', 'em_atendimento'].includes(record?.status);
const occupancyDay = new Intl.DateTimeFormat('en-CA', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' });

/** Housekeeping flags and future arrivals never prove that a suite is vacant. */
export function roomCleaningAvailability(room, now = NaN) {
  if (room?.ocupacao?.aplicavel === false) return { allowed: true, unknown: false, reason: '' };
  const time = Number.isFinite(now) ? now : Date.parse(room?.servidorAgora || ''), updated = Date.parse(room?.ocupacao?.atualizadoEm || '');
  const expires = Date.parse(room?.ocupacao?.validaAte || '');
  const fresh = Number.isFinite(time) && (room?.ocupacao?.validaAte !== undefined ? Number.isFinite(expires) && expires >= time
    : Number.isFinite(updated) && updated <= time + 60000 && time - updated <= 90000
      && occupancyDay.format(new Date(time)) === occupancyDay.format(new Date(updated)));
  if (fresh && room?.ocupacao?.estado === 'livre') return { allowed: true, unknown: false, reason: '' };
  return { allowed: false, unknown: !fresh || room?.ocupacao?.estado !== 'ocupado', reason: fresh && room?.ocupacao?.estado === 'ocupado'
    ? 'Quarto ocupado. Aguarde o checkout ou uma solicitação da gestão.'
    : 'Aguardando a confirmação da ocupação para liberar a limpeza.' };
}
const cleaningRestriction = (record, room, now = NaN) => fullCleaning(record) && !executing(record) && !roomServiceAuthorizedDuringStay(record) ? roomCleaningAvailability(room, now).reason : '';

/** The work list contains only open records; the API still enforces ownership. */
export function employeeTaskEntries({ rooms = [], jobs = [], demands = [], requests = [], usuarioId, policy, now = NaN }) {
  const ownJobs = jobs.filter(job => job?.camareiraId === usuarioId && OPEN.has(job.status));
  const byRoom = new Map(rooms.map(room => [room.id, room]));
  const guestRequests = policy.servicoQuarto ? requests.filter(item => activeRequest(item) && (item.status === 'aguardando_aceite' && item.podeAceitar === true && !cleaningRestriction(item, byRoom.get(item.quartoId), now) || item.camareiraId === usuarioId && ['aceito', 'em_atendimento'].includes(item.status))) : [];
  const guestRooms = new Set(guestRequests.map(item => item.quartoId));
  const result = guestRequests.map(record => ({ type: 'pedido', id: record.id, record, blocked: cleaningRestriction(record, byRoom.get(record.quartoId), now), job: ownJobs.find(job => job.pedidoQuartoId === record.id || job.solicitacaoHospedeId === record.id), place: record.quartoNumero || 'Quarto', title: record.servicoNome || 'Serviço de quarto' }));
  if (policy.quartos) {
    const roomEntries = sortRoomsByWaiting(rooms.filter(room => room?.ativo !== false), now).filter(room => {
      const task = room.limpezaAtiva;
      const record = ownJobs.find(job => job.quartoId === room.id) || task;
      const open = room.statusLimpeza === 'sujo' || room.statusLimpeza === 'em_limpeza' || OPEN.has(record?.status);
      const blocked = cleaningRestriction(record, room, now);
      return !guestRooms.has(room.id) && open && (!blocked || executing(record) || record?.camareiraId === usuarioId || room.statusLimpeza === 'em_limpeza');
    }).map(room => { const record=ownJobs.find(job => job.quartoId === room.id) || room.limpezaAtiva || null; return { type: guestJob(record) && policy.servicoQuarto ? 'pedido' : 'quarto', id: room.id, room, record, blocked: cleaningRestriction(record, room, now), prepared: Boolean(guestJob(record) && record.camareiraId === usuarioId), place: String(room.numero || room.nome || 'Quarto'), title: record?.servicoNome || 'Limpeza' }; });
    result.push(...roomEntries);
    for (const job of ownJobs) {
      if (result.some(entry => entry.record?.id === job.id || entry.job?.id === job.id || entry.room?.id === job.quartoId)) continue;
      result.push({ type: guestJob(job) ? 'pedido' : 'quarto', id: job.id, record: job, job, blocked: cleaningRestriction(job, byRoom.get(job.quartoId), now), place: job.quartoNumero || 'Quarto', title: job.servicoNome || 'Limpeza', prepared: true });
    }
  }
  result.push(...demands.filter(record => (record?.camareiraId === usuarioId || record?.destino === 'equipe' && !record.camareiraId && record.status === 'pendente') && OPEN.has(record.status)).sort((a,b) => timestamp(a.solicitadoEm || a.criadoEm) - timestamp(b.solicitadoEm || b.criadoEm)).map(record => ({ type: record.tipo === 'avulsa' ? 'avulsa' : 'area', id: record.id, record, place: record.tipo === 'avulsa' ? record.local || 'Tarefa avulsa' : record.areaNome || 'Área adicional', title: record.titulo || 'Demanda' })));
  // Explicit tidy requests lead the cleaning queue, independently of future check-ins.
  // Eligible cleaning rooms retain check-in/waiting priority and stable personal order.
  const arrival = entry => entry.type === 'quarto' && entry.room && entry.room.statusLimpeza !== 'em_limpeza'
    && entry.record?.status !== 'em_andamento' ? roomCheckinInfo(entry.room, now) : null;
  const otherOwner = entry => Boolean((entry.record?.camareiraId && entry.record.camareiraId !== usuarioId)
    || (entry.job?.camareiraId && entry.job.camareiraId !== usuarioId));
  // Keep shared room visibility, but another employee's assignment never
  // outranks work this employee can actually accept or continue.
  const rank = entry => otherOwner(entry) ? 6 : entry.blocked ? 5 : entry.type === 'pedido' ? 0 : entry.type === 'quarto' && tidyService(entry.record) && !executing(entry.record) ? 1 : arrival(entry) ? 2
    : entry.record?.camareiraId === usuarioId || entry.job?.camareiraId === usuarioId ? 3 : 4;
  return result.map((entry,position)=>({entry,position})).sort((a,b)=>rank(a.entry)-rank(b.entry)
    || (rank(a.entry) === 1 ? timestamp(a.entry.record?.solicitadoEm) - timestamp(b.entry.record?.solicitadoEm) || String(a.entry.id).localeCompare(String(b.entry.id),'pt-BR',{numeric:true}) : 0)
    || a.position-b.position).map(item=>item.entry);
}

export function createEmployeeTasks({ usuario, empresa, state, api, getServerTimeAnchor, toast, esc, dataHora, getRoomServiceFeed, employeePermissions, tirarFoto }) {
  const root = document.getElementById('employee-tasks');
  if (!root || usuario.role !== 'camareira') return;
  const list = document.getElementById('employee-task-list'), sources = document.getElementById('employee-work-sources');
  const feedback = document.getElementById('employee-task-feedback');
  const photosDialog=document.getElementById('employee-task-photos');
  if (photosDialog) { document.body.appendChild(photosDialog);photosDialog.querySelector('[data-employee-photo-close]')?.addEventListener('click',()=>photosDialog.close()); }
  const policy = employeePermissions(usuario), uid = usuario.uid;
  let rooms = [], jobs = [], demands = [], requests = [], minPhotos = 0, filter = 'todos', busy = false, loaded = false, verified = true, generation = 0, pending = null, needsRefresh = false, feed = null, boardNeedsRender = false;
  const photoCache = new Map(), photoRefreshNeeded = new Set(), photoRefreshes = new Map();
  const photoDrafts = new Map(), draftReads = new Map(), draftRevisions = new Map(), draftChecks = new Set();
  let draftStorePending = null;
  const draftStore = () => draftStorePending ||= import(new URL('./work-drafts.js', import.meta.url).href)
    .then(module => module.createWorkDraftStore({ usuarioId: uid, empresaId: empresa?.id || usuario.empresaId }));
  function setPhotoDraft(kind, id, draft) {
    const key = `${kind}:${id}`, previous = photoDrafts.get(key);
    draftChecks.add(key);
    draftRevisions.set(key, (draftRevisions.get(key) || 0) + 1);
    if (previous && previous.capturaId !== draft?.capturaId) URL.revokeObjectURL(previous.url);
    if (!draft) photoDrafts.delete(key);
    else photoDrafts.set(key, { ...draft, url: previous?.capturaId === draft.capturaId ? previous.url : URL.createObjectURL(draft.blob) });
  }
  async function restorePhotoDrafts() {
    const ticket = generation;
    for (const [kind, record] of [...jobs.map(record => ['limpeza', record]), ...demands.map(record => ['demanda', record])]) {
      if (!own(record) || record.status !== 'em_andamento') continue;
      const key = `${kind}:${record.id}`, revision = draftRevisions.get(key) || 0;
      const localDraft = photoDrafts.get(key);
      const acknowledged = localDraft && record.fotos?.some(photo => photo.capturaId === localDraft.capturaId);
      if (draftReads.has(key) || draftChecks.has(key) && !acknowledged) continue;
      const read = {}; draftReads.set(key, read);
      try {
        const store = await draftStore(), draft = await store.read(kind, record.id);
        if (ticket !== generation || !verified || busy || (draftRevisions.get(key) || 0) !== revision) continue;
        if (draft && record.fotos?.some(photo => photo.capturaId === draft.capturaId)) {
          await store.remove(kind, record.id, draft.capturaId);
          if (ticket !== generation || !verified || busy || (draftRevisions.get(key) || 0) !== revision) continue;
          setPhotoDraft(kind, record.id, null);
        } else setPhotoDraft(kind, record.id, draft);
        renderSources(); updateControls();
      } catch { if (ticket === generation && verified) { draftChecks.add(key); updateControls(); } }
      finally {
        if (draftReads.get(key) === read) draftReads.delete(key);
        if (ticket !== generation && verified && !busy && !document.hidden) void restorePhotoDrafts();
      }
    }
  }
  const invalidatePhotos = key => { photoCache.delete(key); photoRefreshNeeded.add(key); photoRefreshes.delete(key); };
  const own = record => record?.camareiraId === uid;
  const restricted = record => !policy.quartos || Boolean(guestJob(record) && !policy.servicoQuarto);
  const restrictionFor = record => restricted(record) ? 'Seu tipo de acesso mudou. Use Ajuda para revisar este atendimento antes de iniciar.'
    : cleaningRestriction(record, rooms.find(room => room.id === record.quartoId));
  const find = (kind,id) => (kind === 'limpeza' ? jobs : demands).find(record => record.id === id && own(record));
  const endpoint = kind => kind === 'limpeza' ? 'limpezas' : 'demandas';
  const art = name => `<img src="/assets/img/icons-modern/${name}.webp" width="42" height="42" decoding="async" alt="" aria-hidden="true">`;
  const fieldTypes = [['todos','Todas','demands'], ...(policy.quartos ? [['quarto','Quartos','rooms']] : []), ...(policy.servicoQuarto ? [['pedido','Pedidos','room-service']] : []), ['area','Áreas','areas'], ['avulsa','Avulsas','demands']];
  const requestedType = new URL(location.href).searchParams.get('tipo');
  if (fieldTypes.some(([id]) => id === requestedType)) filter = requestedType;
  document.getElementById('employee-task-filters').innerHTML = fieldTypes.map(([id,label,icon]) => `<button type="button" data-employee-kind="${id}" aria-pressed="${filter === id}">${art(icon)}<span>${label}</span><strong data-employee-count="${id}">0</strong></button>`).join('');
  const timers = createServiceTimerController({ root: sources, getServerTimeAnchor, onChange: updateControls, deadlineOnly: true });
  const refresh = createManualRefresh(document.getElementById('employee-tasks-refresh'), () => load({ withFeed: true }), { label: 'Atualizar' });
  function message(text, error = false) { feedback.textContent = text; feedback.hidden = !text; feedback.classList.toggle('is-error', error); }
  const now = () => { const anchor = getServerTimeAnchor(); return anchor ? anchor.serverEpochMs + Math.max(0,performance.now()-anchor.performanceMs) : NaN; };
  function photoMarkup(kind,record) {
    const items = (photoCache.get(`${kind}:${record.id}`) || record.fotos || []).filter(photo => photo && typeof photo.id === 'string' && photo.id && typeof photo.url === 'string' && /^(?:https?:|data:image\/)/.test(photo.url));
    const count=record.fotos?.length || 0;
    const draft = photoDrafts.get(`${kind}:${record.id}`);
    const pendingPhoto = draft ? `<div class="thumb local-photo-draft"><img loading="lazy" decoding="async" src="${esc(draft.url)}" alt="Foto salva neste aparelho, ainda não enviada"><span>Foto não enviada</span></div>` : '';
    return `<div class="fotos"><div class="maid-photo-heading"><strong>Fotos do serviço</strong><span>${count}${minPhotos ? ` / ${minPhotos} obrigatória${minPhotos === 1 ? '' : 's'}` : ` enviada${count === 1 ? '' : 's'} · opcional`}</span></div><div class="fotos-thumbs">${items.map((photo,index) => `<div class="thumb"><img loading="lazy" decoding="async" src="${esc(photo.url)}" alt="Foto ${index+1} do serviço"><button type="button" data-remover="${esc(photo.id)}" data-work-source-kind="${kind}" data-work-source-id="${esc(record.id)}" aria-label="Remover foto ${index+1}">Remover</button></div>`).join('')}${pendingPhoto}</div><button type="button" ${draft ? 'data-pending-photo="true"' : ''} ${kind === 'limpeza' ? `data-foto="${esc(record.id)}"` : `data-demand-action="foto" data-id="${esc(record.id)}"`} data-work-source-kind="${kind}" data-work-source-id="${esc(record.id)}">${draft ? 'Retomar foto salva' : 'Tirar foto do serviço'}</button></div>`;
  }
  function renderSources() {
    sources.innerHTML = [...jobs.filter(record => own(record) && OPEN.has(record.status)).map(record => ['limpeza',record]), ...demands.filter(record => own(record) && OPEN.has(record.status)).map(record => ['demanda',record])].map(([kind,record]) => {
      const restriction = kind === 'limpeza' && record.status === 'pendente' ? restrictionFor(record) : '';
      return `<article ${kind === 'limpeza' ? 'data-my-cleaning-id' : 'data-demand-id'}="${esc(record.id)}" ${restriction ? `data-work-restriction="${esc(restriction)}"` : ''}>${timerMarkup(record,esc)}${photoMarkup(kind,record)}<button type="button" ${kind === 'limpeza' ? 'data-acao="iniciar"' : 'data-demand-action="iniciar"'} data-id="${esc(record.id)}" data-work-source-kind="${kind}" data-work-source-id="${esc(record.id)}">Iniciar</button><button type="button" ${kind === 'limpeza' ? 'data-acao="concluir"' : 'data-demand-action="concluir"'} data-id="${esc(record.id)}" data-work-source-kind="${kind}" data-work-source-id="${esc(record.id)}" disabled>Finalizar</button>${workHelpMarkup(record,esc,kind)}</article>`;
    }).join('');
    timers.sync([...jobs,...demands]);
    window.dispatchEvent(new CustomEvent('zanotto:work-updated',{detail:{kind:'limpeza',records:jobs}}));
    window.dispatchEvent(new CustomEvent('zanotto:work-updated',{detail:{kind:'demanda',records:demands.filter(own)}}));
  }
  function updateControls() {
    const locked = !verified || !loaded || busy || Boolean(pending);
    const busyLabel = String(busy || Boolean(pending));
    if (root.getAttribute('aria-busy') !== busyLabel) root.setAttribute('aria-busy', busyLabel);
    refresh?.setBusy(!verified || busy || Boolean(pending));
    if (!document.body.classList.contains('has-active-work')) root.querySelectorAll('[data-employee-kind],[data-employee-action],[data-work-select]').forEach(button => {
      const disabled = locked || button.dataset.unavailable === 'true';
      if (button.disabled !== disabled) button.disabled = disabled;
    });
    sources.querySelectorAll('button[data-work-source-kind]').forEach(button => {
      const kind = button.dataset.workSourceKind, record = find(kind,button.dataset.workSourceId);
      const action = button.dataset.acao || button.dataset.demandAction || (button.hasAttribute('data-foto') ? 'foto' : button.hasAttribute('data-remover') ? 'remover' : '');
      const clock = timers?.state(record);
      let disabled = locked || !record || (action === 'iniciar' ? record.status !== 'pendente' || (kind === 'limpeza' && Boolean(restrictionFor(record))) : record.status !== 'em_andamento');
      if (action === 'concluir') {
        disabled ||= !clock.synchronized || !clock.canConclude || (record.fotos?.length || 0) < minPhotos || !draftChecks.has(`${kind}:${record.id}`) || photoDrafts.has(`${kind}:${record.id}`);
      }
      if (action === 'foto' && record) disabled ||= (record.fotos?.length || 0) >= 10 && !photoDrafts.has(`${kind}:${record.id}`);
      if (button.disabled !== disabled) button.disabled = disabled;
    });
  }
  function card(entry) {
    const record = entry.record, mine = own(record), running = record?.status === 'em_andamento' || record?.status === 'em_atendimento';
    const guest = entry.type === 'pedido', directed = ['area','avulsa'].includes(entry.type), other = !mine && record?.camareiraId;
    const tidy = tidyService(record), cleaning = !directed && fullCleaning(record);
    const stateLabel = running ? 'Em execução' : entry.blocked ? 'Aguardando liberação' : other ? 'Já assumido' : mine ? 'Na sua fila' : guest ? 'Para aceitar' : directed ? 'Disponível' : record?.status === 'pendente' ? 'Solicitada' : 'Sujo';
    const icon = guest ? 'room-service' : entry.type === 'quarto' ? running ? 'progress' : 'pending' : entry.type === 'area' ? 'areas' : 'demands';
    const note = record?.descricao || record?.observacao || '';
    let action = '';
    if (entry.blocked) {
      action = '';
    } else if (directed && !mine && record.destino === 'equipe' && !record.camareiraId && record.status === 'pendente') {
      action = `<button type="button" class="btn btn-primary" data-employee-action="claim-demand" data-id="${esc(record.id)}">Assumir demanda</button>`;
    } else if (directed || entry.prepared || entry.type === 'quarto' && mine) {
      const kind = directed ? 'demanda' : 'limpeza';
      action = record.status === 'pendente' ? `<button type="button" class="btn btn-primary" data-work-select data-work-kind="${kind}" data-work-id="${esc(record.id)}">Ver detalhes</button>` : `<button type="button" class="btn btn-primary" data-employee-action="continue" data-kind="${kind}" data-id="${esc(record.id)}">Continuar</button>`;
    } else if (guest && !other) {
      const owned = entry.record.camareiraId === uid;
      action = owned ? `<button type="button" class="btn btn-primary" data-employee-action="${running ? 'continue' : 'prepare'}" data-kind="limpeza" data-id="${esc(entry.id)}" ${!running && record.podeIniciar !== true ? 'disabled data-unavailable="true"' : ''}>${running ? 'Continuar' : 'Ver detalhes'}</button>` : `<button type="button" class="btn btn-primary" data-employee-action="accept" data-id="${esc(entry.id)}">Aceitar pedido</button>`;
    } else if (!other && (record?.status === 'pendente' || !entry.room?.limpezaAtivaId && entry.room?.statusLimpeza === 'sujo')) action = `<button type="button" class="btn btn-primary" data-employee-action="claim" data-id="${esc(entry.room.id)}">Assumir ${tidy ? 'arrumação' : cleaning ? 'limpeza' : 'serviço'}</button>`;
    const service = `<div class="employee-task-service ${tidy ? 'is-tidy' : cleaning ? 'is-cleaning' : ''}">${art(tidy ? 'arrumacao' : cleaning ? 'housekeeping' : guest ? 'room-service' : directed ? entry.type === 'area' ? 'areas' : 'demands' : 'housekeeping')}<strong class="employee-task-title">${esc(entry.title)}</strong></div>`;
    return `<article class="employee-task-card${entry.type === 'quarto' || guest ? roomWorkClasses(record) : ''} ${guest ? 'is-guest' : ''} ${tidy ? 'is-tidy' : ''} ${running ? 'is-running' : ''} ${entry.blocked ? 'is-blocked' : ''}"><div class="employee-task-heading">${art(icon)}<div><span>${guest ? 'Pedido do hóspede' : entry.type === 'quarto' ? 'Quarto' : entry.type === 'avulsa' ? 'Tarefa avulsa' : 'Área adicional'}</span><h2>${esc(entry.place)}</h2></div><span class="employee-task-state ${running ? 'is-running' : mine ? 'is-own' : ''}">${esc(stateLabel)}</span></div>${service}${running && entry.room ? roomObservedMarkup(entry.room) : ''}${guest && record.agendadoParaISO ? `<time class="employee-task-schedule" datetime="${esc(record.agendadoParaISO)}">${art('schedule')}<span>${esc(dataHora(record.agendadoParaISO))}</span></time>` : ''}${entry.room && cleaning && !entry.blocked ? roomCheckinMarkup(entry.room,esc,now()) : ""}${note ? `<p class="employee-task-note">${esc(note)}</p>` : ''}${entry.blocked ? `<p class="employee-task-blocked" role="status">${esc(entry.blocked)}</p>` : ''}${entry.type === 'quarto' || guest ? roomWorkMarkup(record, esc, { showService: false }) : mine ? '<p class="employee-task-owned">Sob sua responsabilidade</p>' : ''}${action ? `<div class="employee-task-action">${action}</div>` : ''}${guest && mine && !running && !entry.blocked && record.podeIniciar !== true ? '<small class="employee-task-wait">Os detalhes abrem no horário agendado.</small>' : ''}</article>`;
  }
  function render() {
    if (document.body.classList.contains('has-active-work')) { boardNeedsRender = true; return; }
    boardNeedsRender = false;
    const entries = employeeTaskEntries({rooms,jobs,demands,requests,usuarioId:uid,policy,now:now()});
    root.querySelectorAll('[data-employee-count]').forEach(counter => { counter.textContent = entries.filter(entry => counter.dataset.employeeCount === 'todos' || entry.type === counter.dataset.employeeCount).length; });
    const visible = entries.filter(entry => filter === 'todos' || entry.type === filter);
    const unknownOccupancy = policy.quartos && ['todos','quarto'].includes(filter) && rooms.some(room => room.ativo !== false && room.statusLimpeza === 'sujo' && roomCleaningAvailability(room,now()).unknown);
    list.innerHTML = visible.length ? visible.map(card).join('') : `<div class="employee-task-empty">${art(unknownOccupancy ? 'rooms' : 'clean')}<h2>${unknownOccupancy ? 'Confirmando os quartos' : 'Nenhuma demanda disponível'}</h2><p>${unknownOccupancy ? 'Aguarde a atualização da ocupação para liberar as limpezas.' : 'Os novos serviços aparecerão aqui.'}</p></div>`;
    list.setAttribute('aria-busy',String(!loaded));
    document.getElementById('employee-tasks-count').textContent = loaded ? `${visible.length} demanda${visible.length === 1 ? '' : 's'} em aberto` : 'Carregando demandas…';
    updateControls();
  }
  async function load({ withFeed = false } = {}) {
    if (pending) {
      const replay = () => needsRefresh && verified && !document.hidden ? load({withFeed}) : undefined;
      return pending.then(replay, error => {
        if (needsRefresh && verified && !document.hidden) return load({withFeed});
        if (error.code !== 'SESSION_READ_ABORTED') throw error;
      });
    }
    if (!verified || document.hidden || busy) return;
    const ticket = generation;
    pending = (async () => {
      const currentRoomWork = [state.atendimentoAtual?.execucao,state.atendimentoAtual?.trabalho].some(pointer => pointer?.tipo === 'limpeza');
      const responses = await Promise.allSettled([policy.quartos ? api.get('/quartos') : [], policy.quartos || currentRoomWork ? api.get('/limpezas/ativas') : [], api.get('/demandas?abertas=1'), api.get('/limpezas/regras')]);
      if (ticket !== generation || !verified || document.hidden) { needsRefresh = true; return; }
      const canContinueRoom = responses[1].status === 'fulfilled' && Array.isArray(responses[1].value)
        && responses[1].value.some(record => own(record) && record.status === 'em_andamento');
      // A room map/area-list outage must not block an already running cleaning
      // or its camera. The owned record and photo requirements must be fresh.
      const failure = responses.find((response, index) => response.status === 'rejected'
        && (!canContinueRoom || index === 1 || index === 3));
      if (failure) throw failure.reason;
      const partial = responses.some(response => response.status === 'rejected');
      const result = responses.map(response => response.status === 'fulfilled' ? response.value : []);
      rooms = Array.isArray(result[0]) ? result[0] : [];
      jobs = Array.isArray(result[1]) ? result[1].filter(own) : [];
      demands = Array.isArray(result[2]) ? result[2].filter(record=>own(record)||record.destino==='equipe'&&!record.camareiraId&&record.status==='pendente') : [];
      minPhotos = Number.isInteger(result[3]?.minFotosConclusao) ? result[3].minFotosConclusao : 0;
      loaded = true; needsRefresh = false; message(partial ? 'Algumas listas não atualizaram. Seu atendimento atual está disponível.' : ''); renderSources(); render();
      void restorePhotoDrafts();
      if (document.body.classList.contains('has-active-work')) for (const [kind,record] of [...jobs.map(record=>['limpeza',record]),...demands.map(record=>['demanda',record])]) {
        if (own(record) && record.status === 'em_andamento' && record.fotos?.length) window.dispatchEvent(new CustomEvent('zanotto:work-focus',{detail:{kind,id:record.id}}));
      }
      if (withFeed && feed) await feed.refresh().catch(error => { if (ticket === generation && verified && !document.hidden && error.code !== 'SESSION_READ_ABORTED') message(error.message,true); });
    })().catch(error => { if (ticket === generation && verified && !document.hidden && error.code !== 'SESSION_READ_ABORTED') {
      loaded = false; timers.suspend(); message('Não foi possível atualizar suas demandas. Confira a conexão e tente novamente.',true);
      if (document.body.classList.contains('has-active-work')) window.dispatchEvent(new CustomEvent('zanotto:work-verification-failed', { detail: { message: 'Não foi possível sincronizar o atendimento agora.' } }));
    } throw error; }).finally(() => { pending = null; updateControls(); });
    updateControls();
    return pending;
  }
  async function syncMutation({ guest = false } = {}) {
    if (guest && feed) await feed.refreshAfterMutation().catch(error => message(error.message,true));
    await load();
  }
  async function mutate(action,success,{guest=false}={}) {
    if (!verified || !loaded || busy || pending) return;
    busy = true; updateControls();
    try { await action(); if (success) toast(success); }
    catch (error) { toast(error.message,true); message(error.message,true); }
    finally { busy = false; await syncMutation({guest}).catch(error => { if (error.code !== 'SESSION_READ_ABORTED') toast(error.message,true); }); updateControls(); }
  }
  createWorkHelpController({ api,toast,usuarioId:uid,empresaId:empresa?.id || usuario.empresaId,getRecord:find,isAvailable:record => verified && loaded && !busy && !pending && own(record),onBusy:value => { busy=value;updateControls(); },onRequested:(updated,kind) => { if (kind === 'limpeza') jobs=jobs.map(r=>r.id===updated.id?updated:r); else demands=demands.map(r=>r.id===updated.id?updated:r);renderSources();render(); } });
  root.addEventListener('click',async event => {
    const kindButton = event.target.closest('[data-employee-kind]');
    if (kindButton) { filter=kindButton.dataset.employeeKind;root.querySelectorAll('[data-employee-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b===kindButton)));render();return; }
    const button=event.target.closest('[data-employee-action]');
    if (!button || button.disabled || busy || pending || !verified || !loaded) return;
    const {employeeAction:action,id,kind}=button.dataset;
    if (action==='continue') { await load();window.dispatchEvent(new CustomEvent('zanotto:work-mutation'));return; }
    if (action==='claim') {
      let room=rooms.find(r=>r.id===id);
      if (!room || room.limpezaAtiva?.camareiraId) return;
      if (cleaningRestriction(room.limpezaAtiva,room,now())) {
        await load().catch(()=>{});room=rooms.find(r=>r.id===id);
        if (!room || room.limpezaAtiva?.camareiraId || cleaningRestriction(room.limpezaAtiva,room,now())) { if (room) message(cleaningRestriction(room.limpezaAtiva,room,now()),true);return; }
      }
      await mutate(()=>api.post('/limpezas/assumir',{quartoId:id}),'Serviço assumido. Confira os detalhes.');return;
    }
    if (action==='claim-demand') { const record=demands.find(r=>r.id===id);if(!record||record.camareiraId||record.destino!=='equipe'||record.status!=='pendente')return;await mutate(()=>api.post(`/demandas/${encodeURIComponent(id)}/assumir`,{}),'Demanda assumida. Confira os detalhes.');return; }
    const request=requests.find(item=>item.id===id);
    if (!request || (action==='accept' ? request.podeAceitar!==true || request.status!=='aguardando_aceite' : request.camareiraId!==uid || request.podeIniciar!==true || request.status!=='aceito')) return;
    await mutate(()=>api.post(`/servico-quarto/pedidos/${encodeURIComponent(id)}/${action==='accept'?'aceitar':'preparar'}`,{}),action==='accept'?'Pedido aceito':'Confira os detalhes antes de iniciar',{guest:true});
  });
  sources.addEventListener('click',async event => {
    const button=event.target.closest('[data-work-source-kind]');
    if (!button || button.disabled || !verified || !loaded || busy || pending) return;
    const kind=button.dataset.workSourceKind,id=button.dataset.workSourceId,record=find(kind,id);
    if (!record || !OPEN.has(record.status)) return;
    const action=button.dataset.acao || button.dataset.demandAction || (button.hasAttribute('data-foto')?'foto':button.hasAttribute('data-remover')?'remover':'');
    const path=`/${endpoint(kind)}/${encodeURIComponent(id)}`;
    if (action==='iniciar' && record.status==='pendente') { if (kind==='limpeza' && restrictionFor(record)) return;await mutate(()=>api.post(path+'/iniciar',{}),'Serviço iniciado');return; }
    if (action==='concluir' && record.status==='em_andamento') { const clock=timers.state(record);if (!clock.synchronized || !clock.canConclude || (record.fotos?.length||0)<minPhotos || photoDrafts.has(`${kind}:${id}`)) return;await mutate(()=>api.post(path+'/concluir',{}),'Serviço concluído',{guest:Boolean(guestJob(record))});return; }
    if (action==='remover' && record.status==='em_andamento') { invalidatePhotos(`${kind}:${id}`);await mutate(()=>api.del(path+`/fotos/${encodeURIComponent(button.dataset.remover)}`),'Foto removida');return; }
    if (action==='foto' && record.status==='em_andamento') {
      busy=true;updateControls();
      try {
        const store = await draftStore();
        let draft = photoDrafts.get(`${kind}:${id}`) || await store.read(kind,id);
        const blob = await tirarFoto({
          legenda: `${empresa?.nome || 'Casa Zanotto'} · ${kind === 'limpeza' ? 'Quarto '+record.quartoNumero : record.areaNome || record.titulo}`,
          initialPhoto: draft?.blob,
          onCapture: async image => {
            draft = await store.save(kind,id,{blob:image}); setPhotoDraft(kind,id,draft);
            if (!draft.persistent) toast('Não foi possível salvar no aparelho. Envie a foto antes de fechar o app.',true);
          },
          onRetake: async () => {
            if (draft) { const removed = await store.remove(kind,id,draft.capturaId); if (!removed && draft.persistent) throw Error('A foto ainda não pôde ser descartada.'); }
            draft = null; setPhotoDraft(kind,id,null);
          },
        });
        if (blob) {
          draft = await store.save(kind,id,{blob,capturaId:draft?.capturaId,state:'ready'}); setPhotoDraft(kind,id,draft);
          if (verified && !document.hidden) {
            await api.post(path+'/fotos?capturaId='+encodeURIComponent(draft.capturaId),blob);
            await store.remove(kind,id,draft.capturaId); setPhotoDraft(kind,id,null); invalidatePhotos(`${kind}:${id}`); toast('Foto enviada');
          } else toast(draft.persistent ? 'Foto salva no aparelho. Retome o atendimento para enviar.' : 'Foto ainda não enviada. Não feche o app até concluir o envio.',true);
        }
      } catch(error) {
        const saved = photoDrafts.get(`${kind}:${id}`);
        toast(saved?.persistent ? 'Foto salva no aparelho. Toque em Retomar foto salva para reenviar.' : error.message,true);
      }
      finally { busy=false;await load().catch(error=>toast(error.message,true));updateControls(); }
    }
  });
  window.addEventListener('zanotto:work-focus',async event => {
    const {kind,id}=event.detail||{},record=find(kind,id);
    const key=`${kind}:${id}`;
    if (!record?.fotos?.length || !verified || photoCache.has(key) && !photoRefreshNeeded.has(key) || photoRefreshes.get(key)?.ticket === generation) return;
    const cached = photoCache.has(key); if (!cached) photoCache.set(key,record.fotos);
    const ticket=generation, request={ticket}; photoRefreshes.set(key,request);
    try { const photos=await api.get(`/${endpoint(kind)}/${encodeURIComponent(id)}/fotos`);if (ticket===generation && verified && photoRefreshes.get(key) === request) { photoCache.set(key,photos);photoRefreshNeeded.delete(key);renderSources(); } }
    catch(error) { if (ticket===generation && photoRefreshes.get(key) === request && error.code !== 'SESSION_READ_ABORTED' && !cached) photoCache.delete(key); }
    finally { if (photoRefreshes.get(key) === request) photoRefreshes.delete(key); }
  });
  // Keep the last verified cards, photo previews and workflow sources readable.
  // Their controls stay locked until the foreground session and data are checked.
  const suspend=()=>{verified=false;generation++;needsRefresh=true;draftChecks.clear();for(const key of photoCache.keys())photoRefreshNeeded.add(key);timers.suspend();updateControls();};
  window.addEventListener('zanotto:suspend',suspend);
  window.addEventListener('zanotto:resume',event=>{verified=true;if (!event.detail?.initial) void load({withFeed:true}).catch(()=>{});});
  window.addEventListener('zanotto:work-refresh',()=>{if (verified && !document.hidden) void load({withFeed:true}).catch(()=>{});});
  window.addEventListener('zanotto:work-released', () => { if (boardNeedsRender) render(); else updateControls(); });
  window.addEventListener('pagehide',suspend);
  createOperationRefresh({ reload: () => load({ withFeed: true }), blocked: () => !verified || busy || Boolean(pending) });
  root.hidden=false;
  if (policy.servicoQuarto) Promise.resolve(getRoomServiceFeed()).then(shared=>{feed=shared;shared?.subscribe(response=>{if (!verified||document.hidden)return;requests=Array.isArray(response?.itens)?response.itens:[];render();});}).catch(()=>message('Os pedidos de hóspedes não puderam ser atualizados.',true));
  void load().catch(()=>{});
  const controller = { refresh: load, destroy() {
    generation++; verified = false;
    for (const draft of photoDrafts.values()) URL.revokeObjectURL(draft.url);
    photoDrafts.clear();
  } };
  return window.__zanottoOwnPageController?.(controller) ?? controller;
}
