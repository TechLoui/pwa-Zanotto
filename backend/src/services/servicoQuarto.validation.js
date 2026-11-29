import { badRequest } from '../utils/httpError.js';

export const FUSO = 'America/Sao_Paulo';
export const PEDIDO_STATUS = Object.freeze({ AGUARDANDO: 'aguardando_aceite', ACEITO: 'aceito', EM_ATENDIMENTO: 'em_atendimento', CONCLUIDO: 'concluido', CANCELADO: 'cancelado', EXPIRADO: 'expirado' });
export const ATIVOS = [PEDIDO_STATUS.AGUARDANDO, PEDIDO_STATUS.ACEITO, PEDIDO_STATUS.EM_ATENDIMENTO];
export const CONFIG_PADRAO = Object.freeze({ habilitado: false, identificacaoModo: 'telefone', identificacaoLabel: 'Telefone da reserva',
  agenda: Object.freeze({ inicio: '08:00', fim: '17:00', intervaloMin: 30, antecedenciaMin: 30, diasAntecedenciaMax: 7 }), lembreteAntecedenciaMin: 15, aceiteAntecedenciaMin: 15 });
const minutes = value => /^\d{2}:\d{2}$/.test(value) && Number(value.slice(0, 2)) < 24 && Number(value.slice(3)) < 60 ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
const integer = (value, min, max, label) => { if (!Number.isInteger(value) || value < min || value > max) throw badRequest(`${label} inválido`); return value; };
export function validarId(value, label = 'Identificador') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw badRequest(`${label} inválido`);
  return value;
}
export function configAtual(dados = {}) {
  const modo = ['telefone', 'email'].includes(dados.identificacaoModo) ? dados.identificacaoModo : CONFIG_PADRAO.identificacaoModo;
  return { habilitado: dados.habilitado === true, identificacaoModo: modo,
    identificacaoLabel: modo === 'email' ? 'E-mail da reserva' : 'Telefone da reserva',
    agenda: Object.fromEntries(Object.entries(CONFIG_PADRAO.agenda).map(([key, value]) => [key, dados.agenda?.[key] ?? value])),
    lembreteAntecedenciaMin: dados.lembreteAntecedenciaMin ?? 15, aceiteAntecedenciaMin: dados.aceiteAntecedenciaMin ?? 15, fuso: FUSO };
}
export function validarConfig(input, atual = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Configuração inválida');
  const out = configAtual(atual);
  if (input.habilitado !== undefined) { if (typeof input.habilitado !== 'boolean') throw badRequest('Habilitado deve ser verdadeiro ou falso'); out.habilitado = input.habilitado; }
  if (input.identificacaoModo !== undefined) {
    if (!['telefone', 'email'].includes(input.identificacaoModo)) throw badRequest('Modo de identificação inválido');
    out.identificacaoModo = input.identificacaoModo;
    out.identificacaoLabel = input.identificacaoModo === 'email' ? 'E-mail da reserva' : 'Telefone da reserva';
  }
  if (input.agenda !== undefined) {
    if (!input.agenda || typeof input.agenda !== 'object' || Array.isArray(input.agenda)) throw badRequest('Agenda inválida');
    for (const key of Object.keys(CONFIG_PADRAO.agenda)) if (input.agenda[key] !== undefined) out.agenda[key] = input.agenda[key];
  }
  const { agenda } = out;
  if (!Number.isFinite(minutes(agenda.inicio)) || !Number.isFinite(minutes(agenda.fim)) || minutes(agenda.inicio) >= minutes(agenda.fim)) throw badRequest('Horário de atendimento inválido');
  integer(agenda.intervaloMin, 5, 120, 'Intervalo'); integer(agenda.antecedenciaMin, 0, 1440, 'Antecedência'); integer(agenda.diasAntecedenciaMax, 0, 30, 'Dias de antecedência');
  if (input.lembreteAntecedenciaMin !== undefined) out.lembreteAntecedenciaMin = integer(input.lembreteAntecedenciaMin, 1, 120, 'Antecedência do lembrete');
  if (input.aceiteAntecedenciaMin !== undefined) out.aceiteAntecedenciaMin = integer(input.aceiteAntecedenciaMin, 1, 120, 'Antecedência do aceite');
  return out;
}
export function horaLocal(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map(item => [item.type, item.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
export function validarAgendamento(value, config, now, checkout) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) throw badRequest('Informe data e horário no fuso de Brasília');
  const date = new Date(`${value}:00-03:00`);
  if (!Number.isFinite(date.getTime()) || horaLocal(date) !== value) throw badRequest('Data ou horário inválido');
  const minute = minutes(value.slice(11)), agenda = config.agenda;
  if (minute < minutes(agenda.inicio) || minute >= minutes(agenda.fim) || (minute - minutes(agenda.inicio)) % agenda.intervaloMin) throw badRequest('Escolha um horário disponível na agenda');
  const maxDay = new Date(horaLocal(new Date(now)).slice(0, 10) + 'T12:00:00-03:00'); maxDay.setUTCDate(maxDay.getUTCDate() + agenda.diasAntecedenciaMax);
  if (date.getTime() < now + agenda.antecedenciaMin * 60_000 || value.slice(0, 10) > horaLocal(maxDay).slice(0, 10) || date.getTime() >= checkout) throw badRequest('Horário fora do período permitido para sua hospedagem');
  return date;
}
export function normalizarIdentificador(value, modo) {
  if (typeof value !== 'string' || value.length > 254) throw badRequest('Confira o identificador informado');
  const normalized = value.normalize('NFKC').trim();
  if (modo === 'email') {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) throw badRequest('Confira o identificador informado');
    return normalized.toLowerCase();
  }
  if (modo !== 'telefone' || !/^[+\d\s().-]+$/.test(normalized) || normalized.replace(/\D/g, '').length < 8 || normalized.replace(/\D/g, '').length > 15) throw badRequest('Confira o identificador informado');
  return normalized;
}
