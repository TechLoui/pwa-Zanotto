const validEpoch = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
export const roomWaitServerNow = anchor => anchor && Number.isFinite(anchor.serverEpochMs) && Number.isFinite(anchor.performanceMs) ? anchor.serverEpochMs + Math.max(0, performance.now() - anchor.performanceMs) : NaN;
export function roomWaitInfo(room, now = NaN) {
  const task = room?.limpezaAtiva, metadata = room?.esperaLimpeza;
  const waiting = typeof metadata?.aguardando === 'boolean' ? metadata.aguardando : room?.statusLimpeza === 'sujo' && task?.status !== 'em_andamento';
  if (!waiting) return { waiting: false, checkout: false, since: null, elapsed: null, reference: null };
  const parsed = validEpoch(metadata?.desde), since = parsed !== null && (!Number.isFinite(now) || parsed <= now) ? parsed : null;
  return { waiting: true, checkout: metadata?.origem === 'checkout', since, elapsed: since !== null && Number.isFinite(now) ? Math.max(0, now - since) : null, reference: metadata?.referencia || null };
}
export function formatRoomWait(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return 'Sem horário registrado';
  const minutes = Math.floor(milliseconds / 60000);
  if (!minutes) return 'Menos de 1 min';
  const days = Math.floor(minutes / 1440), hours = Math.floor(minutes % 1440 / 60), rest = minutes % 60;
  return [days ? `${days}d` : '', hours ? `${hours}h` : '', rest ? `${rest}min` : ''].filter(Boolean).join(' ');
}
export function sortRoomsByWaiting(rooms, now = NaN) {
  const rank = room => roomWaitInfo(room, now).waiting ? 0 : room?.limpezaAtiva?.status === 'pendente' ? 1 : room?.statusLimpeza === 'em_limpeza' || room?.limpezaAtiva?.status === 'em_andamento' ? 2 : 3;
  return [...rooms].sort((a, b) => {
    const group = rank(a) - rank(b); if (group) return group;
    if (rank(a) === 0) { const left = roomWaitInfo(a, now).since ?? Infinity, right = roomWaitInfo(b, now).since ?? Infinity; if (left !== right) return left - right; }
    return String(a.numero || a.nome || '').localeCompare(String(b.numero || b.nome || ''), 'pt-BR', { numeric: true }) || String(a.id || '').localeCompare(String(b.id || ''));
  });
}
export function roomWaitMarkup(room, esc, now = NaN, { compact = false } = {}) {
  const info = roomWaitInfo(room, now); if (!info.waiting) return '';
  const caption = info.checkout ? 'Pós-checkout' : info.reference === 'solicitacao' ? 'Serviço solicitado' : 'Aguardando limpeza';
  const reference = info.since === null ? '' : info.reference === 'checkout' ? 'Desde a saída registrada' : info.reference === 'solicitacao' ? 'Desde a solicitação' : 'Desde a identificação';
  const stamp = info.since === null ? '' : new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(new Date(info.since));
  const duration = info.since !== null && info.elapsed === null ? 'Conferindo tempo' : formatRoomWait(info.elapsed);
  return `<div class="room-wait${info.checkout ? ' is-checkout' : ''}${compact ? ' room-wait-compact' : ''}" data-room-wait-id="${esc(room.id)}"${stamp ? ` title="${esc(reference + ': ' + stamp)}"` : ''}><img src="/assets/img/icons-modern/history.webp" width="23" height="23" alt="" aria-hidden="true"><span><small>${caption}</small><strong data-room-wait-duration>${duration}</strong>${reference ? `<span class="room-wait-reference">${reference}</span>` : ''}</span></div>`;
}
export function updateRoomWaitLabels(root, rooms, now) {
  if (!root) return;
  const byId = new Map(rooms.map(room => [room.id, room]));
  root.querySelectorAll('[data-room-wait-id]').forEach(element => {
    const info = roomWaitInfo(byId.get(element.dataset.roomWaitId), now), label = element.querySelector('[data-room-wait-duration]');
    if (label) label.textContent = info.since !== null && info.elapsed === null ? 'Conferindo tempo' : formatRoomWait(info.elapsed);
  });
}
