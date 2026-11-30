import { createWorkHelpController, workHelpMarkup, cancellationRequestMarkup } from './work-help.js';
import { createRecurringDemands } from './recurring-demands.js';

export function createDemandsPage({ usuario, empresa, api, getServerTimeAnchor, toast, esc, dataHora, animateNumber, createWizard, createManualRefresh, createServiceTimerController, timerMarkup, formatDuration, tirarFoto, employeeCanManage }) {
  const page = document.getElementById('demands-page');
  const manager = employeeCanManage(usuario, 'demandas') && (usuario.role !== 'camareira' || location.pathname.replace(/\/$/,'') === '/gestao/demandas');
  const limitedManager=usuario.role==='camareira'&&manager;
  page.dataset.manager = String(manager);
  const $ = id => document.getElementById(id);
  const openStatuses = ['pendente', 'em_andamento'];
  const label = { pendente: 'Aguardando início', em_andamento: 'Em execução', concluida: 'Concluída', cancelada: 'Cancelada' };
  let demands = [], areas = [], maids = [], roomJobs = [], minPhotos = 0, filter = 'abertas', kindFilter = 'todos', section = 'tasks', creationType = 'area';
  let busy = false, loading = null, verified = false, sessionVerified = true, generation = 0, editingArea = null, assigning = null, confirmAction = null;
  let creationKey = null, focusReturn = null, focusedDemandId = null;
  const list = $('demands-list');
  const recurring=createRecurringDemands({root:page,api,esc,toast,dataHora,createWizard,getCatalog:()=>({areas,maids}),getReady:()=>verified&&sessionVerified&&!busy&&!loading});
  const timers = createServiceTimerController({ root: list, getServerTimeAnchor, onChange: updateControls });
  const normalize = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const areaIcon = name => {
    const value = normalize(name);
    if (/restaurante/.test(value)) return 'restaurant';
    if (/recepcao/.test(value)) return 'reception';
    if (/deck/.test(value)) return 'deck';
    if (/moveis|mobiliario/.test(value)) return 'outdoor-furniture';
    return 'areas';
  };
  const active = demand => openStatuses.includes(demand.status);
  const own = demand => demand.camareiraId === usuario.uid;
  const photoCount = demand => (demand.fotos || []).length;
  const field = (form, name) => form.elements.namedItem(name);
  const value = (form, name) => { const input = field(form, name); return input?.type === 'radio' ? input.checked ? input.value : '' : input?.value || ''; };
  const selectedArea = () => areas.find(area => area.id === value(demandForm, 'areaId'));
  const selectedMaid = id => maids.find(maid => maid.uid === id);
  const employeeType = person => person.tipoFuncionarioNome || (person.tipoFuncionarioId && person.tipoFuncionarioId !== 'camareira' ? 'Funcionário' : 'Camareira');
  const isAvulsa = record => record.tipo === 'avulsa';
  const money = amount => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(amount) || 0);
  const inActivity = id => [...demands,...roomJobs].some(record => record.camareiraId === id && record.status === 'em_andamento');
  function feedback(message, error = false) {
    $('demands-feedback').textContent = message;
    $('demands-feedback').hidden = !message;
    $('demands-feedback').classList.toggle('is-error', error);
  }
  function showError(id, error) { $(id).textContent = error.message || String(error); $(id).hidden = false; }
  function setBusy(next) {
    busy = next;
    page.setAttribute('aria-busy', String(next));
    page.querySelectorAll('[data-demand-filter], [data-demand-kind], [data-demand-tab], #demands-new, #tasks-new, #areas-new, #demands-search').forEach(control => control.disabled = next || !verified || Boolean(loading));
    refresh.setBusy(next || !sessionVerified || Boolean(loading));
    updateDialogs();
    updateControls();
  }
  function updateDialogs() {
    const blocked = busy || !verified || Boolean(loading);
    document.querySelectorAll('.demands-dialog').forEach(dialog => dialog.querySelectorAll('input, textarea, select, button').forEach(control => {
      control.disabled = control.hasAttribute('data-demand-close') ? busy : blocked;
    }));
    applyCreationType(blocked);
  }
  function updateControls() {
    list.querySelectorAll('[data-demand-action], [data-work-help], [data-work-review], [data-work-select]').forEach(button => {
      const demand = demands.find(item => item.id === (button.dataset.id || button.dataset.workId));
      if (!demand) return;
      let disabled = busy || !verified || Boolean(loading);
      if (button.dataset.demandAction === 'foto') disabled ||= photoCount(demand) >= 10;
      if (button.dataset.demandAction === 'concluir') {
        const timing = timers.state(demand), missing = Math.max(0, minPhotos - photoCount(demand));
        disabled ||= !timing.synchronized || !timing.canConclude || missing > 0;
        button.textContent = !timing.synchronized ? 'Sincronizando tempo…' : !timing.valid ? 'Atualize para conferir o tempo' : missing ? `Envie ${missing} foto${missing === 1 ? '' : 's'} para finalizar` : timing.remainingMs > 0 ? `Aguarde ${formatDuration(Math.ceil(timing.remainingMs / 1000) * 1000)}` : 'Finalizar demanda';
      }
      button.disabled = disabled;
    });
    $('areas-list').querySelectorAll('button').forEach(button => button.disabled = busy || !verified || Boolean(loading));
  }
  function option(name, id, title, subtitle, checked = false) {
    return `<label class="demand-choice"><input type="radio" name="${esc(name)}" value="${esc(id)}" ${checked ? 'checked' : ''}><span><strong>${esc(title)}</strong><small>${esc(subtitle)}</small></span></label>`;
  }
  function recipients(name, selected = '', type = '') {
    const filtered = maids.filter(person => !type || (person.tipoFuncionarioId || 'camareira') === type);
    return filtered.length ? filtered.map(person => option(name, person.uid, person.nome, `${employeeType(person)}${inActivity(person.uid) ? ' · Em atividade, entra na fila pessoal' : ''}`, person.uid === selected)).join('')
      : '<p class="demands-field-note">Nenhum funcionário ativo neste tipo. Confira a equipe antes de direcionar.</p>';
  }
  function setSection(next) {
    if (next === 'areas' && !manager) return;
    section = next;
    page.querySelectorAll('[data-demand-tab]').forEach(button => {
      const selected = button.dataset.demandTab === next;
      button.setAttribute('aria-selected', String(selected)); button.tabIndex = selected ? 0 : -1;
    });
    $('demands-panel-tasks').hidden = next !== 'tasks'; $('demands-panel-areas').hidden = next !== 'areas';
    $('demands-panel-recurrences').hidden = next !== 'recurrences';
    $('recurrences-new').hidden=!manager||next!=='recurrences';if(next==='recurrences')void recurring.show();
    $('demands-new').hidden = !manager || next !== 'tasks'; $('tasks-new').hidden = !manager || next !== 'tasks'; $('areas-new').hidden = !manager || next !== 'areas';
  }
  function countsFor(record, key) {
    if (key === 'abertas') return active(record);
    return record.status === key;
  }
  function renderDemands() {
    const matchingKind = record => kindFilter === 'todos' || (isAvulsa(record) ? 'avulsa' : 'area') === kindFilter;
    page.querySelectorAll('[data-demand-count]').forEach(counter => animateNumber(counter, demands.filter(record => matchingKind(record) && countsFor(record, counter.dataset.demandCount)).length, { format: 'integer' }));
    const query = normalize($('demands-search').value);
    const visible = demands.filter(record => matchingKind(record) && countsFor(record, filter) && (!query || normalize([record.areaNome, record.local, record.titulo, record.descricao, record.camareiraNome].join(' ')).includes(query)));
    $('demands-caption').textContent = `${visible.length} demanda${visible.length === 1 ? '' : 's'}${!manager && ['concluida', 'cancelada'].includes(filter) ? ' do seu histórico' : ''}`;
    list.innerHTML = visible.length ? visible.map(record => {
      const mine = own(record), unassigned = !record.camareiraId && record.status === 'pendente';
      const canPhotos = manager && !limitedManager || mine;
      const shared=unassigned&&record.destino==='equipe';
      const status = unassigned ? shared?'Disponível para a equipe':'Definir responsável' : label[record.status] || record.status;
      return `<article class="demand-card ${mine ? 'is-own' : ''}" data-demand-id="${esc(record.id)}" tabindex="-1">
        <div class="demand-card-top"><img src="/assets/img/icons-modern/${isAvulsa(record) ? 'demands' : areaIcon(record.areaNome)}.webp" width="40" height="40" alt="" aria-hidden="true"><span class="demand-status demand-status-${esc(record.status)}">${esc(status)}</span></div>
        <p class="demand-area-label">${isAvulsa(record) ? 'Tarefa avulsa' : esc(record.areaNome || 'Área adicional')}</p><h2>${esc(record.titulo)}</h2>${isAvulsa(record) && record.local ? `<p class="demand-location">Local: ${esc(record.local)}</p>` : ''}<p class="demand-description">${esc(record.descricao || '')}</p>
        <div class="demand-assignee"><span class="demand-avatar" aria-hidden="true">${esc((record.camareiraNome || '!').slice(0, 1))}</span><div><strong>${mine ? 'Sob sua responsabilidade' : esc(record.camareiraNome || (shared?'Equipe elegível':'Sem responsável'))}</strong><span>${record.camareiraId ? mine ? esc(usuario.nome) : 'Responsável pela demanda' : shared?'A primeira pessoa do tipo que assumir fica responsável':'A gestão precisa direcionar esta demanda'}</span></div></div>
        <div class="demand-card-details"><span>${isAvulsa(record) ? `Adicional · ${esc(money(record.valor ?? record.valorAplicado))}` : 'Sem adicional · R$ 0,00'}</span><span>${esc(dataHora(record.concluidoEm || record.solicitadoEm || record.criadoEm))}</span></div>
        ${manager && record.camareiraId ? `<p class="demand-notification ${record.notificacao?.enviado === true ? 'is-accepted' : ''}">${record.notificacao ? record.notificacao.enviado === true ? 'Aviso aceito pelo disparador' : `Aviso não enviado: ${esc(record.notificacao.motivo || 'Confira a conexão do WhatsApp')}` : 'Sem resultado de aviso registrado'}</p>` : ''}
        ${(manager || mine) && record.status === 'em_andamento' || record.status === 'concluida' ? timerMarkup(record, esc) : ''}
        ${mine && record.status === 'pendente' ? '<p class="demand-task-hint">Inicie quando começar. O contador continua ao fechar o app.</p>' : ''}
        ${mine && record.status === 'em_andamento' ? `<div class="demand-photo-summary"><strong>Registro do cuidado</strong><span>${photoCount(record)} foto${photoCount(record) === 1 ? '' : 's'}${minPhotos ? ` · mínimo ${minPhotos}` : ' · opcional'}</span></div>` : ''}
        ${manager && !limitedManager ? cancellationRequestMarkup(record, esc, { kind: 'demanda', review: true, formatTime: dataHora }) : ''}
        <div class="demand-card-actions">
          ${!manager && mine && record.status === 'pendente' ? `<button type="button" class="btn btn-primary" data-work-select data-work-kind="demanda" data-work-id="${esc(record.id)}">Ver detalhes</button><button type="button" data-demand-action="iniciar" data-id="${esc(record.id)}" hidden>Iniciar demanda</button>` : ''}
          ${!manager && mine && record.status === 'em_andamento' ? `<button type="button" class="btn btn-secundario" data-demand-action="foto" data-id="${esc(record.id)}" ${photoCount(record) >= 10 ? 'disabled' : ''}>Tirar foto do cuidado</button><button type="button" class="btn btn-sucesso" data-demand-action="concluir" data-id="${esc(record.id)}" disabled>Finalizar demanda</button>${workHelpMarkup(record, esc, 'demanda')}` : ''}
          ${canPhotos && photoCount(record) ? `<button type="button" class="btn btn-link" data-demand-action="fotos" data-id="${esc(record.id)}">Ver fotos (${photoCount(record)})</button>` : ''}
          ${manager && record.status === 'pendente' ? `<button type="button" class="btn btn-secundario" data-demand-action="atribuir" data-id="${esc(record.id)}">${record.camareiraId ? 'Alterar responsável' : 'Direcionar demanda'}</button>` : ''}
          ${!limitedManager && manager && active(record) && record.pedidoCancelamento?.status !== 'pendente' ? `<button type="button" class="btn btn-link demand-cancel" data-demand-action="cancelar" data-id="${esc(record.id)}">Cancelar demanda</button>` : ''}
        </div>
      </article>`;
    }).join('') : `<div class="demands-empty"><img src="/assets/img/icons-modern/${filter === 'concluida' ? 'clean' : 'demands'}.webp" width="62" height="62" alt="" aria-hidden="true"><h2>${query ? 'Nenhuma demanda encontrada' : filter === 'concluida' ? 'Nenhuma demanda concluída' : 'Nenhuma demanda por aqui'}</h2><p>${query ? 'Tente buscar por outra tarefa ou orientação.' : manager ? 'Direcione uma tarefa ou um cuidado para uma área da casa.' : 'As demandas direcionadas para você aparecem aqui.'}</p></div>`;
    list.setAttribute('aria-busy', 'false'); timers.sync(demands); updateControls();
    window.dispatchEvent(new CustomEvent('zanotto:work-updated', { detail: { kind: 'demanda', records: demands } }));
  }
  createWorkHelpController({
    api, toast,
    getRecord: (kind, id) => kind === 'demanda' ? demands.find(record => record.id === id) : null,
    isAvailable: record => verified && !busy && !loading && (manager || own(record)),
    onBusy: setBusy,
    onRequested: updated => { demands = demands.map(record => record.id === updated.id ? updated : record); renderDemands(); },
    onReviewed: updated => { demands = demands.map(record => record.id === updated.id ? updated : record); renderDemands(); },
  });
  function renderAreas() {
    $('areas-list').innerHTML = areas.length ? areas.map(area => `<article class="area-card ${area.ativo === false ? 'is-inactive' : ''}"><div class="area-card-heading"><img src="/assets/img/icons-modern/${areaIcon(area.nome)}.webp" width="40" height="40" alt="" aria-hidden="true"><span class="badge ${area.ativo === false ? 'st-neutro' : 'st-limpo'}">${area.ativo === false ? 'Inativa' : 'Ativa'}</span></div><h2>${esc(area.nome)}</h2><div class="area-card-facts"><span>Tempo mínimo <strong>${esc(String(area.tempoMinimoMin ?? 5))} min</strong></span><span>Valor adicional <strong>R$ 0,00</strong></span></div><div class="area-card-actions"><button type="button" class="btn btn-secundario" data-area-edit="${esc(area.id)}">Editar área</button><button type="button" class="btn btn-link" data-area-toggle="${esc(area.id)}">${area.ativo === false ? 'Reativar' : 'Desativar'}</button></div></article>`).join('') : '<div class="demands-empty"><h2>Cadastre os espaços da casa</h2><p>As áreas cadastradas ficam disponíveis para novas demandas.</p></div>';
  }
  async function load({ catalog = true } = {}) {
    if (loading) return loading.then(() => {
      // A snapshot fetched before a suspension is discarded; a verified resume
      // obtains a fresh one after that request settles, without parallel polls.
      if (!verified && sessionVerified && !document.hidden) return load({ catalog });
    });
    const version = generation;
    verified = false; timers.suspend(); setBusy(busy);
    loading = (async () => {
      refresh.setBusy(true); list.setAttribute('aria-busy', 'true');
      const jobs = [api.get(limitedManager?'/demandas?gestao=1':'/demandas')];
      if (catalog) jobs.push(manager ? api.get('/areas') : Promise.resolve([]), api.get('/limpezas/regras'), manager ? api.get('/usuarios/operacionais') : Promise.resolve([]), manager ? api.get(limitedManager?'/limpezas/responsaveis':'/limpezas/ativas') : Promise.resolve([]));
      const result = await Promise.all(jobs);
      if (version !== generation || !sessionVerified || document.hidden) return;
      demands = manager ? result[0] : result[0].filter(record => own(record));
      if (catalog) { areas = result[1]; minPhotos = result[2].minFotosConclusao || 0; maids = result[3].filter(person => person.role === 'camareira' && person.ativo === true && (!limitedManager || (person.funcaoOperacional ? person.funcaoOperacional === 'camareira' : !person.tipoFuncionarioId || person.tipoFuncionarioId === 'camareira'))); roomJobs = limitedManager?(result[4].itens||[]).filter(p=>p.status==='em_atendimento').map(p=>({camareiraId:p.uid,status:'em_andamento'})):result[4]; }
      verified = true;
      renderDemands(); renderAreas(); feedback('');
    })().catch(error => {
      if (version !== generation) return;
      verified = false; list.setAttribute('aria-busy', 'false'); timers.suspend(); feedback(error.message || 'Não foi possível carregar as demandas. Atualize para tentar de novo.', true); throw error;
    }).finally(() => { loading = null; setBusy(busy);if(section==='recurrences'&&verified)void recurring.show(); });
    return loading;
  }
  async function mutate(action, success, { catalog = false } = {}) {
    if (busy || !verified) return;
    setBusy(true);
    try { await action(); if (success) toast(success); await load({ catalog }); }
    catch (error) { toast(error.message, true); if ([403, 404, 409].includes(error.status)) await load({ catalog: false }).catch(() => {}); }
    finally { setBusy(false); }
  }
  const refresh = createManualRefresh($('demands-refresh'), () => busy ? Promise.resolve() : load().then(()=>section==='recurrences'?recurring.show({force:true}):undefined).catch(() => {}), { label: 'Atualizar' });
  const demandForm = $('demand-create-form'), areaForm = $('area-create-form'), assignForm = $('demand-assign-form');
  const demandDialog = $('demand-create-dialog'), areaDialog = $('area-create-dialog');
  function applyCreationType(blocked = busy || !verified || Boolean(loading)) {
    if (!demandForm) return;
    const avulsa = creationType === 'avulsa';
    $('demand-area-fields').hidden = avulsa; $('demand-task-pricing-fields').hidden = !avulsa;
    $('demand-area-fields').querySelectorAll('input').forEach(input => input.disabled = blocked || avulsa);
    $('demand-task-pricing-fields').querySelectorAll('input').forEach(input => input.disabled = blocked || !avulsa);
    $('demand-task-local-field').hidden = !avulsa; field(demandForm,'local').disabled = blocked || !avulsa;
  }
  const demandWizard = createWizard(demandForm, { errorElement: $('demand-create-error'), validateStep(index) {
    if (index === 0 && creationType === 'area' && !selectedArea()) return 'Escolha uma área para continuar.';
    if (index === 2 && !selectedMaid(value(demandForm, 'camareiraId'))) return 'Escolha o funcionário responsável para continuar.';
    return true;
  }, onReview() {
    const person = selectedMaid(value(demandForm,'camareiraId'));
    const preview = { area: creationType === 'avulsa' ? value(demandForm,'local').trim() || 'Não informado' : selectedArea()?.nome, titulo: value(demandForm, 'titulo').trim(), descricao: value(demandForm, 'descricao').trim(), camareira: person?.nome || 'Selecione a pessoa responsável', valor: creationType === 'avulsa' ? money(value(demandForm,'valor')) : money(0), tempo: `${creationType === 'avulsa' ? Number(value(demandForm,'tempoMinimoMin')) : selectedArea()?.tempoMinimoMin ?? 5} min` };
    Object.entries(preview).forEach(([key, content]) => demandDialog.querySelector(`[data-demand-review="${key}"]`).textContent = content || '—');
    $('demand-review-queue').textContent = `Entra na fila de ${person?.nome || 'quem foi escolhido'}. A pessoa inicia após terminar a atividade atual.`;
  } });
  function openDialog(dialog, trigger) { focusReturn = trigger || document.activeElement; dialog.showModal(); }
  function closeDialog(dialog) { if (!busy) dialog.close(); }
  document.querySelectorAll('[data-demand-close]').forEach(button => button.addEventListener('click', () => closeDialog($(button.dataset.demandClose))));
  document.querySelectorAll('.demands-dialog').forEach(dialog => {
    dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
    dialog.addEventListener('close', () => { if (!busy && focusReturn?.isConnected) focusReturn.focus({ preventScroll: true }); });
  });
  function dialogBusy(dialog, wizard, next) {
    wizard?.setBusy(next); dialog.setAttribute('aria-busy', String(next));
    if (!next) wizard?.setBusy(false);
    updateDialogs();
  }
  function openDemand(type, trigger) {
    if (busy || loading || !verified || !manager) return;
    creationType = type; demandForm.reset(); creationKey = crypto.randomUUID(); $('demand-create-error').hidden = true;
    const avulsa = type === 'avulsa';
    $('demand-create-title').textContent = avulsa ? 'Nova tarefa avulsa' : 'Nova demanda de área';
    $('demand-context-title').textContent = avulsa ? 'Qual tarefa precisa ser feita?' : 'Onde precisa de cuidado?';
    $('demand-execution-title').textContent = avulsa ? 'Valor e tempo desta tarefa' : 'O que precisa ser feito?';
    $(avulsa ? 'demand-task-description-host' : 'demand-area-description-host').appendChild($('demand-work-fields'));
    const labels = demandForm.querySelectorAll('[data-wizard-label]'); labels[0].textContent = avulsa ? 'Cuidado' : 'Área'; labels[1].textContent = avulsa ? 'Execução' : 'Cuidado';
    demandDialog.querySelector('[data-demand-place-label]').textContent = avulsa ? 'Local' : 'Área';
    const available = areas.filter(area => area.ativo !== false);
    $('demand-area-options').innerHTML = available.map(area => option('areaId', area.id, area.nome, 'Sem adicional · R$ 0,00')).join('');
    $('demand-no-areas').hidden = available.length > 0;
    const staffTypes = new Map(maids.map(person => [person.tipoFuncionarioId || 'camareira',employeeType(person)]));
    $('demand-recipient-type').innerHTML = '<option value="">Todos os tipos</option>' + [...staffTypes].map(([id,name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
    $('demand-recipient-options').innerHTML = recipients('camareiraId');
    $('demand-personal-queue-note').textContent = 'A demanda entra na fila pessoal do funcionário escolhido.';
    demandWizard.reset(); applyCreationType(); openDialog(demandDialog, trigger);
  }
  $('demands-new').addEventListener('click', () => openDemand('area',$('demands-new')));
  $('tasks-new').addEventListener('click', () => openDemand('avulsa',$('tasks-new')));
  $('demand-recipient-type').addEventListener('change', () => { $('demand-recipient-options').innerHTML = recipients('camareiraId','',$('demand-recipient-type').value); $('demand-personal-queue-note').textContent = 'Escolha a pessoa responsável.'; });
  $('demand-recipient-options').addEventListener('change', () => { const person = selectedMaid(value(demandForm,'camareiraId')); $('demand-personal-queue-note').textContent = person ? `Entra na fila de ${person.nome}${inActivity(person.uid) ? '; inicia após terminar a atividade atual' : '. Uma atividade por vez'}.` : 'Escolha a pessoa responsável.'; });
  demandForm.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !verified || !manager || !demandWizard.isLast()) return;
    if (!selectedMaid(value(demandForm, 'camareiraId'))) { showError('demand-create-error', new Error('Escolha o funcionário responsável.')); return; }
    const body = { tipo: creationType, titulo: value(demandForm, 'titulo').trim(), descricao: value(demandForm, 'descricao').trim(), camareiraId: value(demandForm, 'camareiraId'), chaveUnica: creationKey };
    if (creationType === 'avulsa') { body.valor = Number(value(demandForm,'valor')); body.tempoMinimoMin = Number(value(demandForm,'tempoMinimoMin')); if (value(demandForm,'local').trim()) body.local = value(demandForm,'local').trim(); }
    else body.areaId = value(demandForm,'areaId');
    setBusy(true); dialogBusy(demandDialog, demandWizard, true); $('demand-create-error').hidden = true;
    try { await api.post('/demandas', body); demandDialog.close(); toast('Demanda solicitada'); await load({ catalog: false }).catch(() => toast('Demanda criada. Atualize para conferir.', true)); }
    catch (error) { showError('demand-create-error', error); }
    finally { setBusy(false); dialogBusy(demandDialog, demandWizard, false); if (!demandDialog.open) $('demands-new').focus({ preventScroll: true }); }
  });
  function openArea(area = null, trigger = $('areas-new')) {
    if (busy || loading || !verified || !manager) return;
    editingArea = area?.id || null; areaForm.reset(); $('area-create-error').hidden = true;
    field(areaForm, 'nome').value = area?.nome || ''; field(areaForm, 'tempoMinimoMin').value = area?.tempoMinimoMin ?? 5;
    $('area-create-title').textContent = area ? 'Editar área' : 'Cadastrar área';
    openDialog(areaDialog, trigger); field(areaForm, 'nome').focus();
  }
  $('areas-new').addEventListener('click', () => openArea());
  areaForm.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !verified || !manager || !areaDialog.open) return;
    if (!value(areaForm, 'nome').trim()) { field(areaForm, 'nome').focus(); showError('area-create-error', new Error('Informe o nome da área.')); return; }
    const body = { nome: value(areaForm, 'nome').trim(), tempoMinimoMin: Number(value(areaForm, 'tempoMinimoMin')) };
    setBusy(true); dialogBusy(areaDialog, null, true); $('area-create-error').hidden = true;
    try {
      if (editingArea) await api.patch(`/areas/${encodeURIComponent(editingArea)}`, body); else await api.post('/areas', { ...body, valor: 0 });
      areaDialog.close(); toast(editingArea ? 'Área atualizada' : 'Área cadastrada'); await load().catch(() => toast('Área salva. Atualize para conferir.', true));
    } catch (error) { showError('area-create-error', error); }
    finally { setBusy(false); dialogBusy(areaDialog, null, false); if (!areaDialog.open) $('areas-new').focus({ preventScroll: true }); }
  });
  function ask({ title, description, action, success, trigger }) {
    if (busy || !verified) return;
    $('demand-confirm-title').textContent = title; $('demand-confirm-description').textContent = description;
    $('demand-confirm-error').hidden = true; confirmAction = { action, success };
    openDialog($('demand-confirm-dialog'), trigger);
  }
  $('demand-confirm-submit').addEventListener('click', async () => {
    if (!confirmAction || busy || !verified) return;
    const { action, success } = confirmAction; setBusy(true); dialogBusy($('demand-confirm-dialog'), null, true);
    try { await action(); $('demand-confirm-dialog').close(); toast(success); await load().catch(() => {}); }
    catch (error) { showError('demand-confirm-error', error); }
    finally { setBusy(false); dialogBusy($('demand-confirm-dialog'), null, false); }
  });
  $('areas-list').addEventListener('click', event => {
    const button = event.target.closest('button'); if (!button || busy || !verified || !manager) return;
    const area = areas.find(item => item.id === (button.dataset.areaEdit || button.dataset.areaToggle)); if (!area) return;
    if (button.dataset.areaEdit) openArea(area, button);
    else ask({ title: area.ativo === false ? 'Reativar área' : 'Desativar área', description: area.ativo === false ? `${area.nome} voltará a aparecer ao solicitar demandas.` : `${area.nome} ficará indisponível para novas demandas. Os registros existentes serão preservados.`, action: () => api.patch(`/areas/${encodeURIComponent(area.id)}`, { ativo: area.ativo === false }), success: 'Área atualizada', trigger: button });
  });
  function openAssign(demand, button) {
    assigning = demand.id; $('demand-assign-error').hidden = true;
    $('demand-assign-context').textContent = `${demand.titulo} · ${demand.areaNome || demand.local || 'Tarefa avulsa'}`;
    $('demand-assign-options').innerHTML = recipients('camareiraId', demand.camareiraId || '');
    openDialog($('demand-assign-dialog'), button);
  }
  assignForm.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || !verified || !manager || !assigning) return;
    const recipient = value(assignForm, 'camareiraId');
    if (!selectedMaid(recipient)) { showError('demand-assign-error', new Error('Escolha um funcionário ativo para direcionar a demanda.')); return; }
    setBusy(true); dialogBusy($('demand-assign-dialog'), null, true); $('demand-assign-error').hidden = true;
    try { await api.patch(`/demandas/${encodeURIComponent(assigning)}/atribuir`, { camareiraId: recipient }); $('demand-assign-dialog').close(); toast('Responsável atualizado'); await load({ catalog: false }).catch(() => {}); }
    catch (error) { showError('demand-assign-error', error); }
    finally { setBusy(false); dialogBusy($('demand-assign-dialog'), null, false); }
  });
  async function showPhotos(demand, button) {
    const dialog = $('demand-photos-dialog'); $('demand-photos-title').textContent = `${demand.areaNome || demand.titulo} · Fotos`;
    $('demand-photos-list').innerHTML = '<p class="muted">Carregando fotos…</p>'; dialog.dataset.demandId = demand.id;
    openDialog(dialog, button);
    try {
      const photos = await api.get(`/demandas/${encodeURIComponent(demand.id)}/fotos`);
      if (!dialog.open || dialog.dataset.demandId !== demand.id) return;
      $('demand-photos-list').innerHTML = photos.length ? photos.map(photo => `<figure><img src="${esc(photo.url)}" alt="Registro de ${esc(demand.areaNome || demand.titulo)}" loading="lazy">${!manager && own(demand) && demand.status === 'em_andamento' ? `<button type="button" class="btn btn-link" data-demand-remove-photo="${esc(photo.id)}" data-id="${esc(demand.id)}">Remover foto</button>` : ''}</figure>`).join('') : '<p class="muted">Nenhuma foto enviada.</p>';
    } catch (error) { if (dialog.open && dialog.dataset.demandId === demand.id) { $('demand-photos-list').textContent = error.message; } }
  }
  $('demand-photos-list').addEventListener('click', async event => {
    const button = event.target.closest('[data-demand-remove-photo]'); if (!button || busy || !verified) return;
    const demand = demands.find(item => item.id === button.dataset.id); if (!demand || !own(demand) || demand.status !== 'em_andamento') return;
    button.disabled = true;
    await mutate(() => api.del(`/demandas/${encodeURIComponent(demand.id)}/fotos/${encodeURIComponent(button.dataset.demandRemovePhoto)}`), 'Foto removida');
    if ($('demand-photos-dialog').open) await showPhotos(demands.find(item => item.id === demand.id) || demand, null);
  });
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-demand-action]'); if (!button || busy || !verified) return;
    const demand = demands.find(item => item.id === button.dataset.id); if (!demand) return;
    const action = button.dataset.demandAction, path = `/demandas/${encodeURIComponent(demand.id)}`;
    if (action === 'fotos') { await showPhotos(demand, button); return; }
    if (action === 'atribuir' && manager && demand.status === 'pendente') { openAssign(demand, button); return; }
    if (action === 'cancelar' && manager && !limitedManager && active(demand)) { ask({ title: 'Cancelar demanda', description: `Cancelar “${demand.titulo}”${demand.areaNome || demand.local ? ` em ${demand.areaNome || demand.local}` : ''}? O registro ficará no histórico.`, action: () => api.post(path + '/cancelar', {}), success: 'Demanda cancelada', trigger: button }); return; }
    if (manager) return;
    if (!own(demand)) return;
    if (action === 'iniciar' && demand.status === 'pendente') { await mutate(() => api.post(path + '/iniciar', {}), null); return; }
    if (action === 'concluir' && demand.status === 'em_andamento') { const timing = timers.state(demand); if (!timing.synchronized || !timing.canConclude || photoCount(demand) < minPhotos) return; await mutate(() => api.post(path + '/concluir', {}), 'Demanda finalizada'); return; }
    if (action === 'foto' && demand.status === 'em_andamento' && photoCount(demand) < 10) {
      setBusy(true);
      try { const blob = await tirarFoto({ legenda: `${empresa?.nome || 'Casa Zanotto'} · ${demand.areaNome || demand.titulo}` }); if (blob && verified) { await api.post(path + '/fotos', blob); toast('Foto registrada'); } await load({ catalog: false }); }
      catch (error) { toast(error.message, true); }
      finally { setBusy(false); }
    }
  });
  page.querySelectorAll('[data-demand-filter]').forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.demandFilter;
    page.querySelectorAll('[data-demand-filter]').forEach(control => control.setAttribute('aria-pressed', String(control.dataset.demandFilter === filter)));
    renderDemands();
  }));
  $('demands-search').addEventListener('input', renderDemands);
  page.querySelectorAll('[data-demand-kind]').forEach(button => button.addEventListener('click', () => { kindFilter = button.dataset.demandKind; page.querySelectorAll('[data-demand-kind]').forEach(item => item.setAttribute('aria-pressed',String(item === button))); renderDemands(); }));
  window.addEventListener('zanotto:work-focus', event => {
    if (manager) return;
    const nextId = event.detail?.kind === 'demanda' ? event.detail.id : null;
    const changed = focusedDemandId !== nextId;
    focusedDemandId = nextId;
    if (!nextId) return;
    const needsRender = changed || filter !== 'abertas' || kindFilter !== 'todos' || section !== 'tasks' || Boolean($('demands-search').value);
    filter = 'abertas'; kindFilter = 'todos'; $('demands-search').value = '';
    page.querySelectorAll('[data-demand-kind]').forEach(button => button.setAttribute('aria-pressed',String(button.dataset.demandKind === 'todos')));
    page.querySelectorAll('[data-demand-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.demandFilter === filter)));
    setSection('tasks');
    if (needsRender && verified && !loading) renderDemands();
  });
  page.querySelectorAll('[data-demand-tab]').forEach(button => {
    button.addEventListener('click', () => setSection(button.dataset.demandTab));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key) || !manager) return;
      event.preventDefault();const tabs=['tasks','areas','recurrences'],index=tabs.indexOf(section),next=tabs[event.key==='Home'?0:event.key==='End'?2:(index+(event.key==='ArrowLeft'?2:1))%3];setSection(next);page.querySelector(`[data-demand-tab="${next}"]`).focus();
    });
  });
  window.addEventListener('zanotto:suspend', () => { generation++; sessionVerified = false; verified = false; timers.suspend(); setBusy(busy); });
  window.addEventListener('zanotto:resume', event => {
    if (event.detail?.initial) return;
    generation++; sessionVerified = true; verified = false; setBusy(busy);
    if (!busy) load().then(() => setBusy(false)).catch(() => {});
  });
  $('demands-tab-areas').hidden = !manager;
  $('demands-tab-recurrences').hidden=!manager;
  if (!manager) document.querySelector('.more-trigger')?.classList.remove('is-current');
  page.hidden = false; setSection('tasks');
  load().finally(() => setBusy(false)).catch(() => {});
  return { refresh: load, get demands() { return demands; } };
}
