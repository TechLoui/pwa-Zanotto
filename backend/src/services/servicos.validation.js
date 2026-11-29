import { badRequest } from '../utils/httpError.js';
import { TIPOS_SUITE, tipoSuiteDoQuarto } from './precificacaoSuite.js';

export const SERVICO_PADRAO = 'limpeza';
export const NOMES_PADRAO = Object.freeze({ limpeza: 'Limpeza', arrumacao: 'Arrumação' });

export function validarServicoId(id) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw badRequest('Serviço inválido');
  return id;
}

export function validarValor(v) {
  if (!['string', 'number'].includes(typeof v) || String(v).trim() === '') throw badRequest('Valor inválido');
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || n > 10_000_000) throw badRequest('Valor inválido');
  return Math.round(n * 100) / 100;
}

export function validarValoresPorTipo(valores) {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores) || Object.keys(valores).length > 100) {
    throw badRequest('Valores por categoria inválidos');
  }
  return Object.fromEntries(Object.entries(valores).map(([tipo, v]) => {
    if (!tipo.trim() || tipo.length > 100 || ['__proto__', 'constructor', 'prototype'].includes(tipo)) throw badRequest('Categoria inválida');
    return [tipo, validarValor(v)];
  }));
}

export function validarValoresPorSuite(valores) {
  if (!valores || typeof valores !== 'object' || Array.isArray(valores)
      || Object.keys(valores).some(key => !Object.hasOwn(TIPOS_SUITE, key))) throw badRequest('Valores por tipo de suíte inválidos');
  return Object.fromEntries(Object.entries(valores).map(([key, value]) => [key, validarValor(value)]));
}

/** Cross-field validation also runs after merging a partial update with its record. */
export function validarRegraPrecificacao(servico) {
  if (servico.precificacao !== undefined && !['padrao', 'tipo_suite'].includes(servico.precificacao)) throw badRequest('Precificação inválida');
  if (servico.precificacao !== 'tipo_suite') return;
  const valores = validarValoresPorSuite(servico.valoresPorSuite);
  if (Object.keys(TIPOS_SUITE).some(key => !Object.hasOwn(valores, key))) {
    throw badRequest('Informe a remuneração dos quatro tipos de suíte', { codigo: 'REMUNERACAO_SUITE_INCOMPLETA' });
  }
}

/** Minutes are an operational rule; reject booleans, blank text and fractions. */
export function validarTempoMinimo(value) {
  if (!['number', 'string'].includes(typeof value) || String(value).trim() === '') throw badRequest('Tempo mínimo deve ser um número inteiro de 0 a 1440 minutos');
  const minutes = Number(value);
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > 1440) throw badRequest('Tempo mínimo deve ser um número inteiro de 0 a 1440 minutos');
  return minutes;
}

export function validarServico(dados, { parcial = false } = {}) {
  if (!dados || typeof dados !== 'object' || Array.isArray(dados)) throw badRequest('Serviço inválido');
  const out = {};
  if (!parcial || dados.nome !== undefined) {
    if (typeof dados.nome !== 'string' || !dados.nome.trim() || dados.nome.trim().length > 100) throw badRequest('Nome do serviço inválido');
    out.nome = dados.nome.trim();
  }
  if (!parcial || dados.descricao !== undefined) {
    if (dados.descricao != null && (typeof dados.descricao !== 'string' || dados.descricao.length > 500)) throw badRequest('Descrição inválida');
    out.descricao = dados.descricao?.trim() || '';
  }
  if (!parcial || dados.valorPadrao !== undefined) out.valorPadrao = validarValor(dados.valorPadrao ?? 0);
  if (!parcial || dados.valoresPorTipo !== undefined) out.valoresPorTipo = validarValoresPorTipo(dados.valoresPorTipo ?? {});
  if (dados.precificacao !== undefined) {
    if (!['padrao', 'tipo_suite'].includes(dados.precificacao)) throw badRequest('Precificação inválida');
    out.precificacao = dados.precificacao;
  }
  if (dados.valoresPorSuite !== undefined) out.valoresPorSuite = validarValoresPorSuite(dados.valoresPorSuite);
  if (!parcial || dados.tempoMinimoMin !== undefined) out.tempoMinimoMin = validarTempoMinimo(dados.tempoMinimoMin === undefined ? 0 : dados.tempoMinimoMin);
  if (!parcial || dados.ativo !== undefined) {
    if (dados.ativo !== undefined && typeof dados.ativo !== 'boolean') throw badRequest('Ativo deve ser verdadeiro ou falso');
    out.ativo = dados.ativo ?? true;
  }
  if (!parcial || dados.liberadoHospede !== undefined) {
    if (dados.liberadoHospede !== undefined && typeof dados.liberadoHospede !== 'boolean') throw badRequest('Liberação para hóspedes deve ser verdadeira ou falsa');
    out.liberadoHospede = dados.liberadoHospede ?? false;
  }
  if (parcial && !Object.keys(out).length) throw badRequest('Informe os campos do serviço');
  if (!parcial) validarRegraPrecificacao(out);
  return out;
}

export function servicoSintetico(id, financeiro = {}) {
  return {
    id, nome: NOMES_PADRAO[id], descricao: '', ativo: true, liberadoHospede: false, sintetico: true, tempoMinimoMin: 0,
    valorPadrao: id === SERVICO_PADRAO ? financeiro.valorPadrao ?? 0 : 0,
    valoresPorTipo: id === SERVICO_PADRAO ? financeiro.valoresPorTipo ?? {} : {},
  };
}

export function snapshotServico(servico, quarto) {
  return { servicoId: servico.id, servicoNome: servico.nome, valorAplicado: valorDoServico(servico, quarto) };
}

export function valorDoServico(servico, quarto) {
  validarRegraPrecificacao(servico);
  if (servico.precificacao === 'tipo_suite') {
    const tipo = tipoSuiteDoQuarto(quarto);
    if (!tipo) throw badRequest('Tipo de suíte não reconhecido. Confira a categoria do quarto e a remuneração do serviço.', { codigo: 'TIPO_SUITE_NAO_RECONHECIDO' });
    return validarValor(servico.valoresPorSuite[tipo]);
  }
  const valores = servico.valoresPorTipo || {};
  const valor = quarto?.tipo && Object.hasOwn(valores, quarto.tipo) ? valores[quarto.tipo] : servico.valorPadrao;
  return validarValor(valor ?? 0);
}

/** Dados antigos continuam legíveis, sem regravar nomes ou valores históricos. */
export function normalizarServicoLimpeza(limpeza) {
  return {
    ...limpeza,
    servicoId: limpeza.servicoId || SERVICO_PADRAO,
    servicoNome: limpeza.servicoNome || NOMES_PADRAO[limpeza.servicoId || SERVICO_PADRAO] || 'Serviço',
    valorAplicado: limpeza.valorAplicado ?? limpeza.valor ?? null,
  };
}
