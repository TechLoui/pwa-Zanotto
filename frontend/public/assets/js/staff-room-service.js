const { ROOM_REQUEST_STATUS } = await import(window.APP_CONFIG.roomServiceModuleUrl);
const { createManualRefresh } = await import(window.APP_CONFIG.refreshCooldownModuleUrl);
const time = value => { const date = new Date(value); return value && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(date) : 'Horário não informado'; };
export function createStaffRoomService({ root, usuarioId, api, toast, esc, compact = false, onStarted, feed = null }) {
  if (!root) return { refresh: async () => {} };
  root.innerHTML = `<div class="staff-room-service-heading"><div><p class="muted">A primeira que aceitar atende no horário agendado.</p></div><button type="button" class="btn btn-secundario" data-staff-refresh>Atualizar pedidos</button></div><div class="staff-queue-filters" role="group" aria-label="Filtrar pedidos dos hóspedes"><button type="button" data-staff-filter="available" aria-pressed="true"><img class="context-filter-art" src="/assets/img/icons-modern/room-service.webp" width="40" height="40" alt="" aria-hidden="true"><span>Para assumir</span><strong data-staff-available-count>—</strong></button><button type="button" data-staff-filter="mine" aria-pressed="false"><img class="context-filter-art" src="/assets/img/icons-modern/schedule.webp" width="40" height="40" alt="" aria-hidden="true"><span>Meus pedidos</span><strong data-staff-mine-count>—</strong></button></div><p class="staff-room-service-status" data-staff-status role="status">Carregando pedidos…</p><section class="staff-room-service-group" data-staff-group="available"><h3>Disponíveis perto do horário</h3><div class="staff-room-service-list" data-staff-available></div></section><section class="staff-room-service-group" data-staff-group="mine" hidden><h3>Seus próximos atendimentos</h3><div class="staff-room-service-list" data-staff-mine></div></section>${compact ? '<a class="btn btn-secundario maid-all-rooms" href="/servico-de-quarto">Ver todos os pedidos dos hóspedes</a>' : '<p class="muted">Depois de iniciar, acompanhe o contador e envie as fotos em Meus serviços, no Início.</p>'}`;
  const status = root.querySelector('[data-staff-status]'), refreshButton = root.querySelector('[data-staff-refresh]');
  let items = [], loaded = false, busy = false, loading = false, pending = null, timer = 0, filter = 'available', verified = !document.hidden, generation = 0;
  const manualRefresh = createManualRefresh(refreshButton, () => refresh());
  const mine = () => items.filter(item => item.camareiraId === usuarioId && ['aceito', 'em_atendimento'].includes(item.status));
  const available = () => items.filter(item => item.status === 'aguardando_aceite');
  const remaining = item => {
    const delta = new Date(item.agendadoParaISO).getTime() - Date.now();
    if (!Number.isFinite(delta)) return '';
    if (item.status === 'em_atendimento') return 'Atendimento em andamento';
    if (delta <= 0) return 'Horário solicitado já chegou';
    const minutes = Math.ceil(delta / 60000); return minutes >= 60 ? `Em ${Math.floor(minutes / 60)}h${minutes % 60 ? ` e ${minutes % 60}min` : ''}` : `Em ${minutes} minuto(s)`;
  };
  function controls() {
    manualRefresh.setBusy(busy || loading);
    root.querySelectorAll('[data-staff-accept],[data-staff-start]').forEach(button => {
      const item = items.find(item => item.id === (button.dataset.staffAccept || button.dataset.staffStart));
      button.disabled = !verified || busy || loading || !loaded || !item || (button.hasAttribute('data-staff-accept') ? item.podeAceitar !== true : item.podeIniciar !== true);
    });
  }
  function card(item, owned) {
    const entry = ROOM_REQUEST_STATUS[item.status] || ROOM_REQUEST_STATUS.aguardando_aceite;
    const frigobar = item.servicoId === 'reposicao-frigobar';
    const reminder = owned && item.lembreteAppEm ? `<div class="room-service-observation staff-room-service-reminder"><strong>Lembrete disponível</strong><p>Quarto ${esc(item.quartoNumero)} · ${esc(item.servicoNome || 'Serviço')} · ${esc(time(item.agendadoParaISO))}</p>${item.lembreteStatus === 'falha' ? '<small>Não houve confirmação do envio pelo WhatsApp. O resumo permanece aqui.</small>' : item.lembreteStatus === 'enviado' ? '<small>Aviso também enviado pelo WhatsApp.</small>' : ''}</div>` : '';
    const action = !owned ? `<button type="button" class="btn btn-primary" data-staff-accept="${esc(item.id)}" ${item.podeAceitar === true ? '' : 'disabled'}>Aceitar pedido</button>${item.podeAceitar === true ? '' : `<small class="muted">O aceite é liberado perto do horário${item.aceiteLiberadoEmISO ? `, a partir de ${esc(time(item.aceiteLiberadoEmISO))}` : ''}.</small>`}` : item.status === 'aceito' ? `<button type="button" class="btn btn-primary" data-staff-start="${esc(item.id)}" ${item.podeIniciar === true ? '' : 'disabled'}>${frigobar ? 'Marcar produtos repostos' : 'Ver detalhes'}</button>${frigobar ? '' : '<small class="muted">Disponível a partir do horário agendado.</small>'}` : `<a class="btn btn-secundario" href="${frigobar ? '/demandas' : '/#meus-servicos'}">${frigobar ? 'Marcar produtos repostos' : 'Continuar em Meus serviços'}</a>`;
    return `<article class="room-service-request-card"><div class="room-service-request-heading"><img class="context-service-art" src="/assets/img/icons-modern/room-service.webp" width="46" height="46" alt="" aria-hidden="true"><div><small>QUARTO</small><h3>${esc(item.quartoNumero || 'Não informado')}</h3><strong>${esc(item.servicoNome || 'Serviço')}</strong></div><span class="room-service-badge ${entry.className}">${entry.label}</span></div><p class="staff-room-service-time"><span>HORÁRIO SOLICITADO</span>${esc(time(item.agendadoParaISO))}<small data-staff-countdown="${esc(item.id)}">${esc(remaining(item))}</small></p>${item.observacao ? `<p class="room-service-observation">${esc(item.observacao)}</p>` : ''}${reminder}<div class="form-actions">${action}</div></article>`;
  }
  function tick() {
    root.querySelectorAll('[data-staff-countdown]').forEach(el => { const item = items.find(item => item.id === el.dataset.staffCountdown); if (item) el.textContent = remaining(item); });
    const needed = !document.hidden && mine().some(item => item.status === 'aceito');
    if (needed && !timer) timer = setInterval(tick, 60000); else if (!needed && timer) { clearInterval(timer); timer = 0; }
  }
  function render() {
    const queued = available(), owned = mine();
    root.querySelector('[data-staff-available-count]').textContent = queued.length; root.querySelector('[data-staff-mine-count]').textContent = owned.length;
    root.querySelector('[data-staff-available]').innerHTML = queued.length ? queued.slice(0, compact ? 3 : queued.length).map(item => card(item, false)).join('') : '<p class="staff-room-service-empty">Nenhum pedido liberado para aceite neste momento.</p>';
    root.querySelector('[data-staff-mine]').innerHTML = owned.length ? owned.slice(0, compact ? 2 : owned.length).map(item => card(item, true)).join('') : '<p class="staff-room-service-empty">Seus pedidos aceitos aparecerão aqui, com horário e resumo do atendimento.</p>';
    root.querySelectorAll('[data-staff-group]').forEach(group => { group.hidden = group.dataset.staffGroup !== filter; });
    controls(); tick();
  }
  function applyResponse(response) {
    if (!Array.isArray(response?.itens)) throw new Error('Não foi possível interpretar a fila recebida.');
    items = response.itens; loaded = true; render(); status.classList.remove('is-error');
    status.textContent = response.parcial ? `Exibindo uma parte da fila: até ${response.limite || 200} pedidos. A gestão pode consultar outros períodos.` : 'Horários de Brasília · os pedidos são liberados perto da hora agendada.';
  }
  feed?.subscribe(response => { if (verified && !document.hidden && !busy && !loading) applyResponse(response); });
  function refresh(options = {}) {
    if (pending) return pending; if (busy || !verified || document.hidden) return Promise.resolve();
    const version = generation;
    loading = true; controls(); status.textContent = 'Atualizando pedidos…'; status.classList.remove('is-error');
    let request;
    request = (async () => {
      try {
        const response = feed ? await (options.afterMutation ? feed.refreshAfterMutation() : feed.refresh(options)) : await api.get('/servico-quarto/fila');
        if (version !== generation || !verified || document.hidden) return;
        applyResponse(response);
      } catch (error) { if (version === generation && verified) { loaded = false; status.textContent = `Não foi possível atualizar a fila. ${error.message}`; status.classList.add('is-error'); } }
      finally { if (version === generation) { loading = false; controls(); } if (pending === request) pending = null; }
    })(); pending = request; return request;
  }
  root.addEventListener('click', async event => {
    const selection = event.target.closest('[data-staff-filter]');
    if (selection) { filter = selection.dataset.staffFilter; root.querySelectorAll('[data-staff-filter]').forEach(button => button.setAttribute('aria-pressed', String(button === selection))); render(); return; }
    const button = event.target.closest('[data-staff-accept],[data-staff-start]'); if (!button || busy || loading || !loaded) return;
    const accepting = button.hasAttribute('data-staff-accept'), id = button.dataset.staffAccept || button.dataset.staffStart, item = items.find(item => item.id === id);
    if (!item || (accepting ? item.podeAceitar !== true : item.camareiraId !== usuarioId || item.podeIniciar !== true)) return;
    busy = true; controls(); status.classList.remove('is-error');
    try {
      const frigobar = item.servicoId === 'reposicao-frigobar';
      const route = accepting ? 'aceitar' : frigobar ? 'iniciar' : 'preparar';
      const response = await api.post(`/servico-quarto/pedidos/${encodeURIComponent(id)}/${route}`, {}), updated = accepting ? response : response.pedido;
      if (updated?.id) items = items.map(record => record.id === updated.id ? updated : record);
      if (accepting) { filter = 'mine'; root.querySelectorAll('[data-staff-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.staffFilter === filter))); }
      render();
      if (accepting) toast('Pedido aceito. Você é responsável por este atendimento.');
      else if (!frigobar) toast('Confira os detalhes e toque em Iniciar para começar.');
      if (!accepting) await Promise.resolve(onStarted?.(response)).catch(() => toast('Atendimento preparado. Abra o Início para continuar.'));
    } catch (error) { status.textContent = error.message; status.classList.add('is-error'); toast(error.message, true); }
    finally { busy = false; controls(); await refresh({ afterMutation: true, force: true }); }
  });
  document.addEventListener('visibilitychange', tick); window.addEventListener('pagehide', () => { clearInterval(timer); timer = 0; });
  window.addEventListener('zanotto:suspend', () => { verified = false; loaded = false; generation++; pending = null; loading = false; controls(); });
  window.addEventListener('zanotto:resume', event => { verified = true; if (!event.detail?.initial) void refresh(); });
  return { refresh };
}
