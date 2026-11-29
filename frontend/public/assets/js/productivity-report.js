const ID = /^[A-Za-z0-9_-]{1,128}$/;
let instance = 0;
const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
function today() {
  const parts = Object.fromEntries(dayFormat.formatToParts(new Date()).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function presetDates(preset) {
  const ate = today(), start = new Date(`${ate}T12:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 6);
  return { de: preset === 'month' ? `${ate.slice(0, 8)}01` : start.toISOString().slice(0, 10), ate };
}
const dateLabel = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : '—';
const realDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && Number.isFinite(Date.parse(`${value}T12:00:00Z`))
  && new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) === value;

function allowedLogo(src) {
  if (typeof src !== 'string' || !src) return null;
  if (/^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(src) && src.length <= 246000) return src;
  try { const url = new URL(src, location.href); return url.origin === location.origin && ['http:', 'https:'].includes(url.protocol) ? url.href : null; }
  catch { return null; }
}
async function canvasLogo(src) {
  const safe = allowedLogo(src); if (!safe) return null;
  const image = new Image();
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => { image.onload = image.onerror = null; image.src = ''; reject(Error('Logo indisponível')); }, 5000);
    image.onload = () => { clearTimeout(timer); resolve(); }; image.onerror = () => { clearTimeout(timer); reject(Error('Logo indisponível')); }; image.src = safe;
  });
  if (!image.naturalWidth || !image.naturalHeight) return null;
  const scale = Math.min(1, 720 / image.naturalWidth, 300 / image.naturalHeight), canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

/** Management callers share a small guided exporter. Source data always comes from the canonical aggregate. */
export function createProductivityReport({ api, toast = () => {}, getUsers = () => [], getDefaults = () => ({}), getBrand = () => ({}) }) {
  const key = `productivity-report-${++instance}`;
  let dialog, form, wizard, error, generation = 0, destroyed = false, busy = false, loading = null, catalogPromise = null;
  let selected = new Set(), allTeam = true, team = [], services = [], trigger = null;
  const downloads = new Map();
  const field = name => form.elements.namedItem(name);
  const config = () => window.APP_CONFIG || {};
  function showError(message) { error.textContent = message; error.hidden = !message; }
  function validSession(version) { return !destroyed && version === generation && dialog?.open; }
  function invalidate() { generation++; busy = false; if (wizard) wizard.setBusy(false); }
  function close() { invalidate(); if (dialog?.open) dialog.close(); }
  function syncButtons(name, value) {
    form.querySelectorAll(`[data-report-${name}]`).forEach(button => button.setAttribute('aria-pressed', String(button.dataset[`report${name[0].toUpperCase()}${name.slice(1)}`] === value)));
  }
  function periodPreset(value) {
    if (value !== 'custom') { const dates = presetDates(value); field('de').value = dates.de; field('ate').value = dates.ate; }
    syncButtons('period', value);
  }
  function serviceControls() {
    const hidden = ['areas', 'avulsas'].includes(field('tipo').value); form.querySelector('[data-report-service-group]').hidden = hidden;
    form.querySelectorAll('[data-report-scope]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.reportScope === field('tipo').value)));
  }
  function renderTeam() {
    const list = form.querySelector('[data-report-team-list]'), search = field('pesquisa').value.trim().toLocaleLowerCase('pt-BR'); list.replaceChildren();
    for (const user of team) {
      if (search && !user.nome.toLocaleLowerCase('pt-BR').includes(search)) continue;
      const label = document.createElement('label'); label.className = 'productivity-person';
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.value = user.id; checkbox.dataset.reportMaid = ''; checkbox.checked = !allTeam && selected.has(user.id); checkbox.disabled = busy;
      const avatar = document.createElement('span'); avatar.className = 'productivity-person-avatar'; avatar.setAttribute('aria-hidden', 'true'); avatar.textContent = user.nome.trim().slice(0, 1).toLocaleUpperCase('pt-BR');
      const content = document.createElement('span'); const name = document.createElement('strong'); name.textContent = user.nome;
      const note = document.createElement('small'); note.textContent = user.ativo ? user.tipoFuncionarioNome || 'Funcionário' : 'Histórico disponível'; content.append(name, note);
      label.append(checkbox, avatar, content); list.append(label);
    }
    if (!list.children.length) { const empty = document.createElement('p'); empty.className = 'productivity-empty'; empty.textContent = search ? 'Nenhum nome encontrado.' : 'A equipe será conferida ao gerar o relatório.'; list.append(empty); }
    form.querySelector('[data-report-all]').setAttribute('aria-pressed', String(allTeam));
    form.querySelector('[data-report-team-summary]').textContent = allTeam ? 'Toda a equipe, incluindo o histórico do período.' : `${selected.size} funcionário(s) selecionado(s)`;
  }
  function renderServices(defaultId = '') {
    const list = form.querySelector('[data-report-service-list]'); list.replaceChildren();
    const values = new Map(services.map(service => [service.id, service.nome]));
    if (defaultId && !values.has(defaultId)) values.set(defaultId, 'Serviço anterior');
    for (const [id, name] of [['', 'Todos os serviços'], ...values]) {
      const button = document.createElement('button'); button.type = 'button'; button.dataset.reportService = id; button.textContent = name;
      button.setAttribute('aria-pressed', String(id === defaultId)); list.append(button);
    }
    field('servicoId').value = defaultId;
  }
  function reportFilters() {
    return { de: field('de').value, ate: field('ate').value, base: field('base').value, tipo: field('tipo').value,
      camareiraIds: allTeam ? [] : [...selected].sort(), servicoId: ['areas','avulsas'].includes(field('tipo').value) ? '' : field('servicoId').value };
  }
  function validate(index) {
    if (index === 0) {
      const { de, ate } = reportFilters();
      if (!realDate(de) || !realDate(ate) || de > ate) return 'Confira as datas do período.';
      if ((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / 86400000 + 1 > 366) return 'Escolha um período de até 366 dias.';
    }
    if (index === 1 && !allTeam && (!selected.size || selected.size > 50)) return 'Selecione de 1 a 50 funcionários ou escolha toda a equipe.';
    if (index === 3 && !field('titulo').value.trim()) return 'Dê um título ao relatório.';
    return true;
  }
  function review() {
    const values = reportFilters();
    const names = allTeam ? 'Toda a equipe' : team.filter(user => selected.has(user.id)).map(user => user.nome).join(', ');
    const content = [field('graficos').checked && 'Gráficos', field('comparativo').checked && 'Comparativo', field('financeiro').checked && 'Valores e pagamentos'].filter(Boolean);
    const summary = { titulo: field('titulo').value.trim(), periodo: `${dateLabel(values.de)} a ${dateLabel(values.ate)}`,
      base: values.base === 'conclusao' ? 'Data de conclusão dos serviços' : 'Data de solicitação · situação atual dos serviços', equipe: names,
      escopo: { todos: 'Quartos, áreas e tarefas avulsas', quartos: 'Quartos', areas: 'Áreas adicionais', avulsas: 'Tarefas avulsas' }[values.tipo],
      servico: values.tipo === 'areas' ? 'Demandas das áreas' : values.tipo === 'avulsas' ? 'Tarefas avulsas' : values.servicoId ? services.find(service => service.id === values.servicoId)?.nome || 'Serviço anterior' : 'Todos os serviços', conteudo: content.join(' · ') || 'Resumo operacional' };
    form.querySelectorAll('[data-report-review]').forEach(item => { item.textContent = summary[item.dataset.reportReview]; });
  }
  function setBusy(value) {
    busy = value; wizard.setBusy(value); form.setAttribute('aria-busy', String(value));
    form.querySelectorAll('[data-report-body] input,[data-report-body] button').forEach(element => { element.disabled = value; });
    form.querySelector('[data-wizard-submit]').textContent = value ? 'Preparando PDF…' : 'Baixar relatório PDF';
  }
  async function submit(event) {
    event.preventDefault(); if (busy || !wizard.isLast() || !dialog.open) return;
    const version = generation, values = reportFilters(), options = { title: field('titulo').value.trim(), includeCharts: field('graficos').checked,
      serviceName: services.find(service => service.id === values.servicoId)?.nome,
      includeComparison: field('comparativo').checked, includeFinance: field('financeiro').checked };
    showError(''); setBusy(true);
    try {
      const query = new URLSearchParams({ de: values.de, ate: values.ate, base: values.base, tipo: values.tipo });
      if (values.camareiraIds.length) query.set('camareiraIds', values.camareiraIds.join(','));
      if (values.servicoId) query.set('servicoId', values.servicoId);
      const snapshot = await api.get(`/relatorios/produtividade?${query}`);
      if (!validSession(version)) return;
      if (snapshot?.cobertura?.completa !== true) throw Error('Este período ultrapassa a cobertura do relatório. Volte e reduza as datas para gerar um PDF completo.');
      const brand = getBrand() || {}, sources = [...new Set([brand.logoSrc, snapshot.empresa?.branding?.logoDataUrl].filter(Boolean))];
      let logoDataUrl = null;
      for (const source of sources) { try { logoDataUrl = await canvasLogo(source); } catch { /* Text branding remains available. */ } if (logoDataUrl || !validSession(version)) break; }
      if (!validSession(version)) return;
      const primaryColor = /^#[\da-f]{6}$/i.test(brand.primaryColor || '') ? brand.primaryColor : snapshot.empresa?.branding?.primaryColor;
      const { createProductivityPdf } = await import(config().productivityPdfModuleUrl);
      if (!validSession(version)) return;
      const blob = await createProductivityPdf(snapshot, { ...options, logoDataUrl, primaryColor });
      if (!validSession(version)) return;
      if (!(blob instanceof Blob) || !blob.size) throw Error('Não foi possível preparar o arquivo PDF. Tente novamente.');
      const url = URL.createObjectURL(blob), link = document.createElement('a'); link.hidden = true; link.href = url;
      const property = String(snapshot.empresa?.nome || 'propriedade').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
      link.download = `produtividade-${property}-${values.de}-${values.ate}.pdf`; document.body.append(link); link.click(); link.remove();
      downloads.set(url, setTimeout(() => { URL.revokeObjectURL(url); downloads.delete(url); }, 10000));
      toast('Relatório PDF preparado.'); dialog.close();
    } catch (failure) { if (validSession(version)) showError(failure.message || 'Não foi possível gerar o relatório agora.'); }
    finally { if (version === generation && !destroyed) setBusy(false); }
  }
  async function ensureDialog() {
    if (dialog) return;
    if (!loading) loading = (async () => {
      const { createWizard } = await import(config().wizardModuleUrl);
      if (destroyed) return;
      dialog = document.createElement('dialog'); dialog.className = 'dialog wizard-dialog productivity-report-dialog'; dialog.setAttribute('aria-labelledby', `${key}-title`);
      dialog.innerHTML = `<header class="productivity-report-heading"><div><span class="eyebrow">PRODUTIVIDADE DA EQUIPE</span><h2 id="${key}-title">Seu relatório</h2></div><button type="button" class="productivity-report-close" data-report-close aria-label="Fechar relatório">×</button></header>
        <form><ol class="wizard-steps" aria-label="Etapas do relatório"><li data-wizard-label>Período</li><li data-wizard-label>Equipe</li><li data-wizard-label>Serviços</li><li data-wizard-label>Conteúdo</li><li data-wizard-label>Revisão</li></ol><p data-wizard-progress class="sr-only" aria-live="polite"></p>
        <div data-report-body class="productivity-report-body">
        <section data-wizard-step><h3>Qual período você quer ver?</h3><div class="productivity-choice-row" role="group" aria-label="Período"><button type="button" data-report-period="week">7 dias</button><button type="button" data-report-period="month">Este mês</button><button type="button" data-report-period="custom">Personalizar</button></div><div class="productivity-date-fields"><label>De<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label></div><span class="productivity-field-label">Usar a data de</span><input name="base" type="hidden" value="conclusao"><div class="productivity-base-options" role="group" aria-label="Base do período"><button type="button" data-report-base="conclusao" aria-pressed="true"><strong>Conclusão</strong><span>Produção entregue no período</span></button><button type="button" data-report-base="solicitacao" aria-pressed="false"><strong>Solicitação</strong><span>Demandas recebidas no período</span></button></div><p class="productivity-hint" data-report-base-note>Conta somente os serviços concluídos nas datas escolhidas.</p></section>
        <section data-wizard-step hidden><h3>Quem entra no relatório?</h3><button type="button" class="productivity-all-team" data-report-all aria-pressed="true"><span>Toda a equipe</span><span aria-hidden="true">✓</span></button><p class="productivity-hint" data-report-team-summary>Toda a equipe, incluindo o histórico do período.</p><label class="productivity-team-search">Buscar nome<input type="search" name="pesquisa" placeholder="Nome do funcionário" autocomplete="off"></label><div class="productivity-team-list" data-report-team-list></div></section>
        <section data-wizard-step hidden><h3>Quais atendimentos incluir?</h3><span class="productivity-field-label">Atendimentos</span><input type="hidden" name="tipo" value="todos"><div class="productivity-choice-row" role="group" aria-label="Tipo de atendimento"><button type="button" data-report-scope="todos" aria-pressed="true">Todos</button><button type="button" data-report-scope="quartos" aria-pressed="false">Quartos</button><button type="button" data-report-scope="areas" aria-pressed="false">Áreas</button><button type="button" data-report-scope="avulsas" aria-pressed="false">Avulsas</button></div><div data-report-service-group><span class="productivity-field-label">Serviço nos quartos</span><input type="hidden" name="servicoId"><div class="productivity-service-list" data-report-service-list role="group" aria-label="Serviço"></div></div></section>
        <section data-wizard-step hidden><h3>Personalize o conteúdo</h3><label>Título do relatório<input name="titulo" maxlength="100" required value="Produtividade da equipe"></label><div class="productivity-inclusions"><label><span><strong>Gráficos</strong><small>Evolução por dia e serviços</small></span><input name="graficos" type="checkbox" checked></label><label><span><strong>Comparativo da equipe</strong><small>Produção por camareira</small></span><input name="comparativo" type="checkbox" checked></label><label><span><strong>Valores e pagamentos</strong><small>Situação atual dos valores históricos</small></span><input name="financeiro" type="checkbox"></label></div></section>
        <section data-wizard-step hidden><h3>Pronto para gerar</h3><dl class="productivity-report-review"><div class="productivity-review-title"><dt>Relatório</dt><dd data-report-review="titulo"></dd></div><div><dt>Período</dt><dd data-report-review="periodo"></dd></div><div><dt>Base</dt><dd data-report-review="base"></dd></div><div><dt>Equipe</dt><dd data-report-review="equipe"></dd></div><div><dt>Atendimentos</dt><dd data-report-review="escopo"></dd></div><div><dt>Serviço</dt><dd data-report-review="servico"></dd></div><div><dt>Conteúdo</dt><dd data-report-review="conteudo"></dd></div></dl><p class="productivity-hint">Logo e cores da propriedade no arquivo.</p></section></div>
        <footer class="wizard-actions productivity-report-actions"><p class="productivity-report-error" role="alert" hidden></p><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" data-wizard-submit hidden>Baixar relatório PDF</button></footer></form>`;
      document.body.append(dialog); form = dialog.querySelector('form'); error = dialog.querySelector('[role=alert]');
      wizard = createWizard(form, { dialog, errorElement: error, validateStep: validate, onReview: review,
        onStepChange: () => { form.querySelector('[data-report-body]').scrollTop = 0; } });
      form.addEventListener('submit', submit); dialog.querySelector('[data-report-close]').addEventListener('click', close);
      dialog.addEventListener('close', () => { invalidate(); if (trigger?.isConnected) trigger.focus({ preventScroll: true }); });
      dialog.addEventListener('cancel', invalidate);
      form.addEventListener('click', event => {
        if (busy) return; const target = event.target.closest('button'); if (!target) return;
        if (target.hasAttribute('data-report-period')) periodPreset(target.dataset.reportPeriod);
        if (target.hasAttribute('data-report-base')) { field('base').value = target.dataset.reportBase; syncButtons('base', field('base').value); form.querySelector('[data-report-base-note]').textContent = field('base').value === 'conclusao' ? 'Conta somente os serviços concluídos nas datas escolhidas.' : 'Mostra as demandas recebidas e a situação atual de cada uma.'; }
        if (target.hasAttribute('data-report-scope')) { field('tipo').value = target.dataset.reportScope; if (field('tipo').value !== 'quartos') { field('servicoId').value = ''; syncButtons('service', ''); } serviceControls(); }
        if (target.hasAttribute('data-report-service')) { field('servicoId').value = target.dataset.reportService; syncButtons('service', field('servicoId').value); if (field('servicoId').value) { field('tipo').value = 'quartos'; serviceControls(); } }
        if (target.hasAttribute('data-report-all')) { allTeam = true; selected.clear(); renderTeam(); }
      });
      form.addEventListener('change', event => {
        if (event.target.matches('[data-report-maid]')) { const id = event.target.value; allTeam = false; event.target.checked ? selected.add(id) : selected.delete(id); renderTeam(); form.querySelector(`[data-report-maid][value="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }); }
        if (['de', 'ate'].includes(event.target.name)) periodPreset('custom');
      });
      field('pesquisa').addEventListener('input', renderTeam);
    })().finally(() => { loading = null; });
    await loading;
  }
  async function open(overrides = {}) {
    if (destroyed) return;
    const version = ++generation, defaults = { ...(getDefaults() || {}), ...overrides };
    trigger = document.activeElement; await ensureDialog(); if (destroyed || version !== generation) return;
    const dates = presetDates('week'); form.reset(); field('de').value = defaults.de || dates.de; field('ate').value = defaults.ate || dates.ate;
    field('base').value = defaults.base === 'solicitacao' ? 'solicitacao' : 'conclusao'; field('tipo').value = ['areas', 'quartos', 'avulsas'].includes(defaults.tipo) ? defaults.tipo : 'todos';
    selected = new Set((Array.isArray(defaults.camareiraIds) ? defaults.camareiraIds : []).filter(id => typeof id === 'string' && ID.test(id))); allTeam = !selected.size;
    team = []; services = []; field('pesquisa').value = ''; field('titulo').value = defaults.title?.trim().slice(0, 100) || 'Produtividade da equipe';
    syncButtons('base', field('base').value); form.querySelector('[data-report-base-note]').textContent = field('base').value === 'conclusao' ? 'Conta somente os serviços concluídos nas datas escolhidas.' : 'Mostra as demandas recebidas e a situação atual de cada uma.';
    const week = presetDates('week'), month = presetDates('month'); syncButtons('period', field('de').value === week.de && field('ate').value === week.ate ? 'week' : field('de').value === month.de && field('ate').value === month.ate ? 'month' : 'custom');
    renderTeam(); renderServices(typeof defaults.servicoId === 'string' && ID.test(defaults.servicoId) ? defaults.servicoId : ''); if (field('servicoId').value && field('tipo').value !== 'areas') field('tipo').value = 'quartos'; serviceControls(); wizard.reset(); setBusy(false); showError('');
    if (!dialog.open) dialog.showModal();
    if (Array.isArray(defaults.catalog)) catalogPromise = Promise.resolve(defaults.catalog);
    else if (!catalogPromise) catalogPromise = api.get('/servicos').catch(failure => { catalogPromise = null; throw failure; });
    const results = await Promise.allSettled([Promise.resolve().then(getUsers), catalogPromise]); if (!validSession(version)) return;
    const list = results[0].status === 'fulfilled' && Array.isArray(results[0].value) ? results[0].value : [];
    const usersById = new Map(list.filter(user => (!user.role || user.role === 'camareira') && ID.test(user.uid || user.id || '')).map(user => [user.uid || user.id, { id: user.uid || user.id, nome: String(user.nome || 'Funcionário'), ativo: user.ativo === true, tipoFuncionarioNome: user.tipoFuncionarioNome || 'Funcionário' }]));
    selected.forEach(id => { if (!usersById.has(id)) usersById.set(id, { id, nome: 'Conta anterior', ativo: false }); });
    team = [...usersById.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    services = results[1].status === 'fulfilled' && Array.isArray(results[1].value) ? results[1].value.filter(service => ID.test(service.id || '')).map(service => ({ id: service.id, nome: String(service.nome || 'Serviço') })) : [];
    renderTeam(); renderServices(field('servicoId').value); field('pesquisa').closest('label').hidden = team.length < 7; if (wizard.isLast()) review();
    if (results.some(result => result.status === 'rejected')) toast('Algumas opções não carregaram. O relatório geral continua disponível.', true);
  }
  function destroy() {
    destroyed = true; close(); dialog?.remove();
    for (const [url, timer] of downloads) { clearTimeout(timer); URL.revokeObjectURL(url); } downloads.clear();
  }
  return { open, suspend: close, destroy };
}
