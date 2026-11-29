/** Cancellation requests keep execution active until management decides. */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';

const abertas = ['pendente', 'em_andamento'];
function refServico(empresaId, colecao, id) {
  if (!['limpezas', 'demandas'].includes(colecao)) throw new TypeError('Serviço inválido');
  if (typeof id !== 'string' || !id || id.length > 128 || id.includes('/') || ['.', '..'].includes(id)) throw badRequest('Serviço inválido');
  return tenantCollection(empresaId, colecao).doc(id);
}
export function encerrarPedidoCancelamento(servico, user, status) {
  if (servico.pedidoCancelamento?.status !== 'pendente') return {};
  return { pedidoCancelamento: { ...servico.pedidoCancelamento, status,
    resolvidoEm: FieldValue.serverTimestamp(), resolvidoPor: user.uid } };
}
export async function solicitarCancelamento(empresaId, colecao, id, user, motivo) {
  if (user?.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode solicitar cancelamento');
  if (typeof motivo !== 'string' || !motivo.trim() || motivo.trim().length > 1000) throw badRequest('Informe o motivo do cancelamento com até 1000 caracteres');
  const ref = refServico(empresaId, colecao, id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado');
    const atual = doc.data();
    if (atual.camareiraId !== user.uid) throw forbidden('Este serviço não está atribuído a você');
    if (!abertas.includes(atual.status)) throw badRequest('Este serviço já foi encerrado');
    if (atual.pedidoCancelamento?.status === 'pendente') return;
    tx.update(ref, { pedidoCancelamento: { motivo: motivo.trim(), solicitadoEm: FieldValue.serverTimestamp(),
      solicitadoPor: user.uid, status: 'pendente' } });
  });
}
export async function recusarCancelamento(empresaId, colecao, id, user) {
  if (![ROLES.GESTOR, ROLES.SUPER_ADMIN].includes(user?.role)) throw forbidden();
  const ref = refServico(empresaId, colecao, id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado');
    const atual = doc.data();
    if (atual.pedidoCancelamento?.status === 'recusado') return;
    if (!abertas.includes(atual.status) || atual.pedidoCancelamento?.status !== 'pendente') throw badRequest('Não há pedido de cancelamento pendente');
    tx.update(ref, encerrarPedidoCancelamento(atual, user, 'recusado'));
  });
}
