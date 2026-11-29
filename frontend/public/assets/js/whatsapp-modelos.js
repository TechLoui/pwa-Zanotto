/** Message editing is local until Save. No edit, preview or restore sends WhatsApp. */
export function createWhatsappModelos({ api, esc, toast, createWizard, onBusy = () => {} }) {
  const panel = document.getElementById('whatsapp-panel-modelos');
  const $ = id => document.getElementById(id);
  const editor = $('whatsapp-modelo-conteudo'), form = $('form-whatsapp-modelo');
  const editorDialog = $('whatsapp-modelo-dialog'), dialog = $('whatsapp-modelo-restaurar-dialog');
  const drafts = new Map();
  let models = [], selected = null, active = false, loaded = false, verified = false, sessionVerified = true;
  let loading = null, writing = false, generation = 0, disposed = false, wizard = null, returnToEditor = false;
  const current = () => models.find(model => model.id === selected);
  const draft = model => drafts.has(model.id) ? drafts.get(model.id) : model.conteudo;
  const changed = model => draft(model) !== model.conteudo;
  function status(message, error = false) {
    $('whatsapp-modelos-status').textContent = message;
    $('whatsapp-modelos-status').hidden = !message;
    $('whatsapp-modelos-status').classList.toggle('is-error', error);
    const feedback = $('whatsapp-modelo-feedback');
    feedback.textContent = message; feedback.hidden = !message; feedback.setAttribute('role', error ? 'alert' : 'status');
    feedback.classList.toggle('is-error', error);
    const restoreFeedback = $('whatsapp-modelo-restaurar-feedback');
    restoreFeedback.textContent = error ? message : ''; restoreFeedback.hidden = !error || !message;
  }
  function validate(model, content) {
    if (!content.trim()) return 'Escreva uma mensagem antes de salvar.';
    if (content.length > 3000) return 'Use até 3.000 caracteres no modelo.';
    const allowed = new Set(model.variaveis.map(variable => variable.chave));
    const invalid = [], consumed = content.replace(/\{([a-z_][a-z0-9_]*)\}/g, (token, key) => {
      if (!allowed.has(key)) invalid.push(token);
      return '';
    });
    if (/[{}]/.test(consumed)) return 'Confira as variáveis: use uma chave de cada lado, como {camareira}.';
    if (invalid.length) return `Variável não disponível neste modelo: ${[...new Set(invalid)].join(', ')}.`;
    return '';
  }
  function preview(model, content) {
    const samples = new Map(model.variaveis.map(variable => [variable.chave, variable.exemplo]));
    return content.trim().replace(/\{([a-z_][a-z0-9_]*)\}/g, (token, key) => samples.has(key) ? String(samples.get(key) ?? '') : token);
  }
  function validationMessage(model, content) {
    return validate(model, content) || (preview(model, content).length > 4000 ? 'A prévia ultrapassa o limite de 4.000 caracteres. Reduza o texto.' : '');
  }
  function renderPreview() {
    const model = current(); if (!model) return;
    const content = draft(model), error = validationMessage(model, content), rendered = preview(model, content);
    $('whatsapp-modelo-previa').textContent = rendered || 'Sua mensagem aparece aqui enquanto você escreve.';
    $('whatsapp-modelo-contagem').textContent = `${content.length.toLocaleString('pt-BR')} / 3.000`;
    $('whatsapp-modelo-validacao').textContent = error;
    $('whatsapp-modelo-validacao').hidden = !error;
    editor.setAttribute('aria-invalid', String(Boolean(error)));
    const draftLabel = changed(model) ? 'Alterações não salvas' : model.personalizado ? 'Modelo personalizado' : 'Modelo padrão';
    if ($('whatsapp-modelo-rascunho').textContent !== draftLabel) $('whatsapp-modelo-rascunho').textContent = draftLabel;
    $('whatsapp-modelo-rascunho').classList.toggle('is-dirty', changed(model));
    controls();
  }
  function controls() {
    const model = current(), busy = Boolean(loading) || writing;
    panel.setAttribute('aria-busy', String(busy));
    const blocked = busy || !verified || !sessionVerified || disposed;
    wizard?.setBusy(blocked);
    editor.disabled = blocked || !model;
    $('whatsapp-modelo-salvar').disabled = blocked || !model || !wizard?.isLast() || !changed(model) || Boolean(validationMessage(model, draft(model)));
    form.querySelector('[data-wizard-next]').disabled = blocked || !model;
    $('whatsapp-modelo-restaurar').disabled = blocked || !model || (!model.personalizado && !changed(model));
    $('whatsapp-modelo-variaveis').querySelectorAll('button').forEach(button => button.disabled = blocked);
    $('whatsapp-modelos-lista').querySelectorAll('button').forEach(button => button.disabled = writing);
    $('whatsapp-modelo-restaurar-confirmar').disabled = blocked || !model || (!model.personalizado && !changed(model));
    editorDialog.querySelectorAll('[data-close-model-editor]').forEach(button => button.disabled = writing);
    dialog.querySelectorAll('[data-close-model-restore]').forEach(button => button.disabled = writing);
    onBusy(busy || !sessionVerified);
  }
  function renderCards() {
    $('whatsapp-modelos-lista').innerHTML = models.map(model => `<button type="button" class="whatsapp-model-card" data-template-id="${esc(model.id)}" aria-haspopup="dialog" aria-controls="whatsapp-modelo-dialog" aria-pressed="${model.id === selected}" title="${esc(model.descricao)}"><span class="whatsapp-model-card-art"><img src="/assets/img/icons-modern/${model.id === 'demanda_direcionada' ? 'demands' : model.id === 'lembrete_servico_quarto' ? 'schedule' : model.id === 'teste_conexao' ? 'send-test' : 'services'}.webp" width="44" height="44" alt="" aria-hidden="true"></span><span><strong>${esc(model.nome)}</strong><span class="whatsapp-model-card-state">${changed(model) ? 'Rascunho pendente' : model.personalizado ? 'Personalizado' : 'Padrão'}</span></span></button>`).join('');
  }
  function renderEditor() {
    const model = current();
    if (!model) { controls(); return; }
    $('whatsapp-modelo-titulo').textContent = model.nome;
    $('whatsapp-modelo-descricao').textContent = model.descricao;
    editor.value = draft(model);
    $('whatsapp-modelo-variaveis').innerHTML = model.variaveis.map(variable => `<button type="button" class="whatsapp-variable" data-model-variable="${esc(variable.chave)}" title="${esc(variable.descricao)}"><strong>{${esc(variable.chave)}}</strong><span>${esc(variable.descricao)}</span></button>`).join('');
    renderPreview();
  }
  function accept(value, { savedId = null } = {}) {
    const incoming = Array.isArray(value?.modelos) ? value.modelos : value?.modelo ? [value.modelo] : value?.id ? [value] : [];
    if (!incoming.length) throw new Error('Não foi possível ler os modelos. Tente atualizar.');
    for (const model of incoming) {
      if (!model.id || typeof model.conteudo !== 'string' || !Array.isArray(model.variaveis)) throw new Error('Modelo recebido em formato inválido.');
      const index = models.findIndex(item => item.id === model.id);
      if (index >= 0) models[index] = model; else models.push(model);
      if (model.id === savedId) drafts.delete(model.id);
    }
    if (!models.some(model => model.id === selected)) selected = null;
    loaded = true; renderCards(); renderEditor();
  }
  async function refresh() {
    if (disposed || !sessionVerified || document.hidden) return;
    if (writing) return;
    if (loading) return loading.then(() => { if (active && !verified && sessionVerified && !disposed && !document.hidden) return refresh(); });
    const ticket = generation;
    verified = false;
    status(loaded ? 'Conferindo os modelos salvos…' : 'Carregando os modelos da propriedade…');
    loading = (async () => {
      const value = await api.get('/whatsapp/modelos');
      if (disposed || ticket !== generation || !sessionVerified || document.hidden) return;
      accept(value); verified = true; status('');
    })().catch(error => {
      if (!disposed && ticket === generation) { verified = false; status(error.message || 'Não foi possível carregar os modelos. Use Atualizar para tentar novamente.', true); }
    }).finally(() => { loading = null; if (!disposed) controls(); });
    controls(); return loading;
  }
  $('whatsapp-modelos-lista').addEventListener('click', event => {
    const button = event.target.closest('[data-template-id]'); if (!button || writing) return;
    selected = button.dataset.templateId; renderCards(); renderEditor();
    $('whatsapp-modelo-variaveis-detalhes').open = false;
    if (verified && sessionVerified) status('');
    editorDialog.showModal(); wizard.reset({ focus: true }); controls();
  });
  editor.addEventListener('input', () => {
    if (!current() || writing || !verified || !sessionVerified || disposed) return;
    drafts.set(selected, editor.value); renderCards(); renderPreview();
  });
  $('whatsapp-modelo-variaveis').addEventListener('click', event => {
    const button = event.target.closest('[data-model-variable]'); if (!button || button.disabled) return;
    const token = '{' + button.dataset.modelVariable + '}';
    const start = editor.selectionStart ?? editor.value.length, end = editor.selectionEnd ?? start;
    const content = editor.value.slice(0, start) + token + editor.value.slice(end);
    if (content.length > 3000) { status('O modelo já está no limite de caracteres.', true); return; }
    editor.value = content; editor.focus(); editor.setSelectionRange(start + token.length, start + token.length);
    drafts.set(selected, content); renderCards(); renderPreview();
  });
  async function write(path, body, { restoring = false } = {}) {
    const model = current(); if (!model || writing || loading || !verified || !sessionVerified) return;
    const id = model.id, ticket = generation;
    writing = true; controls(); status(restoring ? 'Restaurando o modelo…' : 'Salvando o modelo…');
    try {
      const value = restoring ? await api.post(path, {}) : await api.patch(path, body);
      if (disposed || ticket !== generation || !sessionVerified) return;
      accept(value, { savedId: id }); status(restoring ? 'Modelo padrão restaurado.' : 'Modelo salvo. Os próximos avisos usarão este texto.');
      if (restoring) { wizard.reset(); if (dialog.open) dialog.close(); }
      else if (editorDialog.open) editorDialog.close();
      toast(restoring ? 'Modelo padrão restaurado' : 'Modelo salvo');
    } catch (error) { if (!disposed && ticket === generation) status(error.message || 'Não foi possível salvar. Seu rascunho continua aqui.', true); }
    finally { writing = false; if (!disposed) { controls(); if (!verified && sessionVerified && active && !document.hidden) void refresh(); } }
  }
  wizard = createWizard(form, {
    dialog: editorDialog,
    errorElement: $('whatsapp-modelo-validacao'),
    validateStep() {
      const model = current();
      if (!model || !verified || !sessionVerified || disposed) return 'Atualize os modelos antes de continuar.';
      return validationMessage(model, draft(model)) || true;
    },
    onReview: () => renderPreview(),
    onStepChange: () => controls(),
  });
  form.addEventListener('submit', event => {
    event.preventDefault(); const model = current(); if (!model || !wizard.isLast() || $('whatsapp-modelo-salvar').disabled) return;
    void write('/whatsapp/modelos/' + encodeURIComponent(model.id), { conteudo: draft(model) });
  });
  $('whatsapp-modelo-restaurar').addEventListener('click', () => {
    if ($('whatsapp-modelo-restaurar').disabled) return;
    $('whatsapp-modelo-restaurar-nome').textContent = current().nome;
    $('whatsapp-modelo-restaurar-feedback').hidden = true;
    returnToEditor = true; editorDialog.close();
    dialog.showModal();
  });
  $('whatsapp-modelo-restaurar-confirmar').addEventListener('click', () => {
    const model = current(); if (!model || $('whatsapp-modelo-restaurar-confirmar').disabled) return;
    void write('/whatsapp/modelos/' + encodeURIComponent(model.id) + '/restaurar', {}, { restoring: true });
  });
  dialog.querySelectorAll('[data-close-model-restore]').forEach(button => button.addEventListener('click', () => { if (!writing) dialog.close(); }));
  dialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (!returnToEditor) return;
    returnToEditor = false;
    if (!active || disposed) return;
    if (!editorDialog.open) editorDialog.showModal();
    controls(); $('whatsapp-modelo-restaurar').focus({ preventScroll: true });
  });
  editorDialog.querySelectorAll('[data-close-model-editor]').forEach(button => button.addEventListener('click', () => { if (!writing) editorDialog.close(); }));
  editorDialog.addEventListener('cancel', event => { if (writing) event.preventDefault(); });
  editorDialog.addEventListener('close', () => {
    if (!returnToEditor && active && !disposed && selected) $('whatsapp-modelos-lista').querySelector(`[data-template-id="${CSS.escape(selected)}"]`)?.focus({ preventScroll: true });
  });
  window.addEventListener('zanotto:suspend', () => { generation++; sessionVerified = false; verified = false; controls(); });
  window.addEventListener('zanotto:resume', event => {
    if (event.detail?.initial) return;
    generation++; sessionVerified = true; verified = false; controls();
    if (active) void refresh();
  });
  window.addEventListener('pagehide', () => { disposed = true; generation++; verified = false; controls(); });
  window.addEventListener('pageshow', event => { if (event.persisted) { disposed = false; sessionVerified = false; verified = false; controls(); } });
  controls();
  return { refresh, setActive(value) {
    active = value;
    if (!active) { returnToEditor = false; if (dialog.open) dialog.close(); if (editorDialog.open) editorDialog.close(); }
    if (active && (!loaded || !verified)) void refresh();
  }, get busy() { return Boolean(loading) || writing; } };
}
