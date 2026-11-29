const ACTIVE_STATUSES = new Set(['agendado', 'aguardando_aceite', 'aceito', 'em_atendimento']);
const text = value => typeof value === 'string' ? value.trim() : '';
const stamp = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : Infinity;
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const requestOrder = (a, b) => compare(stamp(a.agendadoParaISO || a.agendadoPara), stamp(b.agendadoParaISO || b.agendadoPara)) || compare(stamp(a.solicitadoEm), stamp(b.solicitadoEm));

/** Index the existing page feed, never guest identity data or a room-number guess. */
export function createRoomServiceIndex(items) {
  const index = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (!item || !ACTIVE_STATUSES.has(item.status) || !text(item.quartoId)) continue;
    const request = { ...item, quartoId: text(item.quartoId) }, previous = index.get(request.quartoId);
    if (!previous || requestOrder(request, previous) < 0) index.set(request.quartoId, request);
  }
  return index;
}

export function roomServiceRequest(room, index) {
  if (!room || !text(room.id)) return null;
  const request = index instanceof Map ? index.get(room.id) : null;
  if (request && request.quartoId === room.id && ACTIVE_STATUSES.has(request.status)) return request;
  const task = room.limpezaAtiva;
  if (!task || !['pendente', 'em_andamento'].includes(task.status) || !(task.origem === 'hospede' || text(task.solicitacaoHospedeId) || text(task.pedidoQuartoId))) return null;
  return { id: text(task.solicitacaoHospedeId) || text(task.pedidoQuartoId) || text(task.id), quartoId: room.id,
    status: task.status === 'em_andamento' ? 'em_atendimento' : 'aceito',
    servicoNome: text(task.servicoNome), observacao: text(task.observacao),
    agendadoParaISO: text(task.agendadoParaISO) || text(task.agendadoPara), solicitadoEm: text(task.solicitadoEm) };
}

/** Pending/active room requests come first; all other rooms retain their existing order. */
export function prioritizeRoomServices(rooms, index) {
  return (Array.isArray(rooms) ? rooms : []).map((room, position) => ({ room, position, request: roomServiceRequest(room, index) }))
    .sort((a, b) => Number(Boolean(b.request)) - Number(Boolean(a.request)) || (a.request && b.request ? requestOrder(a.request, b.request) : 0) || a.position - b.position)
    .map(item => item.room);
}

export function roomServiceMarkup(room, index, esc) {
  const request = roomServiceRequest(room, index);
  if (!request) return '';
  const date = request.agendadoParaISO || request.agendadoPara, epoch = stamp(date);
  const time = Number.isFinite(epoch) ? `<time datetime="${esc(date)}"><span>${esc(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(new Date(epoch)))}</span><b>${esc(new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(epoch)))}</b></time>` : '';
  const observation = text(request.observacao);
  return `<div class="room-service-signal"><div class="room-request-service"><img src="/assets/img/icons-modern/room-service.webp" width="32" height="32" alt="" aria-hidden="true"><div><span>Serviço de quarto</span><strong title="${esc(text(request.servicoNome) || 'Serviço solicitado')}">${esc(text(request.servicoNome) || 'Serviço solicitado')}</strong></div></div>${time}${observation ? `<p>${esc(observation)}</p>` : ''}</div>`;
}
