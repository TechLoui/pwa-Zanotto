const CLOSED = new Set(['concluida', 'cancelada']);
const ZONE = 'America/Sao_Paulo';
const dateParts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit' });
const eventFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, dateStyle: 'short', timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: ZONE, day: '2-digit', month: '2-digit' });
const STYLES = { quarto: ['Quarto', 'rooms'], pedido: ['Pedido do hóspede', 'room-service'], area: ['Área adicional', 'areas'], avulsa: ['Tarefa avulsa', 'demands'] };
const stamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : NaN;
export const historyDate = value => { const epoch = typeof value === 'number' ? value : stamp(value); if (!Number.isFinite(epoch)) return ''; const parts = Object.fromEntries(dateParts.formatToParts(new Date(epoch)).map(part => [part.type, part.value])); return `${parts.year}-${parts.month}-${parts.day}`; };
const eventTime = value => Number.isFinite(stamp(value)) ? eventFormat.format(new Date(value)) : 'Não registrado';
const endedAt = record => record.status === 'cancelada' ? record.canceladoEm : record.concluidoEm;
const safeText = value => typeof value === 'string' ? value.trim() : '';
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);

export function historyPeriod(period, now = Date.now()) {
  if (period === 'all') return { de: '', ate: '' };
  const ate = historyDate(now);
  if (period === 'month') return { de: ate.slice(0, 8) + '01', ate };
  const start = new Date(ate + 'T12:00:00Z'); start.setUTCDate(start.getUTCDate() - 6);
  return { de: start.toISOString().slice(0, 10), ate };
}

export function historyDuration(record) {
  const start = stamp(record.iniciadoEm), end = stamp(endedAt(record));
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '';
  const pause = stamp(record.pausadaEm), pausedTotal = record.tempoPausadoMs ?? 0;
  const duration = Math.min(end, Number.isFinite(pause) ? pause : Infinity) - start - pausedTotal;
  if (!Number.isSafeInteger(pausedTotal) || pausedTotal < 0 || duration < 0) return '';
  const seconds = Math.floor(duration / 1000), hours = Math.floor(seconds / 3600), minutes = Math.floor(seconds % 3600 / 60), rest = seconds % 60;
  return hours ? `${hours}h ${String(minutes).padStart(2, '0')}min` : `${minutes}min${rest ? ` ${rest}s` : ''}`;
}

/** Only final records owned by this account. Guest work is the same cleaning record. */
export function normalizeEmployeeHistory(cleanings, demands, uid) {
  const result = new Map();
  for (const [source, list] of [['limpeza', cleanings], ['demanda', demands]]) for (const record of Array.isArray(list) ? list : []) {
    if (!record || !validId(record.id) || record.camareiraId !== uid || !CLOSED.has(record.status)) continue;
    const kind = source === 'limpeza' ? record.origem === 'hospede' || record.pedidoQuartoId || record.solicitacaoHospedeId ? 'pedido' : 'quarto' : record.tipo === 'avulsa' ? 'avulsa' : 'area';
    const key = `${source}:${record.id}`;
    const item = { ...record, source, kind, key, title: source === 'limpeza' ? safeText(record.servicoNome) || 'Limpeza' : safeText(record.titulo) || (kind === 'area' ? 'Cuidado da área' : 'Tarefa avulsa'), place: source === 'limpeza' ? `Quarto ${safeText(String(record.quartoNumero ?? '')) || 'não informado'}` : safeText(record.areaNome) || safeText(record.local) || 'Local não informado' };
    const previous = result.get(key);
    if (!previous || (stamp(record.atualizadoEm) || 0) >= (stamp(previous.atualizadoEm) || 0)) result.set(key, item);
  }
  return [...result.values()].sort((a, b) => (stamp(endedAt(b)) || stamp(b.solicitadoEm) || 0) - (stamp(endedAt(a)) || stamp(a.solicitadoEm) || 0) || a.key.localeCompare(b.key));
}

export function filterEmployeeHistory(records, { de = '', ate = '', kind = '', status = '', search = '' } = {}) {
  const term = String(search).trim().normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR');
  return records.filter(record => {
    const day = historyDate(record.solicitadoEm);
    return (!de || day && day >= de) && (!ate || day && day <= ate) && (!kind || record.kind === kind) && (!status || record.status === status)
      && (!term || `${record.title} ${record.place} ${record.quartoTipo || ''} ${record.descricao || ''} ${record.observacao || ''}`.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').includes(term));
  });
}

export function historyPayment(record) {
  if (record.status !== 'concluida') return null;
  const value = record.kind === 'area' ? 0 : record.valor;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return { amount: null, label: 'Valor não informado' };
  return { amount: value, label: value === 0 ? 'Sem adicional' : record.pago === true ? 'Recebido' : 'A receber', paid: value > 0 && record.pago === true };
}

export function createEmployeeHistoryPage({ root, usuario, api, esc, moeda, roomsAllowed, createManualRefresh }) {
  if (!root || usuario?.role !== 'camareira') return;
  const $ = id => document.getElementById(id), list = $('employee-history-list'), caption = $('employee-history-caption'), warning = $('employee-history-warning');
  const detail = $('employee-history-detail'), dateDialog = $('employee-history-dates'), dateForm = $('employee-history-dates-form');
  const periodSelect = $('employee-history-period'), kindSelect = $('employee-history-kind'), statusSelect = $('employee-history-status'), editDates = $('employee-history-dates-edit');
  const photoBox = $('employee-history-photo-list'), summary = $('employee-history-detail-summary');
  let period = '7', dates = historyPeriod(period), kind = '', status = '', records = [], selected = null, trigger = null, busy = false, verified = !document.hidden, loaded = false, generation = 0, detailVersion = 0, pending = null;
  let coverageNotes = [], sourceErrors = [];
  const cache = new Map(), photos = new Map(), photoPending = new Map();
  const refreshButton = $('employee-history-refresh');
  const refresh = createManualRefresh(refreshButton, () => load({ force: true }), { label: 'Atualizar' });
  root.querySelectorAll('[data-employee-room-kind]').forEach(option => { option.hidden = !roomsAllowed; option.disabled = !roomsAllowed; });
  root.hidden = false;
  function controls() {
    periodSelect.value = period; periodSelect.disabled = !verified || busy;
    kindSelect.value = kind; kindSelect.disabled = !verified || !loaded || busy;
    statusSelect.value = status; statusSelect.disabled = !verified || !loaded || busy;
    editDates.hidden = period !== 'custom'; editDates.disabled = !verified || busy;
    root.querySelectorAll('[data-employee-history-detail]').forEach(button => { button.disabled = !verified || busy; });
    refresh.setBusy(!verified || busy);
    list.setAttribute('aria-busy', String(busy));
    $('employee-history-period-caption').textContent = dates.de ? `Solicitados de ${dates.de.split('-').reverse().join('/')} a ${dates.ate.split('-').reverse().join('/')}` : 'Todos os atendimentos disponíveis, por data de solicitação';
  }
  function render() {
    root.querySelectorAll('[data-employee-room-kind]').forEach(option => { option.hidden = !roomsAllowed && !records.some(record => record.kind === option.value); option.disabled = option.hidden; });
    if (kind && [...kindSelect.options].some(option => option.value === kind && option.hidden)) kind = '';
    const visible = filterEmployeeHistory(records, { ...dates, kind, status, search: $('employee-history-search').value });
    list.innerHTML = visible.length ? visible.map(record => {
      const [label, icon] = STYLES[record.kind], duration = historyDuration(record), ended = endedAt(record);
      return `<article class="employee-history-card" data-employee-history-record="${esc(record.key)}"><div class="employee-history-card-heading"><span class="employee-history-art"><img src="/assets/img/icons-modern/${icon}.webp" width="38" height="38" alt="" aria-hidden="true"></span><div><span class="employee-history-kind">${esc(label)}</span><h2>${esc(record.title)}</h2><p>${esc(record.place)}</p></div><span class="badge ${record.status === 'concluida' ? 'st-limpo' : 'st-neutro'}">${record.status === 'concluida' ? 'Concluído' : 'Cancelado'}</span></div><div class="employee-history-card-meta"><span>${Number.isFinite(stamp(ended)) ? `${record.status === 'concluida' ? 'Concluído' : 'Cancelado'} em ${esc(eventTime(ended))}` : 'Encerramento sem data registrada'}</span>${duration ? `<strong>${esc(duration)}</strong>` : ''}</div><button class="btn btn-secundario" type="button" data-employee-history-detail="${esc(record.key)}">Ver detalhes</button></article>`;
    }).join('') : `<div class="employee-history-empty"><img src="/assets/img/icons-modern/history.webp" width="48" height="48" alt="" aria-hidden="true"><h2>${sourceErrors.length && !records.length ? 'Histórico indisponível' : 'Nenhum atendimento neste filtro'}</h2><p>${sourceErrors.length && !records.length ? 'Confira sua conexão e tente atualizar.' : 'Os atendimentos concluídos e cancelados aparecem aqui.'}</p></div>`;
    caption.textContent = loaded ? `${visible.length} ${visible.length === 1 ? 'atendimento' : 'atendimentos'} ${coverageNotes.length || sourceErrors.length ? 'encontrados nos dados disponíveis' : 'no período'}` : 'Consultando seu histórico…';
    const notes = [...sourceErrors, ...coverageNotes]; warning.textContent = notes.join(' '); warning.hidden = !notes.length;
    controls();
  }
  function parseResponse(result, source) {
    const sourceName = source === 'limpeza' ? 'quartos' : 'áreas e tarefas';
    if (result.status !== 'fulfilled') return { items: [], error: `Não foi possível consultar ${sourceName}.` };
    const value = result.value, items = Array.isArray(value) ? value : value?.itens;
    if (!Array.isArray(items)) return { items: [], error: `A resposta de ${sourceName} não pôde ser confirmada.` };
    if (source === 'limpeza') return { items, note: value?.parcial === true ? 'A consulta de quartos está parcial; reduza o período para conferir os registros.' : !Array.isArray(value) && value?.parcial === false ? '' : 'Não foi possível confirmar a cobertura completa do histórico de quartos.' };
    return { items, note: items.length >= 1000 || value?.parcial === true ? 'O histórico de áreas e tarefas atingiu o limite da consulta; registros anteriores podem não aparecer.' : '' };
  }
  async function load({ force = false } = {}) {
    if (!verified || document.hidden) return;
    if (pending) return pending;
    const key = `${dates.de}|${dates.ate}`, version = generation, cached = cache.get(key);
    if (!force && cached && performance.now() - cached.at < 60000) { records = cached.records; coverageNotes = cached.notes; sourceErrors = []; loaded = true; render(); return; }
    busy = true; controls();
    const query = new URLSearchParams(); if (dates.de) query.set('de', dates.de); if (dates.ate) query.set('ate', dates.ate);
    const roomQuery = new URLSearchParams(query); roomQuery.set('meta', '1');
    // Historical ownership survives an employee type change; this read grants no room action.
    const requests = [api.get(`/limpezas?${roomQuery}`), api.get(`/demandas${query.size ? '?' + query : ''}`)];
    let request;
    request = (async () => {
      try {
        const responses = await Promise.allSettled(requests);
        if (generation !== version || !verified || document.hidden) return;
        const room = parseResponse(responses[0], 'limpeza'), demand = parseResponse(responses[1], 'demanda');
        records = normalizeEmployeeHistory(room.items, demand.items, usuario.uid);
        sourceErrors = [room.error, demand.error].filter(Boolean); coverageNotes = [room.note, demand.note].filter(Boolean); loaded = true;
        if (!sourceErrors.length) { cache.set(key, { records, notes: coverageNotes, at: performance.now() }); if (cache.size > 8) cache.delete(cache.keys().next().value); }
        render();
      } finally { if (generation === version) { busy = false; controls(); } if (pending === request) pending = null; }
    })(); pending = request; return request;
  }
  function paymentMarkup(record) {
    const payment = historyPayment(record); if (!payment) return '';
    return `<section class="employee-history-payment"><div><span>Adicional deste atendimento</span><strong>${payment.amount === null ? 'Não informado' : esc(moeda(payment.amount))}</strong></div><span class="badge ${payment.paid ? 'st-limpo' : 'st-neutro'}">${esc(payment.label)}</span>${payment.paid && Number.isFinite(stamp(record.pagoEm)) ? `<small>Registrado em ${esc(eventTime(record.pagoEm))}</small>` : ''}</section>`;
  }
  function showDetails(record, button) {
    selected = record; trigger = button; detailVersion++;
    $('employee-history-detail-title').textContent = record.title;
    $('employee-history-detail-kind').textContent = record.kind === 'quarto' ? record.place : `${STYLES[record.kind][0]} · ${record.place}`;
    $('employee-history-detail-icon').src = `/assets/img/icons-modern/${STYLES[record.kind][1]}.webp`;
    $('employee-history-detail-photo-count').textContent = String(Array.isArray(record.fotos) ? record.fotos.length : 0);
    const pairs = [['Solicitado', eventTime(record.solicitadoEm)], ...(record.atribuidaEm ? [['Atribuído a você', eventTime(record.atribuidaEm)]] : []), ...(record.agendadoPara || record.agendadoParaISO ? [['Agendado', eventTime(record.agendadoPara || record.agendadoParaISO)]] : []), ['Iniciado', eventTime(record.iniciadoEm)], [record.status === 'concluida' ? 'Concluído' : 'Cancelado', eventTime(endedAt(record))], ['Tempo de execução', historyDuration(record) || 'Não registrado']];
    if (Number.isInteger(record.tempoMinimoMinAplicado) && record.tempoMinimoMinAplicado >= 0) pairs.push(['Mínimo aplicado', `${record.tempoMinimoMinAplicado} min`]);
    const reposicao = record.status === 'concluida' ? record.reposicaoFrigobar : null;
    const notes = [['Orientações', record.descricao || record.observacao], ['Observação de conclusão', record.observacaoConclusao], ['Justificativa do cancelamento', record.motivoCancelamento || record.pedidoCancelamento?.motivo],
      [reposicao?.status === 'conferida' ? 'Frigobar · Conferido' : 'Frigobar · Aguardando conferência', reposicao?.itens?.map(item => `${item.quantidade}× ${item.nome}`).join(' · ')]].filter(([, value]) => safeText(value));
    summary.innerHTML = `<div class="employee-history-detail-state"><span class="badge ${record.status === 'concluida' ? 'st-limpo' : 'st-neutro'}">${record.status === 'concluida' ? 'Concluído' : 'Cancelado'}</span>${record.quartoTipo ? `<span>${esc(record.quartoTipo)}</span>` : ''}</div><dl class="employee-history-timeline">${pairs.map(([label, value]) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>${notes.map(([label, value]) => `<section class="employee-history-note"><h3>${esc(label)}</h3><p>${esc(value)}</p></section>`).join('')}${paymentMarkup(record)}`;
    photoBox.replaceChildren(); selectDetailTab('summary'); detail.showModal();
  }
  function photoUrl(value) { try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : ''; } catch { return ''; } }
  async function showPhotos() {
    if (!selected || !verified) return;
    const record = selected, version = detailVersion, pageVersion = generation, now = performance.now(), cached = photos.get(record.key);
    photoBox.innerHTML = '<p class="muted" role="status">Consultando fotos…</p>';
    try {
      let data;
      if (cached && now - cached.at < 60000) data = cached.items;
      else {
        if (!photoPending.has(record.key)) { const request = api.get(`/${record.source === 'limpeza' ? 'limpezas' : 'demandas'}/${encodeURIComponent(record.id)}/fotos`); photoPending.set(record.key, request); request.finally(() => { if (photoPending.get(record.key) === request) photoPending.delete(record.key); }).catch(() => {}); }
        data = await photoPending.get(record.key);
        if (!Array.isArray(data)) throw new Error('Resposta de fotos inválida');
        if (pageVersion === generation && verified) photos.set(record.key, { items: data, at: performance.now() });
      }
      if (version !== detailVersion || pageVersion !== generation || !verified || !detail.open || selected?.key !== record.key) return;
      const available = data.map(item => ({ ...item, url: photoUrl(item.url) })).filter(item => item.url);
      photoBox.innerHTML = available.length ? available.map((item, index) => `<a href="${esc(item.url)}" target="_blank" rel="noopener noreferrer"><img src="${esc(item.url)}" alt="Foto ${index + 1} do atendimento ${esc(record.title)}" loading="lazy"><span>${item.enviadoEm ? esc(eventTime(item.enviadoEm)) : `Foto ${index + 1}`}</span></a>`).join('') : '<div class="employee-history-photo-empty"><img src="/assets/img/icons-modern/camera-proof.webp" width="44" height="44" alt="" aria-hidden="true"><p>Nenhuma foto disponível para este atendimento.</p></div>';
    } catch {
      if (version === detailVersion && pageVersion === generation && detail.open) photoBox.innerHTML = '<p class="muted" role="status">Não foi possível carregar as fotos.</p><button type="button" class="btn btn-secundario" data-employee-photos-retry>Tentar novamente</button>';
    }
  }
  function selectDetailTab(tab) {
    detail.querySelectorAll('[data-employee-detail-tab]').forEach(button => { const active = button.dataset.employeeDetailTab === tab; button.setAttribute('aria-selected', String(active)); button.tabIndex = active ? 0 : -1; });
    summary.hidden = tab !== 'summary'; $('employee-history-detail-photos').hidden = tab !== 'photos';
    if (tab === 'photos') void showPhotos();
  }
  function chooseDates(button) {
    if (!verified || busy) { controls(); return; }
    trigger = button; dateForm.de.value = dates.de || historyPeriod('month').de; dateForm.ate.value = dates.ate || historyPeriod('month').ate;
    $('employee-history-date-error').hidden = true;
    // A pending date choice never replaces the committed period or requests data.
    periodSelect.value = period; dateDialog.showModal();
  }
  periodSelect.addEventListener('change', () => {
    if (!verified || busy) { controls(); return; }
    const next = periodSelect.value;
    if (next === 'custom') { chooseDates(periodSelect); return; }
    if (['7', 'month', 'all'].includes(next) && next !== period) { period = next; dates = historyPeriod(period); void load(); }
  });
  kindSelect.addEventListener('change', () => { if (verified && loaded && !busy) { kind = kindSelect.value; render(); } else controls(); });
  statusSelect.addEventListener('change', () => { if (verified && loaded && !busy) { status = statusSelect.value; render(); } else controls(); });
  editDates.addEventListener('click', () => chooseDates(editDates));
  root.addEventListener('click', event => {
    const button = event.target.closest('[data-employee-history-detail]'); if (button && verified && !busy) { const record = records.find(item => item.key === button.dataset.employeeHistoryDetail); if (record) showDetails(record, button); }
  });
  $('employee-history-search').addEventListener('input', render);
  dateForm.addEventListener('submit', event => { event.preventDefault(); if (!dateForm.reportValidity()) return; if (dateForm.de.value > dateForm.ate.value) { $('employee-history-date-error').textContent = 'A data inicial deve vir antes da final.'; $('employee-history-date-error').hidden = false; return; } period = 'custom'; dates = { de: dateForm.de.value, ate: dateForm.ate.value }; dateDialog.close(); void load(); });
  for (const dialog of [detail, dateDialog]) { dialog.querySelectorAll('[data-employee-close]').forEach(button => button.addEventListener('click', () => dialog.close())); dialog.addEventListener('close', () => { if (dialog === detail) { detailVersion++; selected = null; photoBox.replaceChildren(); } else controls(); trigger?.focus({ preventScroll: true }); }); }
  detail.addEventListener('click', event => { const tab = event.target.closest('[data-employee-detail-tab]'); if (tab) selectDetailTab(tab.dataset.employeeDetailTab); if (event.target.closest('[data-employee-photos-retry]')) void showPhotos(); });
  detail.querySelector('.employee-history-detail-tabs').addEventListener('keydown', event => { if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return; event.preventDefault(); const tab = event.key === 'Home' || event.key === 'ArrowLeft' ? 'summary' : 'photos'; selectDetailTab(tab); detail.querySelector(`[data-employee-detail-tab="${tab}"]`).focus(); });
  window.addEventListener('zanotto:suspend', () => { verified = false; generation++; detailVersion++; pending = null; busy = false; cache.clear(); photos.clear(); photoPending.clear(); for (const dialog of [detail, dateDialog]) if (dialog.open) dialog.close(); records = []; loaded = false; list.replaceChildren(); caption.textContent = 'Aguarde a sincronização do seu histórico…'; warning.hidden = true; controls(); });
  window.addEventListener('zanotto:resume', event => { verified = true; controls(); if (!event.detail?.initial) void load(); });
  controls(); void load();
  return { refresh: load };
}
