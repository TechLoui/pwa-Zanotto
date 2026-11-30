/** Limited operational management; the employee keeps the camareira auth role. */
import { ROLES } from '../config/roles.js';
import { forbidden } from '../utils/httpError.js';
import { exigirPermissaoOperacional } from './tiposFuncionario.service.js';
import { ABAS_GESTAO } from './tiposFuncionario.validation.js';

const realManagement = user => [ROLES.SUPER_ADMIN, ROLES.GESTOR].includes(user?.role);
export const isOperationalManager = user => realManagement(user)
  || user?.role === ROLES.CAMAREIRA && user.gestao?.ativa === true && user.gestaoOperacional === true;

/** Only profile/type documents grant delegated management. JWT flags are ignored. */
export async function exigirAbaGestao(empresaId, user, aba, { tx } = {}) {
  if (realManagement(user)) return user;
  const abas = Array.isArray(aba) ? aba : [aba];
  if (!abas.length || abas.some(key => !ABAS_GESTAO.includes(key))) throw forbidden('Aba de gestão não permitida');
  if (user?.role !== ROLES.CAMAREIRA || user.empresaId !== empresaId) throw forbidden('Acesso à gestão não permitido');
  const profile = await exigirPermissaoOperacional(empresaId, user.uid, null, { tx });
  if (profile.gestao?.ativa !== true || !abas.some(key => profile.gestao.abas.includes(key))) throw forbidden('Seu tipo de funcionário não possui autorização para esta aba');
  return { ...profile, gestaoOperacional: true };
}
export const requireManagementTab = (...abas) => async (req, _res, next) => {
  try { req.user = await exigirAbaGestao(req.empresaId, req.user, abas); next(); }
  catch (error) { next(error); }
};

/** Re-read the persisted profile/type, also inside transactions that assign work. */
export async function exigirGestaoOperacional(empresaId, user, { tx, aba = 'demandas' } = {}) {
  return exigirAbaGestao(empresaId, user, aba, { tx });
}

export async function requireOperationalManager(req, _res, next) {
  try { req.user = await exigirGestaoOperacional(req.empresaId, req.user); next(); }
  catch (error) { next(error); }
}

/** Call after the target's live active/type validation, never on client input. */
export function assertOperationalTarget(user, target) {
  if (!realManagement(user) && (!isOperationalManager(user)
    || target?.role !== ROLES.CAMAREIRA || target.ativo !== true
    || target.permissoesOperacionais?.quartos !== true && target.funcaoOperacional !== 'camareira')) {
    throw forbidden('Camareira Adm só pode direcionar serviços para camareiras ativas');
  }
  return target;
}
