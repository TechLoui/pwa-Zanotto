const zone = 'America/Sao_Paulo';
const { createManualRefresh } = await import(window.APP_CONFIG.refreshCooldownModuleUrl);
const stamp = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }).format(d) : 'Não informado'; };
function hotelDay(offset = 0) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day) + offset)).toISOString().slice(0, 10);
}
export const ROOM_REQUEST_STATUS = {
  aguardando_aceite: { label: 'Aguardando aceite', className: 'rs-waiting' }, aceito: { label: 'Aceito', className: 'rs-accepted' },
  em_atendimento: { label: 'Em atendimento', className: 'rs-active' }, concluido: { label: 'Concluído', className: 'rs-done' },
  cancelado: { label: 'Cancelado', className: 'rs-neutral' }, expirado: { label: 'Expirado', className: 'rs-neutral' },
};
export function createRoomServiceManagement({ api, toast, esc, animateNumber, createWizard }) {
  const byId = id => document.getElementById(id), tabs = [...document.querySelectorAll('[data-room-service-tab]')];
  const period = byId('room-service-period'), filter = byId('room-service-status-filter'), list = byId('room-service-requests'), notice = byId('room-service-notice');
  const configForm = byId('room-service-settings'), configFields = byId('room-service-settings-fields'), configStatus = byId('room-service-settings-status');
  const configDialog = byId('room-service-settings-dialog'), configTrigger = byId('room-service-open-settings'), configError = byId('room-service-settings-error');
  const refresh = byId('room-service-refresh'), search = byId('room-service-room-search'), qrDialog = byId('dlg-room-service-qr');
  let records = [], rooms = [], coverage = null, applied = null, requestBusy = false, actionBusy = false, requestLoaded = false, requestVersion = 0;
  let configLoaded = false, configBusy = false, configSessionVerified = true, savedConfig = null, roomsLoaded = false, roomsBusy = false, qrVersion = 0, qrOrigin = null;
  const qrCache = new Map(), qrPending = new Map(), query = new URLSearchParams(location.search);
  const manualRefresh = createManualRefresh(refresh, () => loadRequests());
  const badge = status => { const item = ROOM_REQUEST_STATUS[status] || { label: status || 'Não informado', className: 'rs-neutral' }; return `<span class="room-service-badge ${item.className}">${esc(item.label)}</span>`; };
  const dirty = () => !applied || period.de.value !== applied.de || period.ate.value !== applied.ate;
  const locked = () => requestBusy || actionBusy || !requestLoaded || dirty();
  function message(value, error = false) { notice.textContent = value; notice.hidden = !value; notice.classList.toggle('is-error', error); }
  function controls() {
    period.querySelectorAll('input,select,button').forEach(el => el.disabled = requestBusy || actionBusy);
    manualRefresh.setBusy(requestBusy || actionBusy);
    list.querySelectorAll('[data-cancel-room-request]').forEach(button => button.disabled = locked());
    document.querySelectorAll('[data-room-service-status]').forEach(button => button.disabled = requestBusy || actionBusy || !requestLoaded);
    if (requestLoaded && dirty() && !requestBusy) message('Período alterado. Aplique o período para atualizar os pedidos e liberar as ações.');
    else if (requestLoaded && !dirty() && notice.textContent.startsWith('Período alterado.')) message(coverage?.parcial ? `Exibindo uma parte dos pedidos: limite de ${coverage.limite || 200} registros. Consulte um período menor para conferir o restante.` : '');
  }
  function renderRequests() {
    const filtered = records.filter(item => !filter.value || (filter.value === 'ativos' ? ['aceito', 'em_atendimento'].includes(item.status) : item.status === filter.value));
    animateNumber('room-service-count-total', records.length, { format: 'integer' });
    animateNumber('room-service-count-waiting', records.filter(item => item.status === 'aguardando_aceite').length, { format: 'integer' });
    animateNumber('room-service-count-active', records.filter(item => ['aceito', 'em_atendimento'].includes(item.status)).length, { format: 'integer' });
    animateNumber('room-service-count-done', records.filter(item => item.status === 'concluido').length, { format: 'integer' });
    animateNumber('room-service-count-cancelled', records.filter(item => item.status === 'cancelado').length, { format: 'integer' });
    animateNumber('room-service-count-expired', records.filter(item => item.status === 'expirado').length, { format: 'integer' });
    document.querySelectorAll('[data-room-service-status]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.roomServiceStatus === filter.value)));
    byId('room-service-requests-caption').textContent = `${filtered.length} de ${records.length} pedido(s) retornado(s), pela data agendada${applied ? ` · ${applied.de.split('-').reverse().join('/')} a ${applied.ate.split('-').reverse().join('/')}` : ''}.`;
    list.innerHTML = filtered.length ? filtered.map(item => `<article class="room-service-request-card"><div class="room-service-request-heading"><div><small>QUARTO</small><h3>${esc(item.quartoNumero || 'Não informado')}</h3><strong>${esc(item.servicoNome || 'Serviço')}</strong></div>${badge(item.status)}</div><dl class="room-service-request-data"><div><dt>Horário solicitado</dt><dd>${esc(stamp(item.agendadoParaISO))}</dd></div><div><dt>Responsável</dt><dd>${esc(item.camareiraNome || 'Aguardando aceite')}</dd></div><div><dt>Pedido registrado</dt><dd>${esc(stamp(item.solicitadoEm))}</dd></div><div><dt>Lembrete</dt><dd>${esc({ pendente: 'Programado', enviando: 'Em envio', enviado: 'Enviado', falha: 'Envio não confirmado', cancelado: 'Cancelado' }[item.lembreteStatus] || 'Não informado')}</dd></div></dl>${item.observacao ? `<p class="room-service-observation">${esc(item.observacao)}</p>` : ''}${['aguardando_aceite', 'aceito'].includes(item.status) ? `<div class="form-actions"><button type="button" class="btn btn-link" data-cancel-room-request="${esc(item.id)}">Cancelar pedido</button></div>` : ''}</article>`).join('') : '<div class="empty-state"><strong>Nenhum pedido para este filtro</strong><p>Os pedidos enviados pelos hóspedes aparecerão aqui.</p></div>';
    if (coverage?.parcial) message(`Exibindo uma parte dos pedidos: limite de ${coverage.limite || 200} registros. Consulte um período menor para conferir o restante.`);
    controls();
  }
  async function loadRequests() {
    if (requestBusy || actionBusy) return;
    if (!period.reportValidity()) return;
    if (period.de.value > period.ate.value) { message('A data inicial deve ser anterior ou igual à data final.', true); return; }
    const dates = { de: period.de.value, ate: period.ate.value }, version = ++requestVersion;
    requestBusy = true; controls(); message('Carregando pedidos…');
    try {
      const response = await api.get('/servico-quarto/pedidos?' + new URLSearchParams(dates));
      if (version !== requestVersion) return;
      if (!Array.isArray(response.itens)) throw new Error('Não foi possível interpretar os pedidos recebidos.');
      records = response.itens; coverage = response; applied = dates; requestLoaded = true; message(''); renderRequests();
    } catch (error) { requestLoaded = false; message(`Não foi possível atualizar os pedidos. ${error.message}`, true); }
    finally { requestBusy = false; controls(); }
  }
  period.de.value = hotelDay(); period.ate.value = hotelDay(7);
  period.addEventListener('submit', event => { event.preventDefault(); void loadRequests(); });
  for (const input of [period.de, period.ate]) input.addEventListener('input', () => { if (notice.textContent === 'A data inicial deve ser anterior ou igual à data final.') message(''); controls(); });
  filter.addEventListener('change', () => { if (!requestBusy && !actionBusy) renderRequests(); });
  document.querySelectorAll('[data-room-service-status]').forEach(button => button.addEventListener('click', () => { if (requestBusy || actionBusy || !requestLoaded) return; filter.value = button.dataset.roomServiceStatus; filter.dispatchEvent(new Event('change')); }));
  list.addEventListener('click', async event => {
    const button = event.target.closest('[data-cancel-room-request]'); if (!button || locked()) return;
    const item = records.find(record => record.id === button.dataset.cancelRoomRequest); if (!item || !confirm(`Cancelar ${item.servicoNome || 'o serviço'} do quarto ${item.quartoNumero}?`)) return;
    actionBusy = true; controls();
    try { const updated = await api.post(`/servico-quarto/pedidos/${encodeURIComponent(item.id)}/cancelar`, {}); records = records.map(record => record.id === item.id ? updated : record); message('Pedido cancelado.'); renderRequests(); toast('Pedido cancelado'); }
    catch (error) { message(error.message, true); }
    finally { actionBusy = false; controls(); }
  });
  function configControls() {
    const locked = configBusy || !configLoaded || !configSessionVerified;
    configFields.disabled = locked; configForm.setAttribute('aria-busy', String(configBusy));
    configWizard.setBusy(locked);
    configTrigger.disabled = locked; byId('room-service-close-settings').disabled = configBusy;
    byId('room-service-save-settings').textContent = configBusy ? 'Salvando…' : 'Salvar configuração';
    byId('room-service-retry-settings').disabled = configBusy || !configSessionVerified;
  }
  function fillConfig(config) {
    configForm.habilitado.checked = config.habilitado === true; configForm.identificacaoModo.value = config.identificacaoModo === 'email' ? 'email' : 'telefone';
    for (const name of ['inicio', 'fim', 'intervaloMin', 'antecedenciaMin', 'diasAntecedenciaMax']) configForm.elements.namedItem(name).value = config.agenda?.[name] ?? '';
    configForm.lembreteAntecedenciaMin.value = config.lembreteAntecedenciaMin ?? '';
    configForm.aceiteAntecedenciaMin.value = config.aceiteAntecedenciaMin ?? '';
  }
  function configBody() {
    const agenda = { inicio: configForm.inicio.value, fim: configForm.fim.value };
    for (const name of ['intervaloMin', 'antecedenciaMin', 'diasAntecedenciaMax']) agenda[name] = Number(configForm.elements.namedItem(name).value);
    return { habilitado: configForm.habilitado.checked, identificacaoModo: configForm.identificacaoModo.value, agenda, aceiteAntecedenciaMin: Number(configForm.aceiteAntecedenciaMin.value), lembreteAntecedenciaMin: Number(configForm.lembreteAntecedenciaMin.value) };
  }
  function describeConfig(config) {
    const agenda = config.agenda || {}, hours = agenda.inicio && agenda.fim ? `${agenda.inicio} às ${agenda.fim}, a cada ${agenda.intervaloMin} min` : 'Horários não informados';
    const days = Number(agenda.diasAntecedenciaMax), advance = Number(agenda.antecedenciaMin);
    return {
      acesso: config.habilitado === true ? 'Habilitados' : 'Desabilitados',
      identificacao: config.identificacaoModo === 'email' ? 'E-mail da reserva' : 'Telefone da reserva',
      horarios: `${hours} (Brasília)`,
      agenda: `${advance === 0 ? 'Sem antecedência mínima' : `Mínimo de ${advance} min`}; ${days === 0 ? 'somente no mesmo dia' : `até ${days} ${days === 1 ? 'dia' : 'dias'} antes`}`,
      equipe: `Aceite ${config.aceiteAntecedenciaMin} min antes; lembrete ${config.lembreteAntecedenciaMin} min antes`,
    };
  }
  function renderConfigSummary() {
    const summary = byId('room-service-settings-summary');
    summary.hidden = !savedConfig;
    if (!savedConfig) { summary.textContent = ''; return; }
    const values = describeConfig(savedConfig);
    summary.innerHTML = `<div><dt>Pedidos pelo QR</dt><dd>${esc(values.acesso)}</dd></div><div><dt>Atendimento diário</dt><dd>${esc(values.horarios)}</dd></div><div><dt>Confirmação da hospedagem</dt><dd>${esc(values.identificacao)}</dd></div>`;
  }
  function configRangeError() { return configForm.inicio.value >= configForm.fim.value ? 'O início do atendimento deve ser anterior ao término.' : null; }
  const configWizard = createWizard(configForm, {
    dialog: configDialog, errorElement: configError,
    validateStep(index) { if (index === 1) return configRangeError() || true; return true; },
    onReview() {
      const invalid = [...configFields.querySelectorAll('input,select')].find(field => field.willValidate && !field.checkValidity());
      if (invalid || configRangeError()) throw new Error(configRangeError() || 'Confira os valores informados antes de salvar.');
      const values = describeConfig(configBody());
      configDialog.querySelectorAll('[data-room-service-review]').forEach(row => { row.textContent = values[row.dataset.roomServiceReview]; });
    },
  });
  async function loadConfig() {
    if (configBusy || !configSessionVerified) return; configBusy = true; configControls(); byId('room-service-retry-settings').hidden = true; configStatus.textContent = 'Carregando configuração…'; configStatus.classList.remove('is-error');
    try { const config = await api.get('/servico-quarto/config'); savedConfig = config; configLoaded = true; fillConfig(config); renderConfigSummary(); configStatus.textContent = config.habilitado ? 'Pedidos pelo QR habilitados para esta propriedade.' : 'Pedidos pelo QR desabilitados para esta propriedade.'; }
    catch (error) { configLoaded = false; if (error.sessionCleared || [401, 403].includes(error.status)) configSessionVerified = false; configStatus.textContent = error.message; configStatus.classList.add('is-error'); byId('room-service-retry-settings').hidden = false; }
    finally { configBusy = false; configControls(); }
  }
  configTrigger.addEventListener('click', () => {
    if (configBusy || !configSessionVerified || !configLoaded || !savedConfig || configDialog.open) return;
    fillConfig(savedConfig); configWizard.reset(); configError.hidden = true; configControls(); configDialog.showModal(); configForm.habilitado.focus({ preventScroll: true });
  });
  byId('room-service-close-settings').addEventListener('click', () => { if (!configBusy) configDialog.close(); });
  configDialog.addEventListener('cancel', event => { if (configBusy) event.preventDefault(); });
  configDialog.addEventListener('close', () => { if (configTrigger.isConnected && !configTrigger.disabled) configTrigger.focus({ preventScroll: true }); });
  window.addEventListener('zanotto:suspend', () => { configSessionVerified = false; configControls(); });
  window.addEventListener('zanotto:resume', () => { configSessionVerified = true; configControls(); });
  byId('room-service-retry-settings').addEventListener('click', () => void loadConfig());
  configForm.addEventListener('submit', async event => {
    event.preventDefault(); if (configBusy || !configSessionVerified || !configLoaded || !configDialog.open || !configWizard.isLast() || !configForm.checkValidity() || configRangeError()) return;
    const body = configBody();
    configBusy = true; configControls(); configError.textContent = ''; configError.hidden = true; configStatus.textContent = 'Salvando configuração…'; configStatus.classList.remove('is-error');
    try { const config = await api.put('/servico-quarto/config', body); savedConfig = config; fillConfig(config); renderConfigSummary(); configStatus.textContent = 'Configuração salva para esta propriedade.'; configDialog.close(); toast('Serviço de quarto atualizado'); }
    catch (error) { if (error.sessionCleared || [401, 403].includes(error.status)) configSessionVerified = false; configStatus.textContent = error.message; configStatus.classList.add('is-error'); configError.textContent = error.message; configError.hidden = false; }
    finally { configBusy = false; configControls(); if (!configDialog.open && configTrigger.isConnected && !configTrigger.disabled) configTrigger.focus({ preventScroll: true }); }
  });
  function renderRooms() {
    const term = search.value.trim().toLocaleLowerCase('pt-BR'), filtered = rooms.filter(room => `${room.numero || ''} ${room.tipo || ''}`.toLocaleLowerCase('pt-BR').includes(term));
    byId('room-service-qrs-caption').textContent = `${filtered.length} de ${rooms.length} quartos. Cada QR mantém seu endereço original.`;
    byId('room-service-qrs').innerHTML = filtered.length ? filtered.map(room => `<article class="room-service-qr-card"><span class="room-service-room-caption">QUARTO</span><h3>${esc(room.numero || 'Não informado')}</h3><p class="muted">${esc(room.tipo || '')}</p><button type="button" class="btn btn-secundario" data-room-service-qr="${esc(room.id)}">Ver e imprimir QR</button></article>`).join('') : '<div class="empty-state"><strong>Nenhum quarto encontrado</strong><p>Os quartos importados da propriedade aparecerão nesta seção.</p></div>';
  }
  async function loadRooms() {
    if (roomsLoaded || roomsBusy) return; roomsBusy = true; byId('room-service-qrs-caption').textContent = 'Carregando quartos…';
    try { rooms = await api.get('/quartos'); roomsLoaded = true; renderRooms(); const target = rooms.find(room => room.id === query.get('quartoId')); if (target) await openQr(target.id); }
    catch (error) { byId('room-service-qrs-caption').textContent = error.message; }
    finally { roomsBusy = false; }
  }
  search.addEventListener('input', renderRooms);
  async function openQr(id, origin = null) {
    const room = rooms.find(item => item.id === id); if (!room) return;
    const version = ++qrVersion; qrOrigin = origin; byId('room-service-qr-room').textContent = room.numero; const image = byId('room-service-qr-image'), status = byId('room-service-qr-status');
    image.hidden = true; image.removeAttribute('src'); status.textContent = 'Carregando QR Code…'; status.hidden = false; byId('room-service-qr-url').textContent = ''; byId('room-service-print-qr').disabled = true; if (!qrDialog.open) qrDialog.showModal();
    try {
      if (!qrCache.has(id) && !qrPending.has(id)) qrPending.set(id, api.get(`/quartos/${encodeURIComponent(id)}/qr`).then(qr => { qrCache.set(id, qr); return qr; }).finally(() => qrPending.delete(id)));
      const qr = qrCache.get(id) || await qrPending.get(id); if (version !== qrVersion || !qrDialog.open) return;
      if (!/^data:image\/png;base64,/i.test(qr.dataUrl || '')) throw new Error('Não foi possível preparar a imagem do QR Code.');
      image.src = qr.dataUrl; image.hidden = false; status.hidden = true; byId('room-service-qr-url').textContent = qr.url; byId('room-service-print-qr').disabled = false;
    } catch (error) { if (version === qrVersion && qrDialog.open) status.textContent = error.message; }
  }
  byId('room-service-qrs').addEventListener('click', event => { const button = event.target.closest('[data-room-service-qr]'); if (button) void openQr(button.dataset.roomServiceQr, button); });
  byId('room-service-close-qr').addEventListener('click', () => qrDialog.close()); qrDialog.addEventListener('close', () => { qrVersion++; document.body.classList.remove('is-printing-room-service-qr'); if (qrOrigin?.isConnected) qrOrigin.focus(); });
  byId('room-service-print-qr').addEventListener('click', () => { if (!qrDialog.open || byId('room-service-print-qr').disabled) return; document.body.classList.add('is-printing-room-service-qr'); window.print(); }); window.addEventListener('afterprint', () => document.body.classList.remove('is-printing-room-service-qr'));
  function activateTab(name, focus = false) {
    tabs.forEach(tab => { const active = tab.dataset.roomServiceTab === name; tab.setAttribute('aria-selected', String(active)); tab.tabIndex = active ? 0 : -1; byId(tab.getAttribute('aria-controls')).hidden = !active; if (active && focus) tab.focus(); });
    refresh.hidden = name !== 'requests'; if (name === 'qrs') void loadRooms();
  }
  tabs.forEach((tab, index) => { tab.addEventListener('click', () => activateTab(tab.dataset.roomServiceTab)); tab.addEventListener('keydown', event => { let next; if (event.key === 'ArrowRight') next = (index + 1) % tabs.length; else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length; else if (event.key === 'Home') next = 0; else if (event.key === 'End') next = tabs.length - 1; else return; event.preventDefault(); activateTab(tabs[next].dataset.roomServiceTab, true); }); });
  void loadRequests(); void loadConfig(); activateTab(['qrs', 'settings'].includes(query.get('aba')) ? query.get('aba') : 'requests');
}
