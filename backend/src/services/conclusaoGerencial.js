import { badRequest, HttpError } from '../utils/httpError.js';

/** An explicit management assignment, never an unclaimed or guest request. */
export const pedidoDirecionadoPelaGestao = record => Boolean(record?.camareiraId
  && (record.atribuicao === 'manual' || !record.atribuicao && record.origem === 'manual')
  && ['limpeza', 'arrumacao'].includes(record.servicoId || 'limpeza')
  && record.origem !== 'hospede' && !record.pedidoQuartoId && !record.solicitacaoHospedeId);

export function validarConclusaoGerencial(record, camareiraIdEsperada) {
  if (!pedidoDirecionadoPelaGestao(record)) throw badRequest('Selecione um serviço de Limpeza ou Arrumação direcionado pela gestão');
  if (record.camareiraId !== camareiraIdEsperada) throw new HttpError(409, 'A camareira responsável mudou. Reabra o serviço antes de marcar como feito.');
}
