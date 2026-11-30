/** Limited operational management; the employee keeps the camareira auth role. */
import { ROLES } from '../config/roles.js';
import { forbidden } from '../utils/httpError.js';
import { exigirPermissaoOperacional } from './tiposFuncionario.service.js';

const realManagement = user => [ROLES.SUPER_ADMIN, ROLES.GESTOR].includes(user?.role);
export const isOperationalManager = user => realManagement(user)
  || user?.role === ROLES.CAMAREIRA && user.camareiraAdmin === true && user.gestaoOperacional === true;

/** Re-read the persisted profile/type, also inside transactions that assign work. */
export async function exigirGestaoOperacional(empresaId, user, { tx } = {}) {
  if (realManagement(user)) return user;
  if (user?.role !== ROLES.CAMAREIRA || user.empresaId !== empresaId) throw forbidden('Acesso à administração operacional não permitido');
  const profile = await exigirPermissaoOperacional(empresaId, user.uid, 'quartos', { tx });
  if (profile.camareiraAdmin !== true) throw forbidden('Acesso à administração operacional não permitido');
  return { ...profile, camareiraAdmin: true, gestaoOperacional: true };
}

export async function requireOperationalManager(req, _res, next) {
  try { req.user = await exigirGestaoOperacional(req.empresaId, req.user); next(); }
  catch (error) { next(error); }
}

/** Call after the target's live active/type validation, never on client input. */
export function assertOperationalTarget(user, target) {
  if (!realManagement(user) && (!isOperationalManager(user)
    || target?.role !== ROLES.CAMAREIRA || target.ativo !== true
    || (target.tipoFuncionarioId ?? 'camareira') !== 'camareira')) {
    throw forbidden('Camareira Adm só pode direcionar serviços para camareiras ativas');
  }
  return target;
}
