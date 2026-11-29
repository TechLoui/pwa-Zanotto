/** Compatibility endpoints only: the operation has no shift or rotation. */
import { db, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest } from '../utils/httpError.js';
import { liberarPendentesDaCamareira } from './limpezas.service.js';

async function validarCamareira(empresaId, uid, aceitarInativa = false) {
  const doc = await db.collection('usuarios').doc(uid).get(), user = doc.data();
  if (!doc.exists || user.empresaId !== empresaId || user.role !== ROLES.CAMAREIRA || (!aceitarInativa && user.ativo === false)) throw badRequest('Camareira inválida');
}
export async function minhaPresenca(empresaId, uid) {
  await validarCamareira(empresaId, uid);
  return { id: uid, disponivel: true, semControleTurno: true };
}
export async function checkin(empresaId, uid) {
  return { ...await minhaPresenca(empresaId, uid), recebidasDaFila: 0 };
}
export async function checkout(empresaId, uid, { forcar = false } = {}) {
  await validarCamareira(empresaId, uid, forcar);
  // Only account deactivation releases pending work. Logging out never does.
  const repassadas = forcar ? await liberarPendentesDaCamareira(empresaId, uid) : 0;
  return { id: uid, disponivel: !forcar, semControleTurno: true, repassadas };
}
export async function painel(empresaId) {
  const fila = await tenantCollection(empresaId, 'limpezas').where('status', '==', 'pendente').where('camareiraId', '==', null).count().get();
  return { emTurno: [], naFila: fila.data().count, contagemHoje: {}, semControleTurno: true };
}
export async function listarTurnos() { return []; }
