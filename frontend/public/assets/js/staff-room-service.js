const { ROOM_REQUEST_STATUS } = await import(window.APP_CONFIG.roomServiceModuleUrl);
const { createManualRefresh } = await import(window.APP_CONFIG.refreshCooldownModuleUrl);
const time = value => { const date = new Date(value); return value && Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(date) : 'Horário não informado'; };
export function createStaffRoomService({ root, usuarioId, api, toast, esc, compact = false, onStarted }) {
  if (!root) return { refresh: async () => {} };
  root.innerHTML = `<div class="staff-room-service-heading"><div><p class="muted">Os pedidos aparecem para aceite perto do horário. A primeira camareira que aceitar fica responsável pelo atendimento.</p></div><button type="button" class="btn btn-secundario" data-staff-refresh>Atualizar pedidos</button></div><p class="staff-room-service-status" data-staff-status role="status">Carregando pedidos…</p><section class="staff-room-service-group"><h3>Disponíveis para aceite <span data-staff-available-count>—</span></h3><div class="staff-room-service-list" data-staff-available></div></section><section class="staff-room-service-group"><h3>Meus atendimentos <span data-staff-mine-count>—</span></h3><div class="staff-room-service-list" data-staff-mine></div></section>${compact ? '<a class="btn btn-secundario" href="/servico-de-quarto">Ver todos os pedidos de quarto</a>' : '<p class="muted">O serviço só pode ser iniciado no horário agendado. Após iniciar, conclua o atendimento em Meus serviços, no Início.</p>'}`;
  const status = root.querySelector('[data-staff-status]'), refreshButton = root.querySelector('[data-staff-refresh]');
  let items = [], loaded = false, busy = false, loading = false, pending = null, timer = 0;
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
      button.disabled = busy || loading || !loaded || !item || (button.hasAttribute('data-staff-accept') ? item.podeAceitar !== true : item.podeIniciar !== true);
    });
  }
  function card(item, owned) {
    const entry = ROOM_REQUEST_STATUS[item.status] || ROOM_REQUEST_STATUS.aguardando_aceite;
    const reminder = owned && item.lembreteAppEm ? `<div class="room-service-observation staff-room-service-reminder"><strong>Lembrete disponível</strong><p>Quarto ${esc(item.quartoNumero)} · ${esc(item.servicoNome || 'Serviço')} · ${esc(time(item.agendadoParaISO))}</p>${item.lembreteStatus === 'falha' ? '<small>Não houve confirmação do envio pelo WhatsApp. O resumo permanece aqui.</small>' : item.lembreteStatus === 'enviado' ? '<small>Aviso também enviado pelo WhatsApp.</small>' : ''}</div>` : '';
    const action = !owned ? `<button type="button" class="btn btn-primary" data-staff-accept="${esc(item.id)}" ${item.podeAceitar === true ? '' : 'disabled'}>Aceitar pedido</button>${item.podeAceitar === true ? '' : `<small class="muted">O aceite exige turno ativo e liberação perto do horário${item.aceiteLiberadoEmISO ? `, a partir de ${esc(time(item.aceiteLiberadoEmISO))}` : ''}.</small>`}` : item.status === 'aceito' ? `<button type="button" class="btn btn-primary" data-staff-start="${esc(item.id)}" ${item.podeIniciar === true ? '' : 'disabled'}>Iniciar atendimento</button><small class="muted">Disponível no horário agendado, com o turno ativo.</small>` : '<a class="btn btn-secundario" href="/">Continuar em Meus serviços</a>';
    return `<article class="room-service-request-card"><div class="room-service-request-heading"><div><small>QUARTO</small><h3>${esc(item.quartoNumero || 'Não informado')}</h3><strong>${esc(item.servicoNome || 'Serviço')}</strong></div><span class="room-service-badge ${entry.className}">${entry.label}</span></div><p class="staff-room-service-time">${esc(time(item.agendadoParaISO))}<small data-staff-countdown="${esc(item.id)}">${esc(remaining(item))}</small></p>${item.observacao ? `<p class="room-service-observation">${esc(item.observacao)}</p>` : ''}${reminder}<div class="form-actions">${action}</div></article>`;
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
    controls(); tick();
  }
  function refresh() {
    if (pending) return pending; if (busy) return Promise.resolve();
    loading = true; controls(); status.textContent = 'Atualizando pedidos…'; status.classList.remove('is-error');
    pending = (async () => {
      try {
        const response = await api.get('/servico-quarto/fila');
        if (!Array.isArray(response.itens)) throw new Error('Não foi possível interpretar a fila recebida.');
        items = response.itens; loaded = true; render(); status.textContent = response.parcial ? `Exibindo uma parte da fila: até ${response.limite || 200} pedidos. A gestão pode consultar outros períodos.` : 'Pedidos e horários de Brasília. A lista é atualizada enquanto esta página está visível.';
      } catch (error) { loaded = false; status.textContent = `Não foi possível atualizar a fila. ${error.message}`; status.classList.add('is-error'); }
      finally { loading = false; pending = null; controls(); }
    })(); return pending;
  }
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-staff-accept],[data-staff-start]'); if (!button || busy || loading || !loaded) return;
    const accepting = button.hasAttribute('data-staff-accept'), id = button.dataset.staffAccept || button.dataset.staffStart, item = items.find(item => item.id === id);
    if (!item || (accepting ? item.podeAceitar !== true : item.camareiraId !== usuarioId || item.podeIniciar !== true)) return;
    busy = true; controls(); status.classList.remove('is-error');
    try {
      const response = await api.post(`/servico-quarto/pedidos/${encodeURIComponent(id)}/${accepting ? 'aceitar' : 'iniciar'}`, {}), updated = accepting ? response : response.pedido;
      if (updated?.id) items = items.map(record => record.id === updated.id ? updated : record); render();
      toast(accepting ? 'Pedido aceito. Você é responsável por este atendimento.' : 'Atendimento iniciado. Continue em Meus serviços.');
      if (!accepting) await Promise.resolve(onStarted?.(response)).catch(() => toast('Atendimento iniciado. Abra o Início para acompanhar.'));
    } catch (error) { status.textContent = error.message; status.classList.add('is-error'); toast(error.message, true); }
    finally { busy = false; controls(); await refresh(); }
  });
  document.addEventListener('visibilitychange', tick); window.addEventListener('pagehide', () => { clearInterval(timer); timer = 0; });
  return { refresh };
}
