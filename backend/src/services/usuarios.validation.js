import { badRequest } from '../utils/httpError.js';

export function validarCamareiraAdmin(value, usuario) {
  if (value !== undefined && typeof value !== 'boolean') throw badRequest('Camareira Adm deve ser verdadeiro ou falso');
  if (value === true && (usuario.role !== 'camareira' || usuario.ativo !== true
    || (usuario.tipoFuncionarioId ?? 'camareira') !== 'camareira')) {
    throw badRequest('Camareira Adm está disponível somente para camareiras ativas');
  }
  return value === true;
}

/** Validate before Auth or Firestore mutations, including partial profile edits. */
export function validarContatoPessoa(input, { parcial = false } = {}) {
  const patch = {};
  if (!parcial || input.nome !== undefined) {
    if (typeof input.nome !== 'string' || !input.nome.trim() || input.nome.trim().length > 160) throw badRequest('Informe um nome com até 160 caracteres');
    patch.nome = input.nome.trim();
  }
  if (input.telefone !== undefined) {
    if (input.telefone === null || input.telefone === '') patch.telefone = null;
    else {
      if (typeof input.telefone !== 'string') throw badRequest('Informe um WhatsApp válido com DDD');
      const value = input.telefone.trim(), digits = value.replace(/\D/g, '');
      if (!/^\+?[\d ()-]+$/.test(value) || value.length > 24 || digits.length < 10 || digits.length > 15) throw badRequest('Informe um WhatsApp válido com DDD');
      patch.telefone = value;
    }
  }
  return patch;
}
