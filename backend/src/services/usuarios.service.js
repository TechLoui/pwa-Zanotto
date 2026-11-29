import { auth, db, FieldValue } from '../config/firebase.js';
import { ROLES, ROLE_LIST } from '../config/roles.js';
import { badRequest, notFound } from '../utils/httpError.js';

const usuarios = () => db.collection('usuarios');

/**
 * Cria o usuário no Firebase Auth, grava as custom claims (role/empresaId)
 * e o perfil em usuarios/{uid}.
 */
export async function criarUsuario({ nome, email, senha, role, empresaId, telefone }) {
  if (!nome || !email || !senha) throw badRequest('nome, email e senha são obrigatórios');
  if (!ROLE_LIST.includes(role)) throw badRequest(`role inválida. Use: ${ROLE_LIST.join(', ')}`);
  if (role !== ROLES.SUPER_ADMIN && !empresaId) throw badRequest('empresaId obrigatório');

  const userRecord = await auth.createUser({ email, password: senha, displayName: nome });
  const claims = { role, empresaId: role === ROLES.SUPER_ADMIN ? null : empresaId };
  await auth.setCustomUserClaims(userRecord.uid, claims);

  const perfil = { nome, email, telefone: telefone || null, ...claims, ativo: true };
  await usuarios().doc(userRecord.uid).set({ ...perfil, criadoEm: FieldValue.serverTimestamp() });
  return { uid: userRecord.uid, ...perfil };
}

export async function listarUsuariosDaEmpresa(empresaId) {
  const snap = await usuarios().where('empresaId', '==', empresaId).get();
  return snap.docs.map((d) => ({ uid: d.id, ...d.data() }));
}

export async function buscarUsuario(uid) {
  const doc = await usuarios().doc(uid).get();
  if (!doc.exists) throw notFound('Usuário não encontrado');
  return { uid: doc.id, ...doc.data() };
}

export async function atualizarUsuario(uid, { nome, ativo, role, telefone }) {
  const atual = await buscarUsuario(uid);
  const patch = {};
  if (nome !== undefined) patch.nome = nome;
  if (telefone !== undefined) patch.telefone = telefone || null;
  if (ativo !== undefined) patch.ativo = Boolean(ativo);
  if (role !== undefined) {
    if (!ROLE_LIST.includes(role) || role === ROLES.SUPER_ADMIN) throw badRequest('role inválida');
    patch.role = role;
    await auth.setCustomUserClaims(uid, { role, empresaId: atual.empresaId });
  }

  const authPatch = {};
  if (patch.nome !== undefined) authPatch.displayName = patch.nome;
  if (patch.ativo !== undefined) authPatch.disabled = !patch.ativo;
  if (Object.keys(authPatch).length) await auth.updateUser(uid, authPatch);

  // Força o usuário a renovar o token com as novas permissões
  if (patch.role !== undefined || patch.ativo === false) await auth.revokeRefreshTokens(uid);

  await usuarios().doc(uid).update({ ...patch, atualizadoEm: FieldValue.serverTimestamp() });
  return buscarUsuario(uid);
}
