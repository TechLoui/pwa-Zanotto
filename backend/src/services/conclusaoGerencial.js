import { badRequest, HttpError } from '../utils/httpError.js';

/** Management can attest assigned work, including services accepted by the maid. */
export const pedidoDirecionadoPelaGestao = record => Boolean(record?.camareiraId
  && ['limpeza', 'arrumacao'].includes(record.servicoId || 'limpeza')
  && record.origem !== 'hospede' && !record.pedidoQuartoId && !record.solicitacaoHospedeId);

export function validarConclusaoGerencial(record, camareiraIdEsperada) {
  if (!pedidoDirecionadoPelaGestao(record)) throw badRequest('Selecione uma Limpeza ou Arrumação com camareira responsável');
  if (record.camareiraId !== camareiraIdEsperada) throw new HttpError(409, 'A camareira responsável mudou. Reabra o serviço antes de marcar como feito.');
}
