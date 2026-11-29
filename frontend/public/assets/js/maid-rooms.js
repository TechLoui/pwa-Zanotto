const { createManualRefresh } = await import(window.APP_CONFIG.refreshCooldownModuleUrl);

/** Shared room board. Reads compact room ownership only; photos stay in My services. */
export function createMaidRoomMap({ root, api, usuarioId, esc, toast, animateNumber, onChanged, onOpenOwn, onBusy, compact = false, refreshHost }) {
  if (!root) return { refresh: async () => {}, setRooms() {}, setBusy() {} };
  const filters = [['', 'Todos', 'rooms'], ['disponivel', 'Disponíveis', 'pending'], ['minhas', 'Meus quartos', 'housekeeping']];
  const statuses = [['sujo', 'Sujos'], ['assumido', 'Assumidos'], ['em_limpeza', 'Limpando'], ['limpo', 'Limpos']];
  root.classList.add('maid-room-board');
  root.classList.toggle('maid-room-board-compact', compact);
  root.innerHTML = `<div class="section-heading maid-room-heading">${compact ? '' : '<p class="muted">Toque em Assumir no quarto disponível. Quem assumir primeiro fica responsável.</p>'}<button type="button" class="btn btn-secundario" data-maid-refresh>Atualizar quartos</button></div><div class="maid-room-filters" role="group" aria-label="Filtrar quartos">${filters.map(([id,label,icon]) => `<button type="button" data-maid-room-filter="${id}" aria-pressed="${id === ''}"><img src="/assets/img/icons-modern/${icon}.webp" width="28" height="28" alt="" aria-hidden="true"><span>${label}<strong data-maid-count="${id}">—</strong></span></button>`).join('')}</div><label class="maid-room-search"><span class="sr-only">Buscar quarto, categoria ou responsável</span><input type="search" data-maid-room-search placeholder="Buscar quarto ou responsável" autocomplete="off"></label><div class="maid-room-status-filters" role="group" aria-label="Filtrar por situação do quarto">${statuses.map(([id,label]) => `<button type="button" data-maid-room-filter="${id}" aria-pressed="false"><span>${label}</span><strong data-maid-count="${id}">—</strong></button>`).join('')}</div><p class="maid-room-feedback" data-maid-feedback role="status">Carregando quartos…</p><div class="maid-room-grid" data-maid-room-grid></div>${compact ? '<a class="maid-all-rooms" href="/quartos">Ver todos os quartos <span class="maid-link-arrow" aria-hidden="true"></span></a>' : ''}`;
  const grid = root.querySelector('[data-maid-room-grid]'), feedback = root.querySelector('[data-maid-feedback]');
  let rooms = [], filter = '', loaded = false, busy = false, externalBusy = false, loading = false, pending = null, message = '';
  const refreshButton = root.querySelector('[data-maid-refresh]');
  const manual = createManualRefresh(refreshButton, () => refresh(), { label: 'Atualizar quartos' });
  if (refreshHost instanceof Element) { refreshHost.appendChild(refreshButton); if (compact) root.querySelector('.maid-room-heading').remove(); }
  const active = room => room.limpezaAtiva || null;
  const own = room => Boolean(active(room)?.camareiraId && active(room).camareiraId === usuarioId);
  const available = room => room.ativo !== false && ((active(room)?.status === 'pendente' && !active(room).camareiraId) || (!active(room) && !room.limpezaAtivaId && room.statusLimpeza === 'sujo'));
  const matches = (room, kind) => !kind || kind === 'disponivel' && available(room) || kind === 'sujo' && room.statusLimpeza === 'sujo' || kind === 'assumido' && active(room)?.status === 'pendente' && Boolean(active(room).camareiraId) || kind === 'em_limpeza' && (room.statusLimpeza === 'em_limpeza' || active(room)?.status === 'em_andamento') || kind === 'limpo' && room.statusLimpeza === 'limpo' || kind === 'minhas' && own(room);
  const identity = room => {
    const full = String(room.numero || room.nome || 'Quarto'), final = full.match(/\(\s*(\d+)\s*\)\s*$/);
    return { full, title: final ? final[1] : full, category: String(room.tipo || '').replace(/\s*\|\s*Pousada Casa Zanotto\s*$/i, '').replace(/\s*\|\s*/g, ' · ') };
  };
  function controls() {
    const locked = busy || loading || externalBusy || !loaded;
    root.querySelectorAll('[data-maid-claim],[data-maid-start],[data-maid-open]').forEach(button => { button.disabled = locked; });
    manual.setBusy(locked); root.setAttribute('aria-busy', String(busy || loading));
  }
  function render() {
    const term = root.querySelector('[data-maid-room-search]').value.trim().toLocaleLowerCase('pt-BR');
    const filtered = rooms.filter(room => matches(room, filter) && `${room.numero || ''} ${room.nome || ''} ${room.tipo || ''} ${active(room)?.camareiraNome || ''}`.toLocaleLowerCase('pt-BR').includes(term));
    root.querySelectorAll('[data-maid-count]').forEach(el => { const value = rooms.filter(room => matches(room, el.dataset.maidCount)).length; if (animateNumber) animateNumber(el, value, { format: 'integer' }); else el.textContent = value; });
    const shown = compact ? filtered.slice(0, 6) : filtered;
    grid.innerHTML = filtered.length ? shown.map(room => {
      const task = active(room), name = identity(room), mine = own(room), assigned = task?.status === 'pendente' && task.camareiraId, running = task?.status === 'em_andamento';
      const status = room.statusLimpeza === 'limpo' ? { label: 'Limpo', css: 'st-limpo', icon: 'clean' } : room.statusLimpeza === 'em_limpeza' || running ? { label: 'Limpando', css: 'st-andamento', icon: 'progress' } : { label: 'Sujo', css: 'st-sujo', icon: 'pending' };
      const owner = task?.camareiraId ? mine ? 'Você' : task.camareiraNome || 'Outra camareira' : '';
      const phase = running ? 'Serviço em andamento' : assigned ? 'Aguardando início' : available(room) ? task?.servicoNome ? `${task.servicoNome} disponível` : 'Disponível para assumir' : room.statusLimpeza === 'limpo' ? 'Pronto para receber' : room.limpezaAtivaId ? 'Serviço em acompanhamento' : 'Aguardando atualização';
      const action = available(room) ? `<button class="btn btn-primary" type="button" data-maid-claim="${esc(room.id)}">Assumir serviço</button>` : mine && task?.status === 'pendente' ? `<button class="btn btn-primary" type="button" data-maid-start="${esc(task.id)}">Iniciar serviço</button>` : mine && running ? `<button class="btn btn-secundario" type="button" data-maid-open="${esc(task.id)}">Ver meu serviço</button>` : owner ? '<span class="maid-room-unavailable">Já assumido</span>' : '';
      return `<article class="maid-room-card ${status.css}${mine ? ' is-mine' : ''}" data-maid-room-id="${esc(room.id)}" aria-label="Quarto ${esc(name.full)}"><div class="maid-room-card-top"><span>QUARTO</span><img src="/assets/img/icons-modern/${status.icon}.webp" width="29" height="29" alt="" aria-hidden="true"></div><h3 title="${esc(name.full)}">${esc(name.title)}</h3>${name.category && name.category !== name.full ? `<p class="maid-room-category">${esc(name.category)}</p>` : ''}<span class="badge ${status.css}">${status.label}</span><div class="maid-room-ownership"><strong>${esc(phase)}</strong>${owner ? `<span class="maid-room-owner">${esc(owner)}</span>` : ''}${task?.servicoNome && (assigned || running) ? `<small>${esc(task.servicoNome)}</small>` : ''}</div><div class="maid-room-action">${action}</div></article>`;
    }).join('') : `<p class="maid-room-empty">${rooms.length ? 'Nenhum quarto neste filtro. Experimente outra situação ou busca.' : 'Os quartos aparecerão aqui depois da importação da propriedade.'}</p>`;
    feedback.textContent = message || (loaded ? compact && shown.length < filtered.length ? `${shown.length} de ${filtered.length} quartos neste filtro. Veja a lista completa em Quartos.` : `${filtered.length} ${filtered.length === 1 ? 'quarto neste filtro' : 'quartos neste filtro'} · disponibilidade confirmada ao assumir.` : 'Carregando quartos…');
    controls();
  }
  function setRooms(items) { rooms = Array.isArray(items) ? items.filter(room => room.ativo !== false) : []; loaded = true; message = ''; feedback.classList.remove('is-error'); render(); }
  function refresh({ forcar = false } = {}) {
    if (pending) return pending; if ((busy || externalBusy) && !forcar) return Promise.resolve();
    loading = true; controls(); message = ''; feedback.textContent = 'Atualizando quartos…'; feedback.classList.remove('is-error');
    pending = (async () => { try { const items = await api.get('/quartos'); if (!Array.isArray(items)) throw new Error('Não foi possível interpretar os quartos.'); setRooms(items); }
      catch (error) { message = `Não foi possível atualizar os quartos. ${error.message}`; feedback.classList.add('is-error'); render(); }
      finally { loading = false; pending = null; controls(); } })(); return pending;
  }
  root.querySelector('[data-maid-room-search]').addEventListener('input', render);
  root.querySelectorAll('[data-maid-room-filter]').forEach(button => button.addEventListener('click', () => { filter = button.dataset.maidRoomFilter; root.querySelectorAll('[data-maid-room-filter]').forEach(el => el.setAttribute('aria-pressed', String(el === button))); render(); }));
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-maid-claim],[data-maid-start],[data-maid-open]'); if (!button || busy || loading || externalBusy || !loaded) return;
    if (button.hasAttribute('data-maid-open')) { onOpenOwn?.(button.dataset.maidOpen); return; }
    const claiming = button.hasAttribute('data-maid-claim'), id = button.dataset.maidClaim || button.dataset.maidStart;
    const room = claiming ? rooms.find(room => room.id === id && available(room)) : rooms.find(room => active(room)?.id === id && own(room) && active(room).status === 'pendente'); if (!room) return;
    busy = true; message = ''; onBusy?.(true); controls(); feedback.classList.remove('is-error');
    let reloadOnConflict = false;
    try {
      const response = await api.post(claiming ? '/limpezas/assumir' : `/limpezas/${encodeURIComponent(id)}/iniciar`, claiming ? { quartoId: id } : {});
      const task = claiming ? response.limpeza : response;
      if (task?.id) { room.limpezaAtivaId = task.id; room.limpezaAtiva = { id: task.id, status: task.status, camareiraId: task.camareiraId, camareiraNome: task.camareiraNome, servicoId: task.servicoId, servicoNome: task.servicoNome, atribuidaEm: task.atribuidaEm }; if (task.status === 'em_andamento') room.statusLimpeza = 'em_limpeza'; }
      toast(claiming ? 'Serviço assumido. Você é responsável por este quarto.' : 'Serviço iniciado. Continue em Meus serviços.');
      if (onChanged) await onChanged({ action: claiming ? 'claim' : 'start', quartoId: room.id, limpezaId: claiming ? null : id }); else reloadOnConflict = true;
    } catch (error) { message = error.status === 409 ? 'Outra camareira assumiu este quarto. A disponibilidade foi atualizada.' : error.message; feedback.classList.add('is-error'); toast(message, true); reloadOnConflict = error.status === 409; }
    finally { busy = false; onBusy?.(false); controls(); }
    if (reloadOnConflict) { const saved = message; await refresh(); if (saved) { message = saved; feedback.classList.add('is-error'); render(); } }
    else render();
  });
  controls();
  return { refresh, setRooms, setBusy(value) { externalBusy = Boolean(value); controls(); }, get busy() { return busy || loading || externalBusy; } };
}
