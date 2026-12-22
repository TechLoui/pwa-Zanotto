const { ROOM_REQUEST_STATUS } = await import(window.APP_CONFIG.roomServiceModuleUrl);
const { createManualRefresh } = await import(window.APP_CONFIG.refreshCooldownModuleUrl);
const { createServicePicker } = await import(window.APP_CONFIG.servicePickerModuleUrl);
const zone = 'America/Sao_Paulo';
const minibarServiceId = 'reposicao-frigobar';
const escaped = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const stamp = value => { const date = new Date(value); return value && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' }).format(date) : 'Não informado'; };
function partsAt(value) { return Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(value)).map(part => [part.type, part.value])); }
function dayAt(value = Date.now()) { const p = partsAt(value); return `${p.year}-${p.month}-${p.day}`; }
function plusDays(day, offset) { const [year, month, date] = day.split('-').map(Number); return new Date(Date.UTC(year, month - 1, date + offset)).toISOString().slice(0, 10); }
export function createGuestRoomService({ apiUrl, qrToken, applyBrand, createWizard }) {
  const byId = id => document.getElementById(id), verification = byId('guest-verification'), form = byId('guest-service-form');
  const servicePicker = createServicePicker(byId('guest-service-picker'));
  const base = `/publico/quarto/${encodeURIComponent(qrToken)}`, requests = byId('guest-requests'), feedback = byId('guest-message');
  let info = null, session = null, expiresAt = 0, schedulingEnd = 0, expiryTimer = 0, services = [], agenda = null, items = [], partial = false;
  let busy = false, loading = false, refreshing = false, version = 0, draftKey = null;
  let minibarAvailable = false, minibarKey = null;
  const minibarCard = byId('guest-minibar'), minibarButton = byId('guest-request-minibar');
  const controllers = new Set();
  const manualRefresh = createManualRefresh(byId('guest-refresh-requests'), () => refreshRequests());
  const wizard = createWizard(form, {
    errorElement: byId('guest-wizard-error'),
    validateStep(index) {
      if (!session || Date.now() >= expiresAt) {
        if (session) endSession('Sua confirmação expirou. Confirme novamente a hospedagem para continuar.');
        return false;
      }
      if (index === 0 && !services.some(service => service.id === servicePicker.value)) return 'Escolha um serviço disponível para continuar.';
      if (index === 1) {
        form.dia.min = dayAt(); form.dia.max = maximumDay();
        if (!slots(form.dia.value).includes(form.horario.value)) { updateSlots(); return 'Escolha um horário disponível para continuar.'; }
      }
      return true;
    },
    onReview() {
      byId('guest-review-service').textContent = services.find(service => service.id === servicePicker.value)?.nome || 'Serviço';
      byId('guest-review-time').textContent = `${stamp(`${form.dia.value}T${form.horario.value}:00-03:00`)} (Brasília)`;
      byId('guest-review-note').textContent = form.observacao.value.trim() || 'Sem observação.';
    },
  });
  const message = value => { feedback.textContent = value; feedback.hidden = !value; };
  function progress(step) { document.querySelectorAll('[data-guest-step]').forEach(el => { if (Number(el.dataset.guestStep) === step) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); }); }
  function controls() {
    verification.querySelectorAll('input,button').forEach(el => el.disabled = busy || loading);
    form.querySelectorAll('input,select,textarea,button').forEach(el => el.disabled = busy || !session);
    servicePicker.disabled = busy || !session;
    verification.setAttribute('aria-busy', String(busy)); form.setAttribute('aria-busy', String(busy));
    manualRefresh.setBusy(busy || refreshing || !session); byId('guest-new-request').disabled = busy || !session;
    const minibarPending = items.some(item => item.servicoId === minibarServiceId
      && ['aguardando_aceite', 'aceito', 'em_atendimento'].includes(item.status));
    minibarCard.hidden = !session || !minibarAvailable;
    minibarButton.disabled = busy || !session || minibarPending;
    minibarButton.textContent = minibarPending ? 'Reposição já solicitada' : 'Solicitar reposição';
    wizard.setBusy(busy || !session);
  }
  function resetWizard(focus = false) {
    byId('guest-observation-details').open = false;
    ['guest-review-service', 'guest-review-time', 'guest-review-note'].forEach(id => byId(id).textContent = '');
    wizard.reset({ focus });
  }
  function endSession(reason = '') {
    minibarAvailable = false; minibarKey = null;
    version++; session = null; services = []; items = []; agenda = null; draftKey = null; expiresAt = 0; schedulingEnd = 0; clearTimeout(expiryTimer); expiryTimer = 0;
    verification.reset(); form.reset(); servicePicker.setServices([]); byId('guest-service-description').textContent = ''; form.horario.replaceChildren(new Option('Escolha um horário', '')); requests.replaceChildren(); resetWizard();
    form.hidden = byId('guest-request-result').hidden = byId('guest-requests-section').hidden = byId('guest-no-services').hidden = true;
    verification.hidden = info?.servicoQuarto?.habilitado !== true; progress(1); message(reason); controls();
  }
  async function call(path, { method = 'GET', body, authorized = false } = {}) {
    const controller = new AbortController(); controllers.add(controller); const timeout = setTimeout(() => controller.abort(), 20000);
    const headers = { Accept: 'application/json' }; if (body !== undefined) headers['Content-Type'] = 'application/json'; if (authorized && session) headers.Authorization = `Bearer ${session}`;
    try {
      const response = await fetch(apiUrl + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }), signal: controller.signal });
      const data = await response.json().catch(() => ({})); if (!response.ok) { const error = new Error(data.error || 'Não foi possível concluir. Tente novamente.'); error.status = response.status; throw error; } return data;
    } catch (error) { if (error.name === 'AbortError') throw new Error('A resposta demorou mais que o esperado. Tente novamente.'); throw error; }
    finally { clearTimeout(timeout); controllers.delete(controller); }
  }
  function checkSession(error) { if (error.status === 401) { endSession('Sua confirmação expirou. Confirme novamente a hospedagem para continuar.'); return true; } return false; }
  function renderRequests() {
    byId('guest-requests-caption').textContent = partial ? 'Exibindo os pedidos mais recentes desta hospedagem.' : `${items.length} pedido(s) nesta hospedagem.`;
    requests.innerHTML = items.length ? items.map(item => { const state = ROOM_REQUEST_STATUS[item.status] || { label: 'Em acompanhamento', className: 'rs-neutral' }; return `<article class="room-service-request-card"><div class="room-service-request-heading"><h3>${escaped(item.servicoNome || 'Serviço')}</h3><span class="room-service-badge ${state.className}">${escaped(state.label)}</span></div><p class="staff-room-service-time">${escaped(stamp(item.agendadoParaISO))}</p>${item.observacao ? `<p class="room-service-observation">${escaped(item.observacao)}</p>` : ''}</article>`; }).join('') : '<p class="staff-room-service-empty">Você ainda não tem pedidos registrados nesta hospedagem.</p>';
    byId('guest-requests-section').hidden = false;
  }
  function slots(day) {
    if (!agenda || !/^\d{4}-\d{2}-\d{2}$/.test(day || '')) return [];
    const today = dayAt(), maximum = maximumDay(); if (!schedulingEnd || day < today || day > maximum) return [];
    const parse = value => { const [h, m] = String(value).split(':').map(Number); return h * 60 + m; }, start = parse(agenda.inicio), end = parse(agenda.fim), interval = Number(agenda.intervaloMin);
    if (!Number.isFinite(start) || !Number.isFinite(end) || !Number.isInteger(interval) || interval < 1 || end <= start) return [];
    const earliest = partsAt(Date.now() + Number(agenda.antecedenciaMin) * 60000), earliestKey = `${earliest.year}-${earliest.month}-${earliest.day}T${earliest.hour}:${earliest.minute}:${earliest.second}`;
    const last = partsAt(schedulingEnd), limitKey = `${last.year}-${last.month}-${last.day}T${last.hour}:${last.minute}:${last.second}.${String(new Date(schedulingEnd).getUTCMilliseconds()).padStart(3, '0')}`;
    const result = []; for (let minute = start; minute < end; minute += interval) { const value = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`; if (`${day}T${value}:00` >= earliestKey && `${day}T${value}:00.000` < limitKey) result.push(value); } return result;
  }
  function maximumDay() { const configured = plusDays(dayAt(), Number(agenda.diasAntecedenciaMax)), checkoutDay = dayAt(schedulingEnd - 1); return configured < checkoutDay ? configured : checkoutDay; }
  function updateSlots() { const previous = form.horario.value, available = slots(form.dia.value); form.horario.replaceChildren(new Option(available.length ? 'Escolha um horário' : 'Sem horários nesta data', '')); available.forEach(slot => form.horario.add(new Option(slot, slot))); if (available.includes(previous)) form.horario.value = previous; }
  function startDraft() {
    form.reset(); draftKey = crypto.randomUUID(); servicePicker.setServices(services, { selectedId: services.some(service => service.id === 'limpeza') ? 'limpeza' : '' });
    form.dia.min = dayAt(); form.dia.max = maximumDay(); form.dia.value = dayAt(); let availableDay = false;
    for (let offset = 0; offset <= Number(agenda.diasAntecedenciaMax); offset++) { const day = plusDays(dayAt(), offset); if (slots(day).length) { form.dia.value = day; availableDay = true; break; } }
    updateSlots(); byId('guest-service-description').textContent = services.find(service => service.id === servicePicker.value)?.descricao || '';
    byId('guest-session-note').textContent = `Seu acesso está confirmado até ${stamp(new Date(expiresAt).toISOString())}.`;
    byId('guest-schedule-note').textContent = `Atendimento das ${agenda.inicio} às ${agenda.fim}, com antecedência mínima de ${agenda.antecedenciaMin} minuto(s). Horários de Brasília.`;
    form.hidden = services.length === 0 || !availableDay; byId('guest-no-services').hidden = !form.hidden || minibarAvailable;
    byId('guest-no-services').querySelector('p').textContent = !services.length ? 'Não há serviços liberados para solicitação neste momento. Entre em contato com a recepção.' : 'Não há horários disponíveis dentro da sua hospedagem. Entre em contato com a recepção.';
    byId('guest-request-result').hidden = true; progress(2); resetWizard(!form.hidden); controls();
  }
  async function loadInfo() {
    if (loading) return; loading = true; controls(); message(''); byId('guest-loading').hidden = false; byId('guest-unavailable').hidden = true; verification.hidden = true;
    try {
      info = await call(base); applyBrand({ nome: info.empresa, branding: info.branding }); byId('guest-property').textContent = info.empresa || ''; byId('guest-room-name').textContent = `Quarto ${info.quarto?.numero || ''}`;
      if (info.servicoQuarto?.habilitado !== true) { byId('guest-unavailable-message').textContent = 'Os pedidos pelo QR estão indisponíveis neste momento. Entre em contato com a recepção.'; byId('guest-unavailable').hidden = false; byId('guest-retry-info').hidden = true; return; }
      const email = info.servicoQuarto.identificacaoModo === 'email'; byId('guest-identity-label').textContent = email ? 'E-mail da reserva' : 'Telefone da reserva'; verification.identificador.type = email ? 'email' : 'tel'; verification.identificador.inputMode = email ? 'email' : 'tel'; verification.identificador.placeholder = email ? 'E-mail do responsável pela reserva' : 'DDD e telefone do responsável'; verification.hidden = false;
    } catch (error) { byId('guest-room-name').textContent = ''; byId('guest-unavailable-message').textContent = error.message; byId('guest-unavailable').hidden = false; byId('guest-retry-info').hidden = false; }
    finally { loading = false; byId('guest-loading').hidden = true; controls(); }
  }
  verification.addEventListener('submit', async event => {
    event.preventDefault(); if (busy || loading || !verification.reportValidity()) return; const current = ++version; busy = true; controls(); message('');
    try {
      const response = await call(base + '/validar-hospedagem', { method: 'POST', body: { identificador: verification.identificador.value.trim() } }); if (current !== version) return;
      const expiry = new Date(response.expiraEm).getTime(), schedulingLimit = new Date(response.limiteAgendamentoEm).getTime(); if (!response.sessao || !Number.isFinite(expiry) || expiry <= Date.now() || !Number.isFinite(schedulingLimit) || schedulingLimit <= Date.now() || !Array.isArray(response.servicos) || !response.agenda) throw new Error('Não foi possível disponibilizar os horários desta hospedagem. Tente novamente.');
      session = response.sessao; expiresAt = expiry; schedulingEnd = schedulingLimit; services = response.servicos; agenda = response.agenda; items = response.pedidos?.itens || []; partial = response.pedidos?.parcial === true; verification.identificador.value = ''; verification.hidden = true;
      minibarAvailable = response.reposicaoFrigobarDisponivel === true;
      clearTimeout(expiryTimer); expiryTimer = setTimeout(() => endSession('Sua confirmação expirou. Confirme novamente a hospedagem para continuar.'), Math.min(15 * 60000, Math.max(0, expiresAt - Date.now()))); renderRequests(); startDraft();
    } catch (error) { if (current === version) message(error.message); }
    finally { busy = false; controls(); }
  });
  byId('guest-service-picker').addEventListener('change', () => { byId('guest-service-description').textContent = services.find(service => service.id === servicePicker.value)?.descricao || ''; }); form.dia.addEventListener('change', updateSlots);
  form.addEventListener('submit', event => {
    event.preventDefault(); if (busy || !session || !form.reportValidity()) return;
    if (!services.some(service => service.id === servicePicker.value) || !slots(form.dia.value).includes(form.horario.value)) { message('Escolha um serviço e um horário disponível para continuar.'); updateSlots(); return; }
    void sendRequest({ servicoId: servicePicker.value, agendadoPara: `${form.dia.value}T${form.horario.value}`, observacao: form.observacao.value.trim(), idempotencyKey: draftKey });
  });
  minibarButton.addEventListener('click', () => {
    if (!session || !minibarAvailable || minibarButton.disabled) return;
    minibarKey ||= crypto.randomUUID();
    void sendRequest({ servicoId: minibarServiceId, idempotencyKey: minibarKey });
  });
  async function sendRequest(body) {
    const current = version, minibar = body.servicoId === minibarServiceId;
    busy = true; controls(); message('');
    try {
      const response = await call(base + '/pedidos', { method: 'POST', body, authorized: true }); if (current !== version || !session) return;
      const item = response.pedido; if (!item?.id) throw new Error('Não foi possível confirmar o registro. Tente novamente.');
      if (minibar) minibarKey = null;
      items = [item, ...items.filter(previous => previous.id !== item.id)];
      renderRequests();
      form.hidden = true;
      byId('guest-request-result').hidden = false;
      byId('guest-result-title').textContent = response.criado === false ? 'Pedido já registrado' : 'Pedido registrado';
      byId('guest-result-message').textContent = minibar ? 'A equipe recebeu seu pedido de reposição.' : 'A equipe acompanhará sua solicitação para o horário escolhido.';
      byId('guest-confirmed-service').textContent = item.servicoNome || 'Serviço';
      byId('guest-confirmed-time-label').textContent = minibar ? 'Solicitado em' : 'Horário solicitado';
      byId('guest-confirmed-time').textContent = stamp(minibar ? item.solicitadoEm : item.agendadoParaISO);
      byId('guest-confirmed-status').textContent = ROOM_REQUEST_STATUS[item.status]?.label || 'Em acompanhamento';
      progress(3);
      byId('guest-request-result').scrollIntoView({ block: 'start', behavior: 'auto' });
    } catch (error) {
      if (current === version && !checkSession(error)) message(error.message);
    }
    finally { busy = false; controls(); }
  }
  async function refreshRequests() {
    if (!session || busy || refreshing) return; const current = version; refreshing = true; controls(); message('');
    try { const response = await call(base + '/pedidos', { authorized: true }); if (current === version && session) { items = response.itens || []; partial = response.parcial === true; renderRequests(); } }
    catch (error) { if (current === version && !checkSession(error)) message(error.message); }
    finally { refreshing = false; controls(); }
  }
  byId('guest-new-request').addEventListener('click', () => { if (session && !busy) { message(''); startDraft(); } }); byId('guest-retry-info').addEventListener('click', () => void loadInfo());
  document.addEventListener('visibilitychange', () => { if (!document.hidden && session && Date.now() >= expiresAt) endSession('Sua confirmação expirou. Confirme novamente a hospedagem para continuar.'); });
  window.addEventListener('pagehide', () => { endSession(); controllers.forEach(controller => controller.abort()); }); void loadInfo();
}
