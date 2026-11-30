import { badRequest } from '../utils/httpError.js';
import { validarDemanda } from './demandas.validation.js';

const zone = 'America/Sao_Paulo';
const formatter = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
export function dataBrasilia(value) { const p = Object.fromEntries(formatter.formatToParts(new Date(value)).map(p => [p.type,p.value])); return `${p.year}-${p.month}-${p.day}`; }
const validDay = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
export function horarioBrasilia(day,time) {
  const target = Date.parse(`${day}T${time}:00Z`); let instant = target + 10800000;
  for (let i=0;i<3;i++) { const p = Object.fromEntries(formatter.formatToParts(new Date(instant)).map(p => [p.type,p.value])); const rendered = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`); instant += target-rendered; }
  return instant;
}
const addDay = (day,amount) => new Date(Date.parse(day+'T12:00:00Z')+amount*86400000).toISOString().slice(0,10);
export function validarAgenda(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Informe a frequência da recorrência');
  const { frequencia, inicio, horario, fim = null } = input;
  if (!['diaria','semanal','intervalo'].includes(frequencia) || !validDay(inicio) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(horario || '')) throw badRequest('Frequência, data inicial ou horário inválido');
  if (fim !== null && (!validDay(fim) || fim < inicio)) throw badRequest('A data final deve vir depois da inicial');
  const out = { frequencia,inicio,horario,fim,fuso:zone };
  if (frequencia === 'semanal') {
    if (!Array.isArray(input.diasSemana) || !input.diasSemana.length || input.diasSemana.some(n=>!Number.isInteger(n)||n<0||n>6)) throw badRequest('Escolha os dias da semana');
    out.diasSemana = [...new Set(input.diasSemana)].sort();
  }
  if (frequencia === 'intervalo') {
    if (!['horas','dias'].includes(input.unidade) || !Number.isInteger(input.aCada) || input.aCada<1 || input.aCada>(input.unidade==='horas'?8760:365)) throw badRequest('Intervalo inválido');
    out.unidade=input.unidade;out.aCada=input.aCada;
  }
  return out;
}
/** First instant strictly after the reference; calendar periods preserve Brasília wall time. */
export function proximaOcorrencia(agenda,reference) {
  const start=horarioBrasilia(agenda.inicio,agenda.horario), ref=Number(reference);
  let candidate;
  if (agenda.frequencia==='intervalo'&&agenda.unidade==='horas') candidate=start+Math.max(0,Math.floor((ref-start)/(agenda.aCada*3600000))+1)*agenda.aCada*3600000;
  else {
    let day=dataBrasilia(Math.max(start,ref)), every=agenda.frequencia==='intervalo'?agenda.aCada:1;
    if (every>1) { const elapsed=Math.floor((Date.parse(day)-Date.parse(agenda.inicio))/86400000);day=addDay(agenda.inicio,Math.max(0,Math.floor(elapsed/every))*every); }
    for(let i=0;i<370;i++) { candidate=horarioBrasilia(day,agenda.horario);const weekday=new Date(day+'T12:00:00Z').getUTCDay();if(candidate>ref&&day>=agenda.inicio&&(agenda.frequencia!=='semanal'||agenda.diasSemana.includes(weekday)))break;day=addDay(day,every);candidate=null; }
  }
  return candidate!=null&&(!agenda.fim||dataBrasilia(candidate)<=agenda.fim)?candidate:null;
}
/** Only the latest missed slot is materialized after downtime, never an unbounded backlog. */
export function ocorrenciaVencida(agenda,now) {
  const start=horarioBrasilia(agenda.inicio,agenda.horario), last=agenda.fim?Math.min(Number(now),horarioBrasilia(agenda.fim,'23:59')):Number(now);
  if(last<start)return null;
  if(agenda.frequencia==='intervalo'&&agenda.unidade==='horas')return start+Math.floor((last-start)/(agenda.aCada*3600000))*agenda.aCada*3600000;
  let day=dataBrasilia(last),every=agenda.frequencia==='intervalo'?agenda.aCada:1;
  if(every>1){const elapsed=Math.floor((Date.parse(day)-Date.parse(agenda.inicio))/86400000);day=addDay(agenda.inicio,Math.floor(elapsed/every)*every);}
  for(let i=0;i<370&&day>=agenda.inicio;i++,day=addDay(day,-every)){const candidate=horarioBrasilia(day,agenda.horario),weekday=new Date(day+'T12:00:00Z').getUTCDay();if(candidate<=last&&(agenda.frequencia!=='semanal'||agenda.diasSemana.includes(weekday)))return candidate;}
  return null;
}
export function validarRecorrencia(input) {
  const demanda=validarDemanda(input);
  if (input.ativo!==undefined&&typeof input.ativo!=='boolean')throw badRequest('Ativo deve ser verdadeiro ou falso');
  return {...demanda,chaveUnica:null,agenda:validarAgenda(input.agenda),ativo:input.ativo??true};
}
