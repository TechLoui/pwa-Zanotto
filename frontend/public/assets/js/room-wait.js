const validEpoch = value => typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)) ? Date.parse(value) : null;
const checkinDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
const checkinDay = value => checkinDayFormatter.format(new Date(value));
export const roomServiceAuthorizedDuringStay = record => record?.autorizadaDuranteHospedagem === true
  && record.origem === 'manual' && typeof record.solicitadoPor === 'string' && Boolean(record.solicitadoPor.trim())
  && !record.pedidoQuartoId && !record.solicitacaoHospedeId;
export const roomCleaningRestriction = room => ['manutencao', 'bloqueado'].includes(room?.restricaoLimpeza) ? room.restricaoLimpeza : null;

export function roomOccupancyState(room, now = NaN) {
  const info = room?.ocupacao;
  const time = Number.isFinite(now) ? now : Date.parse(room?.servidorAgora || '');
  if (info?.aplicavel === false || !['ocupado', 'livre'].includes(info?.estado) || !Number.isFinite(time)) return 'indisponivel';
  if (info.validaAte !== undefined) return Date.parse(info.validaAte || '') > time ? info.estado : 'indisponivel';
  const updated = Date.parse(info.atualizadoEm || '');
  return Number.isFinite(updated) && updated <= time + 60000 && time - updated <= 90000
    && checkinDay(time) === checkinDay(updated) ? info.estado : 'indisponivel';
}

export function roomCleaningAvailability(room, now = NaN) {
  const restriction = roomCleaningRestriction(room);
  if (restriction) return { allowed: false, unknown: false, reason: restriction === 'manutencao'
    ? 'Quarto em manutenção. Aguarde a liberação pela gestão.'
    : 'Quarto bloqueado. Aguarde a liberação pela gestão.' };
  const state = roomOccupancyState(room, now);
  if (room?.ocupacao?.aplicavel === false || state === 'livre') return { allowed: true, unknown: false, reason: '' };
  return { allowed: false, unknown: state !== 'ocupado', reason: state === 'ocupado'
    ? 'Quarto ocupado. Aguarde o checkout ou uma solicitação da gestão.'
    : 'Aguardando a confirmação da ocupação para liberar a limpeza.' };
}

const roomConditions = {
  ocupado: ['Com hóspede', 'team'],
  livre: ['Sem hóspede', 'rooms'],
  indisponivel: ['Ocupação a confirmar', 'schedule'],
  manutencao: ['Em manutenção', 'settings'],
  bloqueado: ['Bloqueado', 'integration'],
};
export function roomConditionsMarkup(room, now = NaN) {
  if (!room) return '';
  const states = [roomOccupancyState(room, now), roomCleaningRestriction(room)].filter(Boolean);
  return `<span class="room-conditions">${states.map(state => {
    const [label, icon] = roomConditions[state];
    return `<span class="room-condition is-${state}"><img src="/assets/img/icons-modern/${icon}.webp" width="20" height="20" alt="" aria-hidden="true"><span>${label}</span></span>`;
  }).join('')}</span>`;
}

export function compareRoomNumbers(a, b) {
  const label = room => String(room?.numero || room?.nome || '').trim();
  const number = value => value.match(/^(\d+)[A-Za-z]?$/)?.[1] || value.match(/\(\s*(\d+)\s*\)\s*$/)?.[1] || null;
  const left = label(a), right = label(b), nLeft = number(left), nRight = number(right);
  if (Boolean(nLeft) !== Boolean(nRight)) return nLeft ? -1 : 1;
  return (nLeft && nRight ? nLeft.localeCompare(nRight, 'pt-BR', { numeric: true }) : 0)
    || left.localeCompare(right, 'pt-BR', { numeric: true }) || String(a?.id || '').localeCompare(String(b?.id || ''));
}
export const sortRoomsNumerically = rooms => [...rooms].sort(compareRoomNumbers);
/** Execution is separate from the room's observed clean/dirty state. */
export function roomWorkState(record) {
  if (!['pendente', 'em_andamento', 'aguardando_aceite', 'aceito', 'em_atendimento'].includes(record?.status)) return null;
  const running = ['em_andamento', 'em_atendimento'].includes(record.status), assigned = Boolean(record.camareiraId);
  return { running, assigned, kind: record.servicoId === 'arrumacao' ? 'tidy' : record.servicoId == null || record.servicoId === 'limpeza' ? 'cleaning' : 'service',
    phase: running ? (record.pausadaEm ? 'Pausado' : 'Em execução') : assigned ? 'Aguardando início' : 'Disponível para a equipe',
    service: record.servicoNome || (record.servicoId === 'arrumacao' ? 'Arrumação' : 'Limpeza'),
    owner: assigned ? String(record.camareiraNome || 'Camareira responsável').trim() : '' };
}
export function roomWorkClasses(record) {
  const work = roomWorkState(record);
  return work ? ` has-room-work work-${work.kind} work-${work.running ? 'running' : work.assigned ? 'assigned' : 'open'}` : '';
}
export function roomWorkMarkup(record, esc, { showService = true, restricted = false } = {}) {
  const work = roomWorkState(record); if (!work) return '';
  const icon = work.kind === 'tidy' ? 'arrumacao' : 'housekeeping';
  return `<span class="room-work" data-room-work="${work.running ? 'running' : work.assigned ? 'assigned' : 'open'}">${showService ? `<span class="room-work-service"><img src="/assets/img/icons-modern/${icon}.webp" width="28" height="28" alt="" aria-hidden="true"><strong>${esc(work.service)}</strong></span>` : ''}<span class="room-work-phase"><i aria-hidden="true"></i>${esc(restricted && !work.running ? 'Aguardando liberação' : work.phase)}</span>${work.owner ? `<span class="room-work-owner"><img src="/assets/img/icons-modern/team.webp" width="24" height="24" alt="" aria-hidden="true"><span><small>Responsável</small><strong>${esc(work.owner)}</strong></span></span>` : ''}</span>`;
}
/** An incoming Artax observation is separate from the employee's execution state. */
export function roomObservedStatus(room) {
  const marker = room?.statusArtaxDuranteServico;
  if (!marker || typeof room.limpezaAtivaId !== 'string' || !room.limpezaAtivaId || marker.limpezaId !== room.limpezaAtivaId
    || room.limpezaAtiva?.id && room.limpezaAtiva.id !== marker.limpezaId
    || room.limpezaAtiva?.status && !['pendente', 'em_andamento'].includes(room.limpezaAtiva.status)
    || validEpoch(marker.observadoEm) === null || !['dirty', 'clean'].includes(marker.status)) return null;
  return marker.status === 'dirty' ? 'sujo' : 'limpo';
}
export function roomDisplayStatus(room) {
  return roomObservedStatus(room) || (room?.limpezaAtiva?.status === 'em_andamento' || room?.statusLimpeza === 'em_limpeza' ? 'em_limpeza'
    : ['limpo', 'sujo'].includes(room?.statusLimpeza) ? room.statusLimpeza : 'sujo');
}
export function roomObservedMarkup(room) {
  const status = roomObservedStatus(room); if (!status) return '';
  return `<span class="badge ${status === 'limpo' ? 'st-limpo' : 'st-sujo'} employee-room-observed" data-observed-room-status="${status}"><img src="/assets/img/icons-modern/${status === 'limpo' ? 'clean' : 'pending'}.webp" width="22" height="22" alt="" aria-hidden="true"><span>Quarto ${status === 'limpo' ? 'limpo' : 'sujo'}</span></span>`;
}
export function roomCheckinInfo(room, now = NaN) {
  const record = room?.proximoCheckin, time = Number.isFinite(now) ? now : Date.parse(room?.servidorAgora || '');
  if (!Number.isFinite(time) || record?.precisao !== 'dia' || record.origem !== 'artax'
    || typeof record.data !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(record.data)) return null;
  const dayEpoch = Date.parse(record.data + 'T12:00:00Z'), updated = Date.parse(record.atualizadoEm || '');
  if (!Number.isFinite(dayEpoch) || new Date(dayEpoch).toISOString().slice(0, 10) !== record.data
    || !Number.isFinite(updated) || updated > time + 60000 || time - updated > 86400000) return null;
  const offset = Math.round((dayEpoch - Date.parse(checkinDay(time) + 'T12:00:00Z')) / 86400000);
  if (offset < 0 || offset > 6) return null;
  const preReserva = record.preReserva === true, name = preReserva ? 'Pré-reserva' : 'Check-in';
  const when = offset === 0 ? 'hoje' : offset === 1 ? 'amanhã' : `${record.data.slice(8,10)}/${record.data.slice(5,7)}`;
  return { data: record.data, offset, label: `${name} ${when}`, preReserva };
}
export function roomCheckinMarkup(room, esc, now = NaN) {
  const info = roomCheckinInfo(room, now); if (!info) return '';
  const detail = info.preReserva ? 'Pré-reserva no Artax. ' : '';
  return `<span class="room-checkin" title="${esc(detail + 'Entrada prevista em ' + info.data.split('-').reverse().join('/') + '. Artax informa a data, sem horário.')}" data-room-checkin="${esc(info.data)}"><img src="/assets/img/icons-modern/schedule.webp" width="21" height="21" alt="" aria-hidden="true"><span>${esc(info.label)}</span></span>`;
}
export const roomWaitServerNow = anchor => anchor && Number.isFinite(anchor.serverEpochMs) && Number.isFinite(anchor.performanceMs) ? anchor.serverEpochMs + Math.max(0, performance.now() - anchor.performanceMs) : NaN;
export function roomWaitInfo(room, now = NaN) {
  const task = room?.limpezaAtiva, metadata = room?.esperaLimpeza;
  const running = room?.statusLimpeza === 'em_limpeza' || task?.status === 'em_andamento';
  const waiting = !running && (typeof metadata?.aguardando === 'boolean' ? metadata.aguardando : room?.statusLimpeza === 'sujo');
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
  const rank = room => room?.statusLimpeza === 'em_limpeza' || room?.limpezaAtiva?.status === 'em_andamento' ? 1 : roomWaitInfo(room, now).waiting || room?.limpezaAtiva?.status === 'pendente' ? 0 : 2;
  return [...rooms].sort((a, b) => {
    const group = rank(a) - rank(b); if (group) return group;
    if (rank(a) === 0) {
      const leftCheckin = roomCheckinInfo(a, now), rightCheckin = roomCheckinInfo(b, now);
      const dateOrder = (leftCheckin?.data || '9999-99-99').localeCompare(rightCheckin?.data || '9999-99-99');
      if (dateOrder) return dateOrder;
      const confirmationOrder = Number(Boolean(leftCheckin?.preReserva)) - Number(Boolean(rightCheckin?.preReserva));
      if (confirmationOrder) return confirmationOrder;
      const left = roomWaitInfo(a, now).since ?? Infinity, right = roomWaitInfo(b, now).since ?? Infinity; if (left !== right) return left - right;
    }
    return compareRoomNumbers(a, b);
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
