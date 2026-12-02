import { badRequest } from '../utils/httpError.js';

export function normalizarTrabalhoSelecionado(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !['limpeza', 'demanda'].includes(input.tipo)
    || typeof input.id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(input.id)) {
    throw badRequest('Atendimento inválido');
  }
  return { tipo: input.tipo, id: input.id };
}
