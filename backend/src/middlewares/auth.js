import { auth, db } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { unauthorized, forbidden, badRequest, HttpError } from '../utils/httpError.js';

const REJECTED_TOKEN_CODES = new Set([
  'auth/id-token-expired', 'auth/id-token-revoked', 'auth/invalid-id-token',
  'auth/argument-error', 'auth/invalid-argument', 'auth/user-disabled', 'auth/user-not-found',
]);
// The installed Admin SDK can wrap a public-key fetch failure as argument-error.
// Match only its infrastructure prefixes, never return the provider's body.
const keyFetchFailure = error => error?.code === 'auth/argument-error'
  && /^(?:Error fetching (?:public keys|Json Web Keys)|Error while making request|Failed to (?:fetch|retrieve) (?:public keys|certificates)|Network request failed|getaddrinfo\b|Client network socket disconnected|socket hang up|ETIMEDOUT\b)/i.test(error.message || '');

// A panel requests several resources together. Share only the verification that
// is currently in flight for that exact token; settled results are never cached.
const pendingVerifications = new Map();
function verificarToken(token) {
  if (pendingVerifications.has(token)) return pendingVerifications.get(token);
  if (pendingVerifications.size >= 256) return auth.verifyIdToken(token, true);
  const request = Promise.resolve().then(() => auth.verifyIdToken(token, true));
  pendingVerifications.set(token, request);
  request.finally(() => { if (pendingVerifications.get(token) === request) pendingVerifications.delete(token); }).catch(() => {});
  return request;
}

/**
 * Valida o ID token do Firebase (Authorization: Bearer <token>)
 * e coloca em req.user: { uid, email, role, empresaId }.
 * role e empresaId vêm de custom claims, definidas pelo backend.
 */
export async function authenticate(req, _res, next) {
  delete req.user;
  try {
    const header = req.headers.authorization || '';
    const [scheme, token] = header.split(' ');
    if (scheme !== 'Bearer' || !token) throw unauthorized();

    // Mutations always perform their own live revocation check, even when a
    // same-token page read is already waiting for Firebase.
    const decoded = ['GET', 'HEAD'].includes(req.method) ? await verificarToken(token) : await auth.verifyIdToken(token, true);
    req.user = {
      uid: decoded.uid,
      email: decoded.email,
      role: decoded.role || null,
      empresaId: decoded.empresaId || null,
    };
    if (!req.user.role) throw forbidden('Usuário sem perfil definido');
    next();
  } catch (err) {
    if (err instanceof HttpError) return next(err);
    if (REJECTED_TOKEN_CODES.has(err?.code) && !keyFetchFailure(err)) return next(unauthorized('Token inválido ou expirado'));
    // Fail closed without falsely revoking a persistent client session when
    // Firebase's certificate/user lookup or the network is temporarily down.
    next(new HttpError(503, 'Não foi possível validar seu acesso agora. Tente novamente em instantes.'));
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
export async function resolveTenant(req, _res, next) {
  try {
    if (req.user.role === ROLES.SUPER_ADMIN) {
      req.empresaId = req.headers['x-empresa-id'] || null;
      if (!req.empresaId) throw badRequest('Informe o header X-Empresa-Id');
    } else {
      req.empresaId = req.user.empresaId;
      if (!req.empresaId) throw forbidden('Usuário não vinculado a uma empresa');
    }
    if (typeof req.empresaId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(req.empresaId)) throw badRequest('Propriedade inválida');
    // Every request still checks the live company state, without retransmitting
    // its logo/branding merely to read this one authorization field.
    const [doc] = await db.getAll(db.collection('empresas').doc(req.empresaId), { fieldMask: ['ativo'] });
    if (!doc.exists || doc.data().ativo !== true) throw forbidden('Propriedade inativa ou não encontrada');
    next();
  } catch (error) { next(error); }
}
