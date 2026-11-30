/** Cancellation requests keep execution active until management decides. */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { obter as obterTipoFuncionario } from './tiposFuncionario.service.js';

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

/** Validate the actual owner and profile before releasing any execution guard. */
export async function prepararCancelamentoDireto(tx, empresaId, colecao, id, user, atual, motivo) {
  refServico(empresaId, colecao, id);
  if (![ROLES.CAMAREIRA, ROLES.GESTOR, ROLES.SUPER_ADMIN].includes(user?.role)) throw forbidden();
  let justificativa = null;
  if (user.role === ROLES.CAMAREIRA) {
    if (atual.camareiraId !== user.uid) {
      await exigirAbaGestao(empresaId, user, colecao === 'demandas' ? 'demandas' : ['servicos', 'quartos', 'demandas', 'servico_quarto'], { tx });
      if (colecao === 'demandas' && atual.funcaoOperacional !== 'camareira') {
        let tipoId = atual.tipoFuncionarioId;
        if (!tipoId && atual.camareiraId) { const profile = await tx.get(db.collection('usuarios').doc(atual.camareiraId)); if (profile.data()?.empresaId === empresaId) tipoId = profile.data().tipoFuncionarioId ?? 'camareira'; }
        if (!tipoId || (await obterTipoFuncionario(empresaId, tipoId, { tx })).permissoes.quartos !== true) throw forbidden('A gestão delegada só pode cancelar demandas de camareiras');
      }
      return { canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid, ...(typeof motivo === 'string' && motivo.trim() ? { motivoCancelamento: motivo.trim().slice(0,1000) } : {}) };
    }
    if (typeof motivo !== 'string' || !motivo.trim() || motivo.trim().length > 1000) throw badRequest('Informe a justificativa do cancelamento com até 1000 caracteres');
    justificativa = motivo.trim();
    const profile = await tx.get(db.collection('usuarios').doc(user.uid)), pessoa = profile.data();
    if (!profile.exists || pessoa.empresaId !== empresaId || pessoa.role !== ROLES.CAMAREIRA || pessoa.ativo !== true) throw forbidden('Funcionário indisponível nesta propriedade');
  }
  return {
    canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid,
    ...(justificativa ? { motivoCancelamento: justificativa, cancelamentoDireto: true,
      ...encerrarPedidoCancelamento(atual, user, 'cancelado_pela_responsavel') } : {}),
  };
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
  user = await exigirAbaGestao(empresaId, user, colecao === 'demandas' ? 'demandas' : 'servicos');
  const ref = refServico(empresaId, colecao, id);
  await db.runTransaction(async tx => {
    await exigirAbaGestao(empresaId, user, colecao === 'demandas' ? 'demandas' : 'servicos', { tx });
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado');
    const atual = doc.data();
    if (user.role === ROLES.CAMAREIRA && colecao === 'demandas' && atual.funcaoOperacional !== 'camareira') {
      let tipoId = atual.tipoFuncionarioId;
      if (!tipoId && atual.camareiraId) { const profile = await tx.get(db.collection('usuarios').doc(atual.camareiraId)); if (profile.data()?.empresaId === empresaId) tipoId = profile.data().tipoFuncionarioId ?? 'camareira'; }
      if (!tipoId || (await obterTipoFuncionario(empresaId, tipoId, { tx })).permissoes.quartos !== true) throw forbidden('A gestão delegada só pode revisar demandas de camareiras');
    }
    if (atual.pedidoCancelamento?.status === 'recusado') return;
    if (!abertas.includes(atual.status) || atual.pedidoCancelamento?.status !== 'pendente') throw badRequest('Não há pedido de cancelamento pendente');
    tx.update(ref, encerrarPedidoCancelamento(atual, user, 'recusado'));
  });
}
