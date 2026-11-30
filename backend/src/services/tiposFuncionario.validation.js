import { badRequest } from '../utils/httpError.js';
import { ROLES } from '../config/roles.js';

export const TIPO_CAMAREIRA = 'camareira';
export const ABAS_GESTAO = Object.freeze(['inicio', 'quartos', 'solicitacoes', 'servicos', 'equipe', 'demandas', 'financeiro', 'relatorios', 'servico_quarto', 'configuracoes', 'whatsapp', 'integracao', 'propriedade']);
export const gestaoDesativada = () => ({ ativa: false, abas: [] });
export const isOperational = usuario => usuario?.role === ROLES.CAMAREIRA;
export const tipoLegado = () => ({ id: TIPO_CAMAREIRA, nome: 'Camareira', ativo: true, sistema: true,
  funcaoOperacional: 'camareira', gestao: gestaoDesativada(), permissoes: { quartos: true, servicoQuarto: true } });
export function normalizarGestao(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.ativa !== true || !Array.isArray(value.abas)) return gestaoDesativada();
  if (value.abas.some(aba => !ABAS_GESTAO.includes(aba))) return gestaoDesativada();
  const abas = [...new Set(value.abas)];
  return { ativa: abas.length > 0, abas: ABAS_GESTAO.filter(aba => abas.includes(aba)) };
}
export function funcaoDoTipo(tipo) {
  return tipo?.id === TIPO_CAMAREIRA || tipo?.funcaoOperacional === 'camareira' ? 'camareira' : 'geral';
}
export function validarTipoFuncionarioId(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) throw badRequest('Tipo de funcionário inválido');
  return value;
}
export function validarTipoFuncionario(input, { parcial = false, sistema = false } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Tipo de funcionário inválido');
  const out = {};
  if (!parcial || input.nome !== undefined) {
    if (typeof input.nome !== 'string' || !input.nome.trim() || input.nome.trim().length > 100) throw badRequest('Informe o nome do tipo de funcionário (até 100 caracteres)');
    out.nome = input.nome.trim();
    if (sistema && out.nome !== 'Camareira') throw badRequest('O nome do tipo Camareira é reservado para os acessos existentes');
  }
  if (!parcial || input.ativo !== undefined) {
    if (input.ativo !== undefined && typeof input.ativo !== 'boolean') throw badRequest('Ativo deve ser verdadeiro ou falso');
    out.ativo = input.ativo ?? true;
    if (sistema && out.ativo === false) throw badRequest('O tipo Camareira é usado pelos acessos existentes e deve permanecer ativo');
  }
  if (!parcial || input.funcaoOperacional !== undefined) {
    const funcao = input.funcaoOperacional ?? (sistema ? 'camareira' : 'geral');
    if (!['camareira', 'geral'].includes(funcao) || sistema && funcao !== 'camareira') throw badRequest('Função operacional inválida');
    out.funcaoOperacional = funcao;
  }
  if (!parcial || input.gestao !== undefined) {
    const value = input.gestao ?? gestaoDesativada();
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).some(key => !['ativa', 'abas'].includes(key))
      || typeof value.ativa !== 'boolean' || !Array.isArray(value.abas) || value.abas.some(aba => !ABAS_GESTAO.includes(aba))) throw badRequest('Selecione somente abas de gestão válidas');
    if (value.ativa && !value.abas.length) throw badRequest('Selecione ao menos uma aba para ativar a gestão');
    out.gestao = normalizarGestao(value);
  }
  if (!parcial || input.permissoes !== undefined || input.funcaoOperacional !== undefined) {
    const value = input.permissoes ?? {};
    const allowed = (out.funcaoOperacional ?? (sistema ? 'camareira' : 'geral')) === 'camareira';
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some(key => !['quartos', 'servicoQuarto'].includes(key))
      || Object.values(value).some(item => typeof item !== 'boolean')) throw badRequest('Permissões do tipo de funcionário inválidas');
    if (input.permissoes !== undefined && Object.values(value).some(item => item !== allowed)) throw badRequest('Quartos e pedidos de hóspedes são exclusivos da função Camareira');
    out.permissoes = { quartos: allowed, servicoQuarto: allowed };
  }
  if (parcial && !Object.keys(out).length) throw badRequest('Informe os campos do tipo de funcionário');
  return out;
}
export function tipoIdDoUsuario(usuario) {
  return isOperational(usuario) ? validarTipoFuncionarioId(usuario.tipoFuncionarioId ?? TIPO_CAMAREIRA) : null;
}
export function comTipoFuncionario(usuario, tipo) {
  if (!isOperational(usuario)) return { ...usuario, tipoFuncionarioId: null, tipoFuncionarioNome: null, funcaoOperacional: null, permissoesOperacionais: null, gestao: gestaoDesativada(), camareiraAdmin: false };
  const id = tipoIdDoUsuario(usuario), valid = tipo?.id === id && tipo.ativo === true;
  const funcaoOperacional = funcaoDoTipo(tipo), gestao = valid && usuario.ativo !== false ? normalizarGestao(tipo.gestao) : gestaoDesativada();
  return { ...usuario, tipoFuncionarioId: id, tipoFuncionarioNome: tipo?.nome || usuario.tipoFuncionarioNome || 'Tipo indisponível',
    funcaoOperacional, gestao, camareiraAdmin: gestao.ativa && funcaoOperacional === 'camareira',
    permissoesOperacionais: { quartos: valid && funcaoOperacional === 'camareira', servicoQuarto: valid && funcaoOperacional === 'camareira' } };
}
