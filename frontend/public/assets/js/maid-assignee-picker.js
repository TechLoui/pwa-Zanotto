// Choose the destination explicitly. Availability is fetched only for directed requests.
export function createMaidAssigneePicker(fieldset, { api, contextKey }) {
  if (!(fieldset instanceof HTMLFieldSetElement)) throw new TypeError('Seletor de camareira inválido.');
  const host = fieldset.querySelector('[data-assignee-control]');
  if (!host) throw new TypeError('Área de camareiras não encontrada.');
  const destinations = document.createElement('div'); destinations.className = 'maid-assignee-destinations';
  for (const [value, title, description, icon] of [['equipe', 'Disponível para todas', 'A primeira que assumir', 'team'], ['direcionada', 'Direcionar para uma camareira', 'Escolher quem vai receber', 'demands']]) {
    const label = document.createElement('label'); label.className = 'maid-assignee-destination';
    const input = document.createElement('input'); input.type = 'radio'; input.name = `${fieldset.id || 'maid-assignee'}-destino`; input.value = value; input.dataset.assigneeMode = value; input.className = 'maid-assignee-input'; input.setAttribute('aria-label', `${title}. ${description}`);
    const card = document.createElement('span'); card.className = 'maid-assignee-destination-card';
    const artwork = document.createElement('img'); artwork.src = `/assets/img/icons-modern/${icon}.webp`; artwork.width = 30; artwork.height = 30; artwork.alt = '';
    const name = document.createElement('strong'); name.textContent = value === 'equipe' ? 'Para todas' : 'Direcionada';
    const hint = document.createElement('small'); hint.textContent = value === 'equipe' ? description : 'Escolher camareira';
    const mark = document.createElement('span'); mark.className = 'maid-assignee-destination-mark'; mark.setAttribute('aria-hidden', 'true');
    card.append(artwork, name, hint, mark); label.append(input, card); destinations.append(label);
  }
  const details = document.createElement('details'); details.className = 'maid-assignee-dropdown';
  const trigger = document.createElement('summary'); trigger.dataset.assigneeTrigger = ''; trigger.setAttribute('aria-label', 'Escolher camareira');
  const chosenIcon = document.createElement('span'); chosenIcon.className = 'maid-assignee-chosen-icon'; chosenIcon.setAttribute('aria-hidden', 'true');
  const chosenCopy = document.createElement('span'); chosenCopy.className = 'maid-assignee-chosen-copy';
  const chosenName = document.createElement('strong'), chosenStatus = document.createElement('span'); chosenCopy.append(chosenName, chosenStatus);
  const caret = document.createElement('span'); caret.className = 'maid-assignee-caret'; caret.setAttribute('aria-hidden', 'true');
  trigger.append(chosenIcon, chosenCopy, caret);
  const options = document.createElement('div'); options.className = 'maid-assignee-options'; options.dataset.assigneeOptions = '';
  const feedback = document.createElement('div'); feedback.className = 'maid-assignee-feedback'; feedback.setAttribute('role', 'status');
  const feedbackText = document.createElement('span'), retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Tentar novamente'; retry.dataset.assigneeRetry = ''; retry.className = 'btn btn-link'; retry.hidden = true;
  feedback.append(feedbackText, retry); details.append(trigger, options); host.append(destinations, details, feedback);
  let records = [], selected = '', mode = '', ready = false, loading = false, locked = false, verified = true, generation = 0, contextEpoch = 0, context = '', cached = null, pending = null;
  const emit = () => fieldset.dispatchEvent(new CustomEvent('assigneestate', { bubbles: true }));
  const image = name => { const img = document.createElement('img'); img.src = `/assets/img/icons-modern/${name}.webp`; img.width = 27; img.height = 27; img.alt = ''; img.setAttribute('aria-hidden', 'true'); return img; };
  function availability(record) {
    if (!record) return { label: 'A primeira camareira que assumir', extra: '', icon: 'team', busy: false };
    const busy = record.status === 'em_atendimento';
    return { busy, icon: busy ? 'progress' : '', label: busy ? record.emAtendimento?.tipo === 'limpeza' ? 'Limpando' : 'Em atendimento' : 'Livre', extra: busy ? String(record.emAtendimento?.local || record.emAtendimento?.servicoNome || '') : record.pendentes ? `${record.pendentes} na fila` : '' };
  }
  function statusIcon(record) {
    const span = document.createElement('span'); span.className = `maid-assignee-status-icon${record && record.status === 'livre' ? ' is-check' : ''}`; span.setAttribute('aria-hidden', 'true');
    if (!record || record.status !== 'livre') span.append(image(record ? 'progress' : 'team'));
    return span;
  }
  function updateSummary() {
    const record = records.find(item => item.uid === selected), status = availability(record);
    chosenIcon.replaceChildren(statusIcon(record)); chosenIcon.classList.toggle('is-free', Boolean(record && !status.busy)); chosenIcon.classList.toggle('is-busy', status.busy);
    chosenName.textContent = record?.nome || 'Selecionar camareira';
    chosenStatus.textContent = loading ? 'Consultando camareiras…' : !ready ? 'Aguardando disponibilidade' : record ? `${status.label}${status.extra ? ` · ${status.extra}` : ''}` : 'Escolha quem vai receber';
    destinations.querySelectorAll('input').forEach(input => { input.checked = input.value === mode; input.disabled = locked || !verified || !context; });
    details.hidden = mode !== 'direcionada'; feedback.hidden = mode !== 'direcionada';
    trigger.setAttribute('aria-disabled', String(locked || loading || !ready || !verified));
    options.querySelectorAll('input').forEach(input => { input.checked = input.value === selected; input.disabled = mode !== 'direcionada' || locked || loading || !ready || !verified; });
    retry.disabled = locked || loading || !verified;
  }
  function renderOptions() {
    const fragment = document.createDocumentFragment();
    for (const record of records) {
      const id = record?.uid || '', status = availability(record), label = document.createElement('label');
      label.className = `maid-assignee-option${record ? status.busy ? ' is-busy' : ' is-free' : ' is-shared'}`; label.dataset.assigneeId = id;
      const input = document.createElement('input'); input.type = 'radio'; input.name = 'camareiraId'; input.value = id; input.className = 'maid-assignee-input';
      const card = document.createElement('span'); card.className = 'maid-assignee-card';
      const name = document.createElement('strong'); name.textContent = record?.nome || 'Disponível para a equipe';
      const state = document.createElement('span'); state.className = 'maid-assignee-state'; state.append(statusIcon(record), document.createTextNode(record ? status.label : 'A primeira que assumir'));
      card.append(name, state);
      if (status.extra) { const extra = document.createElement('span'); extra.className = 'maid-assignee-context'; extra.textContent = status.extra; card.append(extra); }
      if (record?.pendentes && status.busy) { const queue = document.createElement('span'); queue.className = 'maid-assignee-queue'; queue.textContent = `${record.pendentes} na fila`; card.append(queue); }
      label.append(input, card); fragment.append(label);
    }
    options.replaceChildren(fragment); updateSummary();
  }
  async function load({ reset = false } = {}) {
    if (!verified) return false;
    const nextContext = String(contextKey?.() || '');
    if (!nextContext) { ready = false; feedbackText.textContent = 'Aguarde a confirmação da propriedade.'; retry.hidden = false; updateSummary(); emit(); return false; }
    if (context !== nextContext) { context = nextContext; cached = null; pending = null; generation++; contextEpoch++; records = []; selected = ''; mode = ''; ready = false; options.replaceChildren(); }
    if (reset) { selected = ''; mode = ''; ready = false; generation++; details.open = false; }
    if (mode !== 'direcionada') { loading = false; feedbackText.textContent = ''; retry.hidden = true; updateSummary(); emit(); return true; }
    const version = ++generation, currentContext = context, epoch = contextEpoch;
    loading = true; ready = false; feedbackText.textContent = ''; retry.hidden = true; updateSummary(); emit();
    try {
      let response;
      if (cached && performance.now() - cached.at < 60000) response = cached.records;
      else {
        if (!pending) {
          const request = api.get('/limpezas/responsaveis').then(data => {
            if (!Array.isArray(data?.itens) || data.itens.some(item => !item || typeof item.uid !== 'string' || !item.uid || typeof item.nome !== 'string' || !item.nome.trim() || !['livre', 'em_atendimento'].includes(item.status) || !Number.isInteger(item.pendentes) || item.pendentes < 0 || (item.status === 'livre' ? item.emAtendimento !== null : !['limpeza', 'demanda'].includes(item.emAtendimento?.tipo)))) throw new Error('Resposta de disponibilidade inválida.');
            if (new Set(data.itens.map(item => item.uid)).size !== data.itens.length) throw new Error('Camareiras repetidas na resposta.');
            if (currentContext === context && epoch === contextEpoch && verified) cached = { at: performance.now(), records: data.itens };
            return data.itens;
          });
          pending = request;
          request.finally(() => { if (pending === request) pending = null; }).catch(() => {});
        }
        response = await pending;
      }
      if (version !== generation || !verified || currentContext !== context || epoch !== contextEpoch) return false;
      records = response; if (selected && !records.some(item => item.uid === selected)) selected = '';
      ready = true; feedbackText.textContent = records.length ? '' : 'Nenhuma camareira cadastrada para direcionar.'; renderOptions(); return true;
    } catch {
      if (version === generation && verified) { records = []; ready = false; options.replaceChildren(); feedbackText.textContent = 'Não foi possível consultar as camareiras.'; retry.hidden = false; }
      return false;
    } finally {
      if (version === generation) { loading = false; updateSummary(); emit(); }
    }
  }
  trigger.addEventListener('click', event => { if (locked || loading || !ready || !verified) event.preventDefault(); });
  destinations.addEventListener('change', event => {
    const input = event.target.closest('input[data-assignee-mode]');
    if (!input || locked || !verified || !context) return;
    mode = input.value; selected = ''; generation++; loading = false;
    details.open = mode === 'direcionada'; feedbackText.textContent = ''; retry.hidden = true;
    updateSummary(); emit();
    if (mode === 'direcionada') void load();
  });
  options.addEventListener('change', event => {
    const input = event.target.closest('input[name="camareiraId"]');
    if (!input || locked || loading || !ready || !verified) return;
    selected = input.value; updateSummary(); details.open = false; trigger.focus({ preventScroll: true });
    feedbackText.textContent = records.find(item => item.uid === selected)?.status === 'em_atendimento' ? 'A nova solicitação entra na fila dela.' : records.length ? '' : 'Nenhuma camareira cadastrada para direcionar.';
    emit();
  });
  retry.addEventListener('click', () => { void load(); });
  window.addEventListener('zanotto:suspend', () => { verified = false; generation++; contextEpoch++; cached = null; pending = null; ready = false; loading = false; records = []; selected = ''; mode = ''; details.open = false; options.replaceChildren(); updateSummary(); emit(); });
  window.addEventListener('zanotto:resume', () => { verified = true; });
  updateSummary();
  return { load, get value() { return mode === 'direcionada' ? selected : ''; }, get ready() { return verified && Boolean(context) && (mode === 'equipe' || mode === 'direcionada' && ready && !loading && records.some(record => record.uid === selected)); }, get disabled() { return locked; }, set disabled(value) { locked = Boolean(value); if (locked) details.open = false; updateSummary(); }, close() { details.open = false; generation++; loading = false; }, invalidate() { cached = null; } };
}
