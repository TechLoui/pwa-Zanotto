import { badRequest } from '../utils/httpError.js';
import { ROLES } from '../config/roles.js';

export const TIPO_CAMAREIRA = 'camareira';
export const isOperational = usuario => usuario?.role === ROLES.CAMAREIRA;
export const tipoLegado = () => ({ id: TIPO_CAMAREIRA, nome: 'Camareira', ativo: true, sistema: true,
  permissoes: { quartos: true, servicoQuarto: true } });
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
  if (!parcial || input.permissoes !== undefined) {
    const value = input.permissoes ?? {};
    const allowed = sistema;
    if (!value || typeof value !== 'object' || Array.isArray(value)
      || Object.keys(value).some(key => !['quartos', 'servicoQuarto'].includes(key))
      || Object.values(value).some(item => typeof item !== 'boolean')) throw badRequest('Permissões do tipo de funcionário inválidas');
    if (Object.values(value).some(item => item !== allowed)) throw badRequest('Quartos e pedidos de hóspedes são exclusivos do tipo Camareira');
    out.permissoes = { quartos: allowed, servicoQuarto: allowed };
  }
  if (parcial && !Object.keys(out).length) throw badRequest('Informe os campos do tipo de funcionário');
  return out;
}
export function tipoIdDoUsuario(usuario) {
  return isOperational(usuario) ? validarTipoFuncionarioId(usuario.tipoFuncionarioId ?? TIPO_CAMAREIRA) : null;
}
export function comTipoFuncionario(usuario, tipo) {
  if (!isOperational(usuario)) return { ...usuario, tipoFuncionarioId: null, tipoFuncionarioNome: null, permissoesOperacionais: null };
  const id = tipoIdDoUsuario(usuario), valid = tipo?.id === id && tipo.ativo === true;
  return { ...usuario, tipoFuncionarioId: id, tipoFuncionarioNome: tipo?.nome || usuario.tipoFuncionarioNome || 'Tipo indisponível',
    permissoesOperacionais: { quartos: valid && id === TIPO_CAMAREIRA, servicoQuarto: valid && id === TIPO_CAMAREIRA } };
}
