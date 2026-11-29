import { badRequest } from '../utils/httpError.js';
import { inicioDoDia } from '../utils/serialize.js';

const ID = /^[A-Za-z0-9_-]{1,128}$/;
export const AVULSAS_SERVICO_ID = '__avulsas__';
export function valorFinanceiroCentavos(value) {
  if (!['number','string'].includes(typeof value) || String(value).trim() === '') return null;
  const number = Number(value), cents = Math.round(number * 100);
  return Number.isFinite(number) && number >= 0 && Number.isSafeInteger(cents) ? cents : null;
}
export function valorHistoricoCentavos(record) { return valorFinanceiroCentavos(record.valor ?? record.valorAplicado); }
export function validarFiltrosFinanceiro({ de,ate,camareiraId,servicoId,pago } = {}) {
  for (const value of [de,ate]) {
    if (value === undefined || value === '') continue;
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badRequest('Período inválido');
    const date = inicioDoDia(value);
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0,10) !== value) throw badRequest('Período inválido');
  }
  if (de && ate && de > ate) throw badRequest('Período inválido');
  for (const value of [camareiraId,servicoId]) if (value !== undefined && value !== '' && (typeof value !== 'string' || !ID.test(value))) throw badRequest('Filtro financeiro inválido');
  if (pago !== undefined && ![true,false,'true','false'].includes(pago)) throw badRequest('Filtro de pagamento inválido');
}
export function validarItensPagamento(itens, pago, autorId) {
  if (!Array.isArray(itens) || !itens.length || itens.length > 200) throw badRequest('Selecione de 1 a 200 registros');
  if (typeof pago !== 'boolean' || typeof autorId !== 'string' || !ID.test(autorId)) throw badRequest('Pagamento inválido');
  const unique = new Map();
  for (const item of itens) {
    if (!item || !['limpeza', 'demanda'].includes(item.tipo) || typeof item.id !== 'string' || !ID.test(item.id)) throw badRequest('Registro financeiro inválido');
    unique.set(`${item.tipo}:${item.id}`, { tipo: item.tipo, id: item.id });
  }
  return [...unique.values()];
}
export function registroAvulsoFinanceiro(raw) {
  if (raw.tipo !== 'avulsa' || raw.status !== 'concluida') return null;
  // A completed task without an additional fee stays in activity history, not debt.
  if (valorHistoricoCentavos(raw) === 0) return null;
  return {
    id: `demanda:${raw.id}`, registroId: raw.id, tipoRegistro: 'demanda',
    quartoId: null, quartoNumero: null, quartoTipo: null,
    localNome: raw.local || raw.areaNome || null, tituloTarefa: raw.titulo || 'Tarefa avulsa',
    servicoId: AVULSAS_SERVICO_ID, servicoNome: 'Tarefa avulsa',
    camareiraId: raw.camareiraId || null, camareiraNome: raw.camareiraNome || 'Funcionário',
    tipoFuncionarioId: raw.tipoFuncionarioId || null, tipoFuncionarioNome: raw.tipoFuncionarioNome || null,
    status: 'concluida', valor: valorHistoricoCentavos(raw) === null ? null : valorHistoricoCentavos(raw) / 100, pago: raw.pago === true,
    pagoEm: raw.pagoEm ?? null, solicitadoEm: raw.solicitadoEm ?? null,
    iniciadoEm: raw.iniciadoEm ?? null, concluidoEm: raw.concluidoEm ?? null,
  };
}
