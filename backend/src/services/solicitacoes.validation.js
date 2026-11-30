import { badRequest, forbidden } from '../utils/httpError.js';

export const SERVICOS_SOLICITAVEIS = Object.freeze(['limpeza', 'arrumacao']);

/** Broader room/demand administrators retain their existing scope. */
export const solicitanteLimitado = user => user?.role === 'camareira' && user.gestao?.ativa === true
  && Array.isArray(user.gestao.abas) && user.gestao.abas.includes('solicitacoes')
  && !user.gestao.abas.some(aba => ['quartos', 'demandas'].includes(aba));

/** Call with the live profile read in the same transaction as the request. */
export function validarSolicitacaoDirecionada(user, { origem, servicoId = 'limpeza', camareiraId }) {
  if (!solicitanteLimitado(user)) return;
  if (origem !== 'manual' || !SERVICOS_SOLICITAVEIS.includes(servicoId)) {
    throw forbidden('Este acesso permite solicitar somente Limpeza ou Arrumação');
  }
  if (typeof camareiraId !== 'string' || !camareiraId.trim()) throw badRequest('Selecione a camareira responsável');
  if (camareiraId === user.uid) throw forbidden('Direcione o serviço a outra camareira. Para atender, use a aba Governança');
}

/** The request picker needs no prices or catalog administration fields. */
export function catalogoSolicitacoes(itens) {
  return itens.filter(item => SERVICOS_SOLICITAVEIS.includes(item.id) && item.ativo !== false)
    .map(({ id, nome, descricao, tempoMinimoMin }) => ({ id, nome, descricao, tempoMinimoMin, ativo: true }));
}
