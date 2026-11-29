import { createHash } from 'node:crypto';
import { badRequest } from '../utils/httpError.js';
import { validarTempoMinimo } from './servicos.validation.js';

export const STATUS_DEMANDA = Object.freeze(['pendente', 'em_andamento', 'concluida', 'cancelada']);
export const ABERTAS = Object.freeze(['pendente', 'em_andamento']);

export function validarId(value, label = 'Identificador') {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw badRequest(`${label} inválido`);
  return value;
}
export function texto(value, label, max, { optional = false } = {}) {
  if (optional && value == null) return '';
  if (typeof value !== 'string' || (!optional && !value.trim()) || value.trim().length > max) throw badRequest(`${label} inválido`);
  return value.trim();
}
export function chaveNome(nome) {
  const normalized = nome.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  return createHash('sha256').update(normalized).digest('hex');
}
export function valorZerado(input) {
  if (input.valor !== undefined && input.valor !== 0) throw badRequest('As áreas adicionais têm valor zerado');
  if (input.valorAplicado !== undefined && input.valorAplicado !== 0) throw badRequest('As áreas adicionais têm valor zerado');
}
export function validarArea(input, { parcial = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Área inválida');
  valorZerado(input);
  const out = {};
  if (!parcial || input.nome !== undefined) out.nome = texto(input.nome, 'Nome da área', 100);
  if (!parcial || input.ativo !== undefined) {
    if (input.ativo !== undefined && typeof input.ativo !== 'boolean') throw badRequest('Ativo deve ser verdadeiro ou falso');
    out.ativo = input.ativo ?? true;
  }
  if (!parcial || input.tempoMinimoMin !== undefined) out.tempoMinimoMin = validarTempoMinimo(input.tempoMinimoMin === undefined ? 5 : input.tempoMinimoMin);
  if (parcial && !Object.keys(out).length) throw badRequest('Informe os campos da área');
  return out;
}
export function validarDemanda(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Demanda inválida');
  valorZerado(input);
  return {
    areaId: validarId(input.areaId, 'Área'),
    titulo: texto(input.titulo, 'Título da demanda', 120),
    descricao: texto(input.descricao, 'Descrição da demanda', 2000),
    camareiraId: input.camareiraId == null || input.camareiraId === '' ? null : validarId(input.camareiraId, 'Camareira'),
    chaveUnica: input.chaveUnica == null ? null : validarId(input.chaveUnica, 'Chave da solicitação'),
  };
}
export function validarFiltros(input = {}) {
  const out = {};
  if (input.status) {
    if (!STATUS_DEMANDA.includes(input.status)) throw badRequest('Situação da demanda inválida');
    out.status = input.status;
  }
  for (const key of ['areaId', 'camareiraId']) if (input[key]) out[key] = validarId(input[key]);
  return out;
}
