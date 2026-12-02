import { badRequest } from '../utils/httpError.js';

/** Spaces around a reason never satisfy its minimum length. */
export function normalizarMotivoCancelamento(motivo) {
  if (typeof motivo !== 'string' || motivo.trim().length < 5 || motivo.trim().length > 1000) {
    throw badRequest('Informe a justificativa do cancelamento com no mínimo 5 e no máximo 1000 caracteres');
  }
  return motivo.trim();
}
