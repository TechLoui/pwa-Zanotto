/**
 * Turno da camareira (check-in / check-out de presença — não confundir com o check-out do hóspede).
 *
 * - Check-in: ela fica "disponível" e entra no rodízio; limpezas que estavam na fila são distribuídas.
 * - Check-out: sai do rodízio; as limpezas dela que ainda NÃO começaram vão para outras presentes
 *   (ou voltam para a fila). Não dá para sair com limpeza em andamento.
 * - O gestor pode encerrar o turno de quem esqueceu.
 *
 *   empresas/{id}/presenca/{uid}   estado atual
 *   empresas/{id}/turnos/{id}      histórico (inicioEm, fimEm, encerradoPor)
 */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest } from '../utils/httpError.js';
import { docToJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { presencaCol, contadorRef, diaAtual } from './distribuicao.js';
import { distribuirFila, atribuirAutomaticamente, listarAtivas, STATUS } from './limpezas.service.js';

const turnos = (empresaId) => tenantCollection(empresaId, 'turnos');

async function camareiraDaEmpresa(empresaId, uid, { aceitarInativa = false } = {}) {
  const u = await db.collection('usuarios').doc(uid).get();
  const d = u.data();
  if (!u.exists || d.empresaId !== empresaId || d.role !== ROLES.CAMAREIRA) throw badRequest('Camareira inválida');
  if (d.ativo === false && !aceitarInativa) throw badRequest('Usuária desativada');
  return { uid, ...d };
}

export async function minhaPresenca(empresaId, uid) {
  const p = await presencaCol(empresaId).doc(uid).get();
  return p.exists ? docToJson(p) : { id: uid, disponivel: false };
}

export async function checkin(empresaId, uid) {
  const c = await camareiraDaEmpresa(empresaId, uid);
  const ref = presencaCol(empresaId).doc(uid);
  await db.runTransaction(async (tx) => {
    const atual = await tx.get(ref);
    if (atual.exists && atual.data().disponivel) return; // já está em turno
    const turnoRef = turnos(empresaId).doc();
    tx.set(turnoRef, { camareiraId: uid, camareiraNome: c.nome, inicioEm: FieldValue.serverTimestamp(), fimEm: null });
    tx.set(ref, { disponivel: true, nome: c.nome, telefone: c.telefone || null, turnoId: turnoRef.id, desde: FieldValue.serverTimestamp() });
  });
  const distribuidas = await distribuirFila(empresaId);
  return { ...(await minhaPresenca(empresaId, uid)), recebidasDaFila: distribuidas };
}

/**
 * forcar: usado quando a camareira é desativada — sai do turno mesmo com limpeza
 * em andamento (essa fica com ela para o gestor resolver).
 */
export async function checkout(empresaId, uid, { encerradoPor, forcar = false } = {}) {
  await camareiraDaEmpresa(empresaId, uid, { aceitarInativa: true });
  const abertas = await listarAtivas(empresaId, { camareiraId: uid });
  if (!forcar && abertas.some((l) => l.status === STATUS.EM_ANDAMENTO)) {
    throw badRequest('Finalize a limpeza em andamento antes de encerrar o turno');
  }
  const ref = presencaCol(empresaId).doc(uid);
  await db.runTransaction(async (tx) => {
    const atual = await tx.get(ref);
    if (!atual.exists || !atual.data().disponivel) return;
    tx.update(ref, { disponivel: false, turnoId: null, saiuEm: FieldValue.serverTimestamp() });
    if (atual.data().turnoId) {
      tx.update(turnos(empresaId).doc(atual.data().turnoId), { fimEm: FieldValue.serverTimestamp(), encerradoPor: encerradoPor || uid });
    }
  });

  // As que ela não começou vão para outra camareira presente (ou voltam para a fila)
  let repassadas = 0;
  for (const l of abertas.filter((x) => x.status === STATUS.PENDENTE)) {
    await atribuirAutomaticamente(empresaId, l.id, { excluir: uid });
    repassadas++;
  }
  return { ...(await minhaPresenca(empresaId, uid)), repassadas };
}

/** Painel do gestor: quem está em turno, quantas limpezas cada uma recebeu hoje e a fila. */
export async function painel(empresaId) {
  const [presentes, cont, fila] = await Promise.all([
    presencaCol(empresaId).where('disponivel', '==', true).get(),
    contadorRef(empresaId, diaAtual()).get(),
    tenantCollection(empresaId, 'limpezas').where('status', '==', STATUS.PENDENTE).where('camareiraId', '==', null).get(),
  ]);
  const contagem = cont.data()?.contagem || {};
  return {
    emTurno: presentes.docs.map(docToJson)
      .map((p) => ({ ...p, recebidasHoje: contagem[p.id] || 0 }))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    naFila: fila.size,
    contagemHoje: contagem,
  };
}

export async function listarTurnos(empresaId, { de, ate, camareiraId } = {}) {
  let q = turnos(empresaId);
  if (de) q = q.where('inicioEm', '>=', inicioDoDia(de));
  if (ate) q = q.where('inicioEm', '<=', fimDoDia(ate));
  const snap = await q.orderBy('inicioEm', 'desc').limit(500).get();
  return snap.docs.map(docToJson).filter((t) => !camareiraId || t.camareiraId === camareiraId);
}
