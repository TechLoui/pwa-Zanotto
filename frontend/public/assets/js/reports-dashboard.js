const ID = /^[A-Za-z0-9_-]{1,128}$/;
const TTL = 60_000;
const LABELS = { todos: 'Todos os atendimentos', quartos: 'Quartos', areas: 'Áreas adicionais', avulsas: 'Tarefas avulsas' };
const number = value => new Intl.NumberFormat('pt-BR').format(Number.isFinite(value) ? value : 0);
const count = value => Number.isInteger(value) && value >= 0 ? value : 0;
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? value.split('-').reverse().join('/') : '—';
const shortDate = value => dateLabel(value).slice(0, 5);
const duration = (value, samples) => !samples || !Number.isFinite(value) || value < 0 ? '—' : value < 60_000 ? '< 1 min' : `${number(Math.round(value / 60_000))} min`;
const today = () => {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
};
export function reportsPeriod(preset, end = today()) {
  const date = new Date(`${end}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (preset === '30days' ? 29 : 6));
  return { de: preset === 'month' ? `${end.slice(0, 8)}01` : date.toISOString().slice(0, 10), ate: end };
}
export function reportsQuery(filters) {
  const query = new URLSearchParams({ de: filters.de, ate: filters.ate, base: filters.base, tipo: filters.tipo });
  const ids = [...new Set((filters.camareiraIds || []).filter(id => typeof id === 'string' && ID.test(id)))].sort();
  if (ids.length) query.set('camareiraIds', ids.join(','));
  if (filters.servicoId && !['areas', 'avulsas'].includes(filters.tipo)) query.set('servicoId', filters.servicoId);
  return query.toString();
}

/** One read-only aggregate powers the whole screen. Requests coalesce and older recuts cannot overwrite newer ones. */
export function createReportsDashboard({ root, api, toast = () => {}, getBrand = () => ({}), animateNumber, resetAnimatedNumber }) {
  const find = selector => root.querySelector(selector), all = selector => [...root.querySelectorAll(selector)];
  const set = (selector, value) => { find(selector).textContent = value; };
  function metric(selector, value, suffix = '') {
    const element = find(selector);
    if (typeof animateNumber !== 'function') { element.textContent = number(value) + suffix; return; }
    resetAnimatedNumber?.(element, '0'); animateNumber(element, value, { format: 'integer', suffix });
  }
  const dialog = find('#reports-filter-dialog'), form = find('#reports-filter-form'), field = name => form.elements.namedItem(name);
  const cache = new Map(), inflight = new Map(), team = new Map(), services = new Map();
  let applied = { ...reportsPeriod('week'), base: 'conclusao', tipo: 'todos', camareiraIds: [], servicoId: '' };
  let currentPreset = 'week', session = 0, revision = 0, active = !document.hidden, destroyed = false, loading = false, snapshot = null;
  let exporter = null, exporterPromise = null, wizard = null, draftTeam = new Set(), draftAll = true, showAllTeam = false;
  let filterOpenVersion = 0;
  function controls() {
    find('[data-reports-export]').disabled = !active || loading || !snapshot || snapshot.cobertura.completa !== true;
    find('[data-reports-retry]').disabled = !active || loading;
    root.setAttribute('aria-busy', String(loading));
  }
  function context() {
    const names = applied.camareiraIds.map(id => team.get(id)?.nome || 'Conta anterior');
    const service = applied.servicoId ? services.get(applied.servicoId) || 'Serviço selecionado' : '';
    set('[data-reports-range]', `${dateLabel(applied.de)} a ${dateLabel(applied.ate)}`);
    find('[data-reports-chips]').innerHTML = [applied.base === 'conclusao' ? 'Por conclusão' : 'Por solicitação', names.length ? names.join(' · ') : 'Toda a equipe', LABELS[applied.tipo], service].filter(Boolean).map(label => `<span>${esc(label)}</span>`).join('');
    all('[data-reports-period]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reportsPeriod === currentPreset)));
  }
  function empty(message) { return `<p class="reports-empty">${esc(message)}</p>`; }
  function valid(data) {
    if (!data?.totais || !data.cobertura || !Array.isArray(data.camareiras) || !Array.isArray(data.porDia) || !Array.isArray(data.porServico) || !Array.isArray(data.porSuite)) throw Error('Os indicadores recebidos não puderam ser conferidos. Tente novamente.');
    return data;
  }
  function rememberOptions(data) {
    for (const user of data.equipe || []) if (ID.test(user.id || user.uid || '')) team.set(user.id || user.uid, { ...user, id: user.id || user.uid });
    for (const row of data.porServico) if (ID.test(row.id || '') && !row.id.startsWith('__')) services.set(row.id, String(row.nome || 'Serviço'));
  }
  function renderTimeline(data) {
    set('[data-reports-timeline-description]', applied.base === 'conclusao' ? 'Atividades pela data de conclusão.' : 'Conclusões pela data de solicitação.');
    if (!data.totais.concluidos) { find('[data-reports-timeline]').innerHTML = empty('Nenhuma conclusão neste período.'); return; }
    if (!data.porDia.length) { find('[data-reports-timeline]').innerHTML = empty('Distribuição diária indisponível neste recorte.'); return; }
    const days = data.porDia, size = Math.max(1, Math.ceil(days.length / 14)), groups = [];
    for (let start = 0; start < days.length; start += size) {
      const chunk = days.slice(start, start + size);
      groups.push({ start: chunk[0].data, end: chunk.at(-1).data, value: chunk.reduce((sum, day) => sum + count(day.concluidos), 0) });
    }
    const max = Math.max(1, ...groups.map(group => group.value));
    find('[data-reports-timeline]').innerHTML = `<div class="reports-chart-scale"><span>${number(max)}</span><span>${number(Math.round(max / 2))}</span><span>0</span></div><ol class="reports-timeline" style="--bar-count:${groups.length}">${groups.map(group => `<li title="${esc(`${dateLabel(group.start)}${group.end !== group.start ? ` a ${dateLabel(group.end)}` : ''}: ${number(group.value)} conclusões`)}"><div class="reports-column"><span style="height:${group.value / max * 100}%"></span><strong>${number(group.value)}</strong></div><small>${esc(shortDate(group.start))}</small><span class="sr-only">${number(group.value)} conclusões</span></li>`).join('')}</ol><p class="reports-chart-note">${size > 1 ? `Barras agrupadas em até ${size} dias.` : 'Cada barra representa um dia.'}</p>`;
  }
  function renderDistribution(data) {
    const totals = { quartos: 0, areas: 0, avulsas: 0 };
    for (const row of data.porServico) totals[row.id === '__areas__' ? 'areas' : row.id === '__avulsas__' ? 'avulsas' : 'quartos'] += count(row.registros);
    const sum = Object.values(totals).reduce((a, b) => a + b, 0);
    if (!sum) { find('[data-reports-distribution]').innerHTML = empty('Nenhuma atividade neste recorte.'); return; }
    const rooms = totals.quartos / sum * 100, areas = (totals.quartos + totals.areas) / sum * 100;
    find('[data-reports-distribution]').innerHTML = `<div class="reports-distribution"><div class="reports-donut" style="--rooms-end:${rooms}%;--areas-end:${areas}%" role="img" aria-label="${number(totals.quartos)} quartos, ${number(totals.areas)} áreas e ${number(totals.avulsas)} tarefas avulsas"><div><strong>${number(sum)}</strong><span>atividades</span></div></div><dl>${Object.entries(totals).map(([kind, value]) => `<div class="reports-kind-${kind}"><dt><i aria-hidden="true"></i>${esc(LABELS[kind])}</dt><dd>${number(value)}</dd></div>`).join('')}</dl></div>`;
  }
  function renderComparison(data) {
    const rows = [...data.camareiras].filter(row => row.registros > 0 || applied.camareiraIds.includes(row.id)).sort((a, b) => count(b.concluidos) - count(a.concluidos) || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    const button = find('[data-reports-more-team]'); button.hidden = rows.length <= 8; button.textContent = showAllTeam ? 'Ver menos' : `Ver toda a equipe (${rows.length})`;
    if (!rows.length) { find('[data-reports-comparison]').innerHTML = empty('A equipe aparece aqui quando houver atividades no recorte.'); return; }
    const max = Math.max(1, ...rows.map(row => count(row.concluidos)));
    find('[data-reports-comparison]').innerHTML = `<div class="reports-team-ranking">${(showAllTeam ? rows : rows.slice(0, 8)).map(row => `<div class="reports-worker"><div class="reports-worker-avatar" aria-hidden="true">${esc(String(row.nome || '?').slice(0, 1).toLocaleUpperCase('pt-BR'))}</div><div class="reports-worker-main"><div><strong>${esc(row.nome || 'Funcionário')}</strong><span>${number(count(row.concluidos))}<small> concluídas</small></span></div><div class="reports-worker-bar" aria-hidden="true"><i style="width:${count(row.concluidos) / max * 100}%"></i></div><p>${esc(row.tipoFuncionarioNome || (row.ativo ? 'Funcionário' : 'Histórico'))}<span>${esc(duration(row.tempoMedioMs, row.amostrasTempo))} média · ${number(count(row.amostrasTempo))} amostras</span></p></div></div>`).join('')}</div>`;
  }
  function renderServices(data) {
    const rows = data.porServico.filter(row => row.concluidos > 0).sort((a, b) => b.concluidos - a.concluidos || String(a.nome).localeCompare(String(b.nome), 'pt-BR'));
    if (!rows.length) { find('[data-reports-services]').innerHTML = empty('Nenhum serviço concluído neste período.'); return; }
    const max = Math.max(...rows.map(row => count(row.concluidos)));
    find('[data-reports-services]').innerHTML = `<div class="reports-service-bars">${rows.map(row => `<div><p><span>${esc(row.nome)}</span><strong>${number(count(row.concluidos))}</strong></p><div><i style="width:${count(row.concluidos) / max * 100}%"></i></div></div>`).join('')}</div>`;
  }
  function render(data) {
    rememberOptions(data); context();
    const total = data.totais, people = data.camareiras.filter(row => row.concluidos > 0).length;
    metric('[data-reports-total]', count(total.concluidos));
    metric('[data-reports-pending]', count(total.pendentes) + count(total.emAndamento));
    set('[data-reports-pending-note]', `${number(count(total.pendentes))} pendentes · ${number(count(total.emAndamento))} em andamento`);
    if (total.amostrasTempo && Number.isFinite(total.tempoMedioMs) && total.tempoMedioMs >= 60_000) metric('[data-reports-time]', Math.round(total.tempoMedioMs / 60_000), ' min');
    else { resetAnimatedNumber?.(find('[data-reports-time]'), '—'); set('[data-reports-time]', duration(total.tempoMedioMs, total.amostrasTempo)); }
    set('[data-reports-samples]', total.amostrasTempo ? `${number(count(total.amostrasTempo))} durações registradas` : 'Sem duração registrada');
    metric('[data-reports-team]', people);
    set('[data-reports-team-note]', `${number(data.camareiras.filter(row => row.registros > 0).length)} pessoas com atividades`);
    set('[data-reports-total-note]', `${number(count(total.registros))} atividades no recorte`);
    renderTimeline(data); renderDistribution(data); renderComparison(data); renderServices(data);
    const suites = data.porSuite.filter(row => row.concluidos > 0); find('[data-reports-suites-panel]').hidden = !suites.length;
    find('[data-reports-suites]').innerHTML = suites.map(row => `<div><span>${esc(row.nome)}</span><strong>${number(count(row.concluidos))}</strong></div>`).join('');
    find('[data-reports-partial]').hidden = data.cobertura.completa === true;
    set('[data-reports-footnote]', `${applied.base === 'conclusao' ? 'Por conclusão: somente entregas finalizadas nas datas escolhidas.' : 'Por solicitação: situação atual das demandas recebidas nas datas escolhidas.'} ${total.semTempo ? `${number(count(total.semTempo))} conclusões sem duração válida não entram na média.` : ''} ${data.semResponsavel ? `${number(count(data.semResponsavel))} atividades sem responsável identificado.` : ''}`);
    const generated = new Date(data.geradoEm);
    set('[data-reports-status]', Number.isFinite(generated.getTime()) ? `Atualizado às ${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(generated)} · horários de Brasília` : 'Indicadores conferidos no recorte selecionado.');
    find('[data-reports-content]').hidden = false;
  }
  async function read(filters) {
    const key = reportsQuery(filters), previous = cache.get(key);
    if (previous && Date.now() - previous.at < TTL) return previous.data;
    if (inflight.has(key)) return inflight.get(key);
    const epoch = session;
    const request = api.get(`/relatorios/produtividade?${key}`).then(valid).then(data => {
      if (active && session === epoch && !destroyed) { cache.delete(key); cache.set(key, { data, at: Date.now() }); while (cache.size > 8) cache.delete(cache.keys().next().value); }
      return data;
    }).finally(() => { if (inflight.get(key) === request) inflight.delete(key); });
    inflight.set(key, request); return request;
  }
  async function load() {
    if (!active || destroyed || document.hidden) return;
    const version = ++revision, epoch = session, filters = structuredClone(applied);
    loading = true; snapshot = null; controls(); context();
    find('[data-reports-error]').hidden = true; find('[data-reports-partial]').hidden = true; find('[data-reports-content]').hidden = true; find('[data-reports-loading]').hidden = false;
    set('[data-reports-status]', 'Consultando os resultados…');
    try { const data = await read(filters); if (!active || destroyed || epoch !== session || version !== revision || document.hidden) return; snapshot = data; render(data); }
    catch (error) { if (!active || destroyed || epoch !== session || version !== revision) return; find('[data-reports-error]').hidden = false; set('[data-reports-error-message]', error.message || 'Confira sua conexão e tente novamente.'); set('[data-reports-status]', 'Os indicadores deste recorte não estão disponíveis.'); }
    finally { if (epoch === session && version === revision) { loading = false; find('[data-reports-loading]').hidden = true; controls(); } }
  }
  function selectDraftTeam() {
    const search = field('busca').value.trim().toLocaleLowerCase('pt-BR');
    const rows = [...team.values()].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')).filter(user => !search || String(user.nome).toLocaleLowerCase('pt-BR').includes(search));
    find('[data-reports-team-choices]').innerHTML = rows.length ? rows.map(user => `<label><input type="checkbox" value="${esc(user.id)}" data-reports-person ${!draftAll && draftTeam.has(user.id) ? 'checked' : ''}><span class="reports-person-avatar" aria-hidden="true">${esc(String(user.nome || '?').slice(0, 1))}</span><span><strong>${esc(user.nome || 'Funcionário')}</strong><small>${esc(user.tipoFuncionarioNome || (user.ativo ? 'Funcionário' : 'Histórico disponível'))}</small></span></label>`).join('') : empty(search ? 'Nenhum nome encontrado.' : 'Nenhuma pessoa disponível neste período. Toda a equipe continua disponível.');
    find('[data-reports-all-team]').setAttribute('aria-pressed', String(draftAll));
    set('[data-reports-team-summary]', draftAll ? 'Toda a equipe, incluindo o histórico do período.' : `${draftTeam.size} pessoa(s) selecionada(s)`);
  }
  function draftScope() { const hidden = ['areas', 'avulsas'].includes(field('tipo').value); find('[data-reports-service-choice]').hidden = hidden; if (hidden) field('servicoId').value = ''; }
  function validDates() {
    const dates = [field('de').value, field('ate').value];
    if (dates.some(value => !/^\d{4}-\d{2}-\d{2}$/.test(value) || !Number.isFinite(Date.parse(`${value}T12:00:00Z`)) || new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) !== value) || dates[0] > dates[1]) return 'Confira as datas do período.';
    if ((Date.parse(dates[1]) - Date.parse(dates[0])) / 86400000 + 1 > 366) return 'Escolha um período de até 366 dias.';
    return true;
  }
  async function openFilters() {
    if (!active || destroyed) return;
    const version = ++filterOpenVersion;
    if (!wizard) { const { createWizard } = await import(window.APP_CONFIG.wizardModuleUrl); if (!active || destroyed || version !== filterOpenVersion) return; wizard = createWizard(form, { dialog, errorElement: find('[data-reports-filter-error]'), validateStep: index => index === 0 ? validDates() : index === 1 && !draftAll && (!draftTeam.size || draftTeam.size > 50) ? 'Selecione de 1 a 50 pessoas ou escolha toda a equipe.' : true }); }
    if (!active || destroyed || version !== filterOpenVersion) return;
    form.reset(); field('de').value = applied.de; field('ate').value = applied.ate; field('base').value = applied.base; field('tipo').value = applied.tipo;
    draftAll = !applied.camareiraIds.length; draftTeam = new Set(applied.camareiraIds); selectDraftTeam();
    field('servicoId').innerHTML = '<option value="">Todos os serviços</option>' + [...services.entries()].map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join(''); field('servicoId').value = applied.servicoId; draftScope();
    wizard.reset(); if (!dialog.open) dialog.showModal();
  }
  async function exportPdf() {
    if (!active || destroyed || loading || !snapshot || snapshot.cobertura.completa !== true) return;
    const epoch = session, version = revision, selectedFilters = structuredClone(applied);
    try {
      if (!exporterPromise) exporterPromise = import(window.APP_CONFIG.productivityReportModuleUrl).then(({ createProductivityReport }) => exporter = createProductivityReport({ api, toast, getBrand, getDefaults: () => structuredClone(applied), getUsers: () => [...team.values()] })).catch(error => { exporterPromise = null; throw error; });
      await exporterPromise; if (active && !destroyed && epoch === session && version === revision && snapshot?.cobertura.completa === true) await exporter.open(selectedFilters);
    } catch (error) { if (active && epoch === session) toast(error.message, true); }
  }
  all('[data-reports-period]').forEach(button => button.addEventListener('click', () => { if (!active) return; const preset = button.dataset.reportsPeriod; currentPreset = preset; applied = { ...applied, ...reportsPeriod(preset) }; showAllTeam = false; void load(); }));
  all('[data-reports-filters]').forEach(button => button.addEventListener('click', () => void openFilters().catch(error => toast(error.message, true))));
  find('[data-reports-export]').addEventListener('click', () => void exportPdf());
  find('[data-reports-retry]').addEventListener('click', () => void load());
  find('[data-reports-more-team]').addEventListener('click', () => { if (snapshot) { showAllTeam = !showAllTeam; renderComparison(snapshot); } });
  find('[data-reports-close]').addEventListener('click', () => dialog.close());
  all('[data-reports-draft-period]').forEach(button => button.addEventListener('click', () => { const dates = reportsPeriod(button.dataset.reportsDraftPeriod); field('de').value = dates.de; field('ate').value = dates.ate; }));
  find('[data-reports-all-team]').addEventListener('click', () => { draftAll = true; draftTeam.clear(); selectDraftTeam(); });
  field('busca').addEventListener('input', selectDraftTeam);
  find('[data-reports-team-choices]').addEventListener('change', event => { const input = event.target.closest('[data-reports-person]'); if (!input) return; draftAll = false; if (input.checked) draftTeam.add(input.value); else draftTeam.delete(input.value); selectDraftTeam(); });
  form.addEventListener('change', event => {
    if (event.target.name === 'tipo') {
      if (field('tipo').value === 'todos') field('servicoId').value = '';
      draftScope();
    }
    if (event.target.name === 'servicoId' && field('servicoId').value) field('tipo').value = 'quartos';
  });
  form.addEventListener('submit', event => {
    event.preventDefault(); if (!active || !wizard?.isLast() || validDates() !== true || !draftAll && (!draftTeam.size || draftTeam.size > 50)) return;
    const service = ['areas', 'avulsas'].includes(field('tipo').value) ? '' : field('servicoId').value;
    applied = { de: field('de').value, ate: field('ate').value, base: field('base').value, tipo: service ? 'quartos' : field('tipo').value, camareiraIds: draftAll ? [] : [...draftTeam].sort(), servicoId: service };
    currentPreset = ['week', 'month', '30days'].find(preset => { const dates = reportsPeriod(preset); return dates.de === applied.de && dates.ate === applied.ate; }) || '';
    showAllTeam = false; dialog.close(); void load();
  });
  const suspend = () => { active = false; session++; revision++; filterOpenVersion++; inflight.clear(); loading = false; dialog.close(); exporter?.suspend(); find('[data-reports-loading]').hidden = true; controls(); };
  const resume = () => { if (destroyed) return; active = true; if (currentPreset) applied = { ...applied, ...reportsPeriod(currentPreset) }; void load(); };
  window.addEventListener('zanotto:suspend', suspend); window.addEventListener('zanotto:resume', resume); window.addEventListener('pagehide', suspend);
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  context(); controls();
  return { load, suspend, resume, filters: () => structuredClone(applied), destroy() { destroyed = true; suspend(); exporter?.destroy(); cache.clear(); window.removeEventListener('zanotto:suspend', suspend); window.removeEventListener('zanotto:resume', resume); window.removeEventListener('pagehide', suspend); } };
}
