import { auth } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { unauthorized, forbidden, badRequest } from '../utils/httpError.js';

/**
 * Valida o ID token do Firebase (Authorization: Bearer <token>)
 * e coloca em req.user: { uid, email, role, empresaId }.
 * role e empresaId vêm de custom claims, definidas pelo backend.
 */
export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();

    const decoded = await auth.verifyIdToken(token, true);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      role: decoded.role || null,
      empresaId: decoded.empresaId || null,
    };
    if (!req.user.role) throw forbidden('Usuário sem perfil definido');
    next();
  } catch (err) {
    if (err.status) return next(err);
    next(unauthorized('Token inválido ou expirado'));
  }
}

/** Libera a rota só para os perfis informados. */
export const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
  next();
};

/**
 * Resolve a empresa da requisição em req.empresaId.
 * - Usuário comum: sempre a empresa do próprio token (não dá pra trocar).
 * - Super admin: informa a empresa pelo header X-Empresa-Id.
 */
export function resolveTenant(req, _res, next) {
  if (req.user.role === ROLES.SUPER_ADMIN) {
    req.empresaId = req.headers['x-empresa-id'] || null;
    if (!req.empresaId) return next(badRequest('Informe o header X-Empresa-Id'));
  } else {
    req.empresaId = req.user.empresaId;
    if (!req.empresaId) return next(forbidden('Usuário não vinculado a uma empresa'));
  }
  next();
}
