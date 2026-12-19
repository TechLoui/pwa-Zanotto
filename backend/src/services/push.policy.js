import { createHash } from 'node:crypto';
import { atendimentoAutorizadoDuranteHospedagem, restricaoLimpezaDoQuarto } from './limpezaOcupacao.js';

export const pushHash = value => createHash('sha256').update(String(value)).digest('hex');
export const pushAccount = uid => pushHash('zanotto-push:' + uid);
const epoch = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));
const day = value => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
const cleanable = (room, now) => room?.ocupacao?.aplicavel === false || room?.ocupacao?.estado === 'livre' && epoch(room.ocupacao.validaAte) >= now;
const full = record => !record?.servicoId || record.servicoId === 'limpeza';

/** Only semantic operational changes become candidates. Synchronization timestamps do not. */
export function pushCandidates({ rooms = [], demands = [], requests = [], cancellations = [], config = {}, now = Date.now() } = {}) {
  const result = [], byRoom = new Map(rooms.map(room => [room.id, room]));
  const add = (kind, id, version, audience, title, body, extra = {}) => result.push({
    key: pushHash(JSON.stringify([kind, id, version])), kind, id, audience, title, body, ...extra,
  });
  for (const room of rooms) {
    if (room.ativo === false || restricaoLimpezaDoQuarto(room)) continue;
    const work = room.limpezaAtiva, pending = work?.status === 'pendente';
    if (work?.camareiraId && ['pendente', 'em_andamento'].includes(work.status) && work.orientacaoRevisao > 0) {
      add('orientacao', work.id, [work.orientacaoRevisao, work.camareiraId],
        { permission: 'quartos', uid: work.camareiraId }, 'Orientação atualizada',
        `${String(work.servicoNome || 'Serviço').slice(0, 80)} · Quarto ${String(room.numero || room.nome || '').slice(0, 80)}. Confira os detalhes no aplicativo.`);
    }
    const available = pending ? !full(work) || atendimentoAutorizadoDuranteHospedagem(work) || cleanable(room, now) : !work && !room.limpezaAtivaId && room.statusLimpeza === 'sujo' && cleanable(room, now);
    if (!available) continue;
    const audience = { permission: 'quartos', uid: work?.camareiraId || null };
    const service = work?.servicoNome || 'Limpeza', place = String(room.numero || room.nome || 'Quarto').slice(0, 80);
    add('quarto', room.id, [work?.id || null, work?.camareiraId || null, epoch(work?.atribuidaEm) || null,
      work?.servicoId || 'limpeza', room.esperaLimpeza?.desde || null, room.limpezaRevisao || 0], audience,
    work?.camareiraId ? 'Serviço direcionado para você' : 'Serviço liberado para a equipe', `${service} · Quarto ${place}`);
    // Arrival data has day precision. Never invent an arrival hour or notify clean rooms.
    const arrival = room.proximoCheckin;
    if (arrival?.data) {
      const today = arrival.data === day(now);
      const title = arrival.preReserva ? (today ? 'Prioridade: pré-reserva hoje' : 'Próxima pré-reserva do quarto')
        : (today ? 'Prioridade: check-in hoje' : 'Próximo check-in do quarto');
      add('checkin', room.id, [arrival.data, today, work?.camareiraId || null], audience, title,
        `Quarto ${place} · Entrada prevista ${arrival.data.split('-').reverse().join('/')} · ${service}`);
    }
  }
  for (const record of demands) {
    if (record.status !== 'pendente' || !record.camareiraId && record.destino !== 'equipe') continue;
    add('demanda', record.id, [record.camareiraId || null, record.atribuicaoVersao || 1, record.tipoFuncionarioId || null],
      { uid: record.camareiraId || null, type: record.tipoFuncionarioId || null },
      record.camareiraId ? 'Demanda direcionada para você' : 'Nova demanda para a equipe',
      `${String(record.titulo || 'Demanda').slice(0, 100)} · ${String(record.areaNome || record.local || 'Confira no app').slice(0, 80)}`);
  }
  for (const record of requests) {
    if (restricaoLimpezaDoQuarto(byRoom.get(record.quartoId)) || !['aguardando_aceite', 'aceito'].includes(record.status) || epoch(record.expiraEm) <= now || config.habilitado !== true) continue;
    const body = `${String(record.servicoNome || 'Serviço').slice(0, 100)} · Quarto ${String(record.quartoNumero || '').slice(0, 80)}`;
    if (record.status === 'aguardando_aceite') {
      add('pedido-admin', record.id, 1, { management: 'servico_quarto' }, 'Novo pedido do hóspede', body);
      if (epoch(record.agendadoPara) - (config.aceiteAntecedenciaMin ?? 15) * 60000 <= now
        && (!full(record) || cleanable(byRoom.get(record.quartoId), now))) {
        add('pedido', record.id, record.tentativaAtendimento ? ['retorno', record.tentativaAtendimento] : 1,
          { permission: 'servicoQuarto', uid: record.camareiraId || null }, 'Serviço de quarto disponível', body);
      }
    } else if (record.camareiraId && !record.limpezaId && epoch(record.agendadoPara) > now
      && epoch(record.agendadoPara) - (config.lembreteAntecedenciaMin ?? 15) * 60000 <= now) {
      add('lembrete', record.id, record.tentativaAtendimento ? [record.camareiraId, record.tentativaAtendimento] : record.camareiraId,
        { uid: record.camareiraId, permission: 'servicoQuarto' }, 'Seu serviço de quarto está próximo', body);
    }
  }
  for (const record of cancellations) if (record.status === 'pendente') add('cancelamento', record.id, 1,
    { management: record.tipo === 'limpeza' ? 'quartos' : 'demandas' },
    `${String(record.servicoNome || 'Serviço').slice(0, 40)} cancelada por ${String(record.camareiraNome || 'funcionário').slice(0, 40)}`,
    `Motivo: ${String(record.motivo || 'Confira no aplicativo').slice(0, 160)}. Aguardando redirecionamento.`);
  return result;
}

export function pushEligible(candidate, user, empresaId) {
  if (!user || user.ativo !== true || user.role !== 'super_admin' && user.empresaId !== empresaId) return false;
  const rule = candidate.audience;
  if (rule.management) return ['super_admin', 'gestor'].includes(user.role)
    || user.role === 'camareira' && user.gestao?.ativa === true && user.gestao.abas?.includes(rule.management);
  if (user.role !== 'camareira' || user.tipoAtivo === false) return false;
  if (rule.uid && rule.uid !== user.uid) return false;
  if (rule.type && !rule.uid && rule.type !== user.tipoFuncionarioId) return false;
  return !rule.permission || user.permissoesOperacionais?.[rule.permission] === true;
}

/** Limit registration to known browser push gateways; never fetch an arbitrary user URL. */
export function validatePushSubscription(input) {
  let url;
  try { url = new URL(input?.endpoint); } catch { throw new TypeError('Inscrição de notificações inválida'); }
  const allowed = ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'push.services.mozilla.com', 'web.push.apple.com', 'notify.windows.com'];
  if (url.protocol !== 'https:' || url.port || url.username || url.password || url.hash || input.endpoint.length > 2048
    || !allowed.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) throw new TypeError('Serviço de notificações inválido');
  const { p256dh, auth } = input.keys || {};
  if (typeof p256dh !== 'string' || !/^[A-Za-z0-9_-]{87}$/.test(p256dh) || Buffer.from(p256dh, 'base64url')[0] !== 4
    || typeof auth !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(auth)) throw new TypeError('Chaves do aparelho inválidas');
  return { endpoint: url.href, expirationTime: null, keys: { p256dh, auth } };
}
