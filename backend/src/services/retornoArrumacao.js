import { createHash } from 'node:crypto';

const epoch = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));
export const idRetornoArrumacao = id => 'arr_' + createHash('sha256').update(id).digest('hex').slice(0, 48);
export function idAtendimentoPedido(pedidoId, pedido) {
  const attempt = pedido?.tentativaAtendimento;
  return Number.isSafeInteger(attempt) && attempt > 0
    ? `pedido_${createHash('sha256').update(pedidoId).digest('hex').slice(0, 48)}_r${attempt}` : `pedido_${pedidoId}`;
}

/** Canceling an employee's attempt does not withdraw an open tidying request. */
export function retornoArrumacao(atual, user, pedido, now = Date.now()) {
  if (atual.servicoId !== 'arrumacao' || atual.camareiraId !== user.uid || user.role !== 'camareira') return null;
  if (atual.pedidoQuartoId) return pedido?.limpezaId === atual.id && pedido.camareiraId === user.uid
    && ['aceito', 'em_atendimento'].includes(pedido.status) && Number.isFinite(epoch(pedido.agendadoPara))
    && epoch(pedido.expiraEm) > now ? 'pedido' : null;
  return atual.atribuicao !== 'manual' ? 'fila' : null;
}

/** New attempt, explicit request fields only: no old photos, timer or payment. */
export function arrumacaoPendente(atual, quarto, timestamp) {
  return {
    quartoId: atual.quartoId, quartoNumero: atual.quartoNumero || quarto.numero, quartoTipo: atual.quartoTipo || quarto.tipo || null,
    servicoId: 'arrumacao', servicoNome: atual.servicoNome || 'Arrumação', valorAplicado: atual.valorAplicado ?? 0,
    origem: atual.origem || 'manual', observacao: atual.observacao || null, solicitadoPor: atual.solicitadoPor || null,
    solicitadoEm: atual.solicitadoEm || timestamp, reabertoEm: timestamp,
    solicitacaoOriginalId: atual.solicitacaoOriginalId || atual.id, retornoDe: atual.id,
    status: 'pendente', camareiraId: null, camareiraNome: null, atribuidaEm: null, atribuicao: null, distribuicaoDia: null,
    iniciadoEm: null, concluidoEm: null, fotos: [], valor: null, pago: false,
    artaxPendente: false, artaxVersao: 0, artaxTentativas: 0, artaxOrdemData: null,
  };
}
