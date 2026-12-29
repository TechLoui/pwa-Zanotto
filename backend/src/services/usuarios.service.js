import { auth, db, FieldValue } from '../config/firebase.js';
import { ROLES, ROLE_LIST } from '../config/roles.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import * as tipos from './tiposFuncionario.service.js';
import { isOperational, tipoIdDoUsuario } from './tiposFuncionario.validation.js';
import { validarContatoPessoa, validarCamareiraAdmin } from './usuarios.validation.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { exigirTrocaSenha, validarNovaSenha } from './usuarios.senha.js';
import { HttpError } from '../utils/httpError.js';

const usuarios = () => db.collection('usuarios');
const comAdministracao = usuario => ({ ...usuario, camareiraAdmin: usuario.gestao?.ativa === true
  && usuario.ativo === true && usuario.role === ROLES.CAMAREIRA
  && usuario.funcaoOperacional === 'camareira' && usuario.permissoesOperacionais?.quartos === true });

/** Delegation never creates general managers or expands the delegator's rights. */
export async function exigirDelegacaoUsuario(empresaId, solicitante, input = {}, alvo = null, { tx } = {}) {
  if (!solicitante || [ROLES.SUPER_ADMIN, ROLES.GESTOR].includes(solicitante.role)) return;
  const actor = await exigirAbaGestao(empresaId, solicitante, 'equipe', { tx });
  if (alvo && (alvo.empresaId !== empresaId || alvo.role !== ROLES.CAMAREIRA)) throw forbidden('A gestão delegada só pode editar funcionários desta propriedade');
  if (input.role !== undefined && input.role !== ROLES.CAMAREIRA || input.camareiraAdmin === true) throw forbidden('Não é permitido conceder acesso de gestor ou administração individual');
  {
    const tipo = await tipos.obter(empresaId, input.tipoFuncionarioId ?? alvo?.tipoFuncionarioId ?? 'camareira', { tx, exigirAtivo: input.ativo !== false });
    if (tipo.gestao?.ativa && tipo.gestao.abas.some(aba => !actor.gestao.abas.includes(aba))) throw forbidden('Esse tipo possui autorizações superiores às suas');
    if (tipo.permissoes.quartos && !actor.permissoesOperacionais.quartos) throw forbidden('Não é permitido conceder uma função operacional superior à sua');
  }
}

/**
 * Cria o usuário no Firebase Auth, grava as custom claims (role/empresaId)
 * e o perfil em usuarios/{uid}.
 */
export async function criarUsuario({ nome, email, senha, role, empresaId, telefone, tipoFuncionarioId, camareiraAdmin, solicitante }) {
  const contato = validarContatoPessoa({ nome, telefone }); nome = contato.nome; telefone = contato.telefone;
  if (!nome || !email || !senha) throw badRequest('nome, email e senha são obrigatórios');
  if (!ROLE_LIST.includes(role)) throw badRequest(`role inválida. Use: ${ROLE_LIST.join(', ')}`);
  if (role !== ROLES.SUPER_ADMIN && !empresaId) throw badRequest('empresaId obrigatório');

  if (!isOperational({ role }) && tipoFuncionarioId != null) throw badRequest('Somente funcionários operacionais recebem um tipo de funcionário');
  const claims = { role, empresaId: role === ROLES.SUPER_ADMIN ? null : empresaId };
  const perfil = { nome, email, telefone: telefone || null, ...claims, ativo: true,
    ...(isOperational({ role }) ? { tipoFuncionarioId: tipoFuncionarioId ?? 'camareira' } : {}) };
  perfil.camareiraAdmin = validarCamareiraAdmin(camareiraAdmin, perfil);
  await exigirDelegacaoUsuario(empresaId, solicitante, perfil);
  // Validate the tenant/type before creating an Auth account. Recheck in the commit.
  if (isOperational(perfil)) await tipos.obter(empresaId, tipoIdDoUsuario(perfil), { exigirAtivo: true });
  const userRecord = await auth.createUser({ email, password: senha, displayName: nome });
  try {
    await auth.setCustomUserClaims(userRecord.uid, claims);
    await db.runTransaction(async tx => {
      await exigirDelegacaoUsuario(empresaId, solicitante, perfil, null, { tx });
      const vinculo = await tipos.prepararVinculo(tx, empresaId, perfil);
      tx.create(usuarios().doc(userRecord.uid), { ...perfil, ...vinculo.campos, criadoPor: solicitante?.uid || null, criadoEm: FieldValue.serverTimestamp() });
      vinculo.gravar();
    });
  } catch (error) { await auth.deleteUser(userRecord.uid).catch(() => {}); throw error; }
  return buscarUsuario(userRecord.uid);
}

export async function listarUsuariosDaEmpresa(empresaId) {
  const snap = await usuarios().where('empresaId', '==', empresaId).get();
  return (await tipos.anexarTipos(empresaId, snap.docs.map((d) => ({ uid: d.id, ...d.data() })))).map(comAdministracao);
}

export async function alterarSenhaUsuario(uid, { senha, confirmacao } = {}, { solicitante, empresaId } = {}) {
  if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !solicitante?.uid) throw badRequest('Usuário inválido.');
  const novaSenha = validarNovaSenha(senha, confirmacao);
  const [actorDoc, targetDoc] = await db.getAll(usuarios().doc(solicitante.uid), usuarios().doc(uid));
  if (!targetDoc.exists) throw notFound('Usuário não encontrado');
  const actor = actorDoc.exists ? { ...actorDoc.data(), uid: actorDoc.id } : null;
  exigirTrocaSenha(actor, { ...targetDoc.data(), uid: targetDoc.id }, empresaId);
  if (actor.role !== solicitante.role) throw forbidden('Seu perfil mudou. Entre novamente.');
  // No request body, password, token or Auth UserRecord is logged or persisted.
  try { await auth.updateUser(uid, { password: novaSenha }); }
  catch (error) {
    if (error.code === 'auth/user-not-found') throw notFound('Usuário não encontrado');
    if (['auth/invalid-password', 'auth/password-does-not-meet-requirements'].includes(error.code)) throw badRequest('A senha não atende aos requisitos do acesso.');
    throw new HttpError(503, 'Não foi possível alterar a senha agora. Tente novamente.');
  }
  try {
    await auth.revokeRefreshTokens(uid);
    const batch = db.batch();
    batch.update(targetDoc.ref, { senhaAlteradaEm: FieldValue.serverTimestamp(), senhaAlteradaPor: actor.uid });
    batch.create(targetDoc.ref.collection('auditoria_acesso').doc(), { tipo: 'senha_alterada', por: actor.uid, empresaId, em: FieldValue.serverTimestamp() });
    await batch.commit();
  } catch { throw new HttpError(503, 'A senha foi alterada, mas a confirmação do registro falhou. Confira antes de tentar novamente.'); }
  return { ok: true };
}

export async function buscarUsuario(uid) {
  return anexarPermissoesUsuario(await buscarPerfilUsuario(uid));
}

/** The session loader overlaps independent reads after validating this profile. */
export async function buscarPerfilUsuario(uid) {
  const doc = await usuarios().doc(uid).get();
  if (!doc.exists) throw notFound('Usuário não encontrado');
  return { uid: doc.id, ...doc.data() };
}

export async function anexarPermissoesUsuario(perfil) {
  return comAdministracao(await tipos.anexarTipo(perfil));
}

export async function atualizarUsuario(uid, { nome, ativo, role, telefone, tipoFuncionarioId, camareiraAdmin }, { solicitante, empresaId } = {}) {
  const contato = validarContatoPessoa({ nome,telefone }, { parcial: true });
  const atual = await buscarUsuario(uid);
  if (empresaId && atual.empresaId !== empresaId) throw forbidden('Usuário de outra empresa');
  await exigirDelegacaoUsuario(atual.empresaId, solicitante, { nome, ativo, role, telefone, tipoFuncionarioId, camareiraAdmin }, atual);
  const patch = {};
  if (nome !== undefined) patch.nome = contato.nome;
  if (telefone !== undefined) patch.telefone = contato.telefone;
  if (ativo !== undefined) { if (typeof ativo !== 'boolean') throw badRequest('Ativo deve ser verdadeiro ou falso'); patch.ativo = ativo; }
  if (role !== undefined) {
    if (!ROLE_LIST.includes(role) || role === ROLES.SUPER_ADMIN) throw badRequest('role inválida');
    patch.role = role;
  }
  if (tipoFuncionarioId !== undefined) patch.tipoFuncionarioId = tipoFuncionarioId;
  const proximo = { ...atual, ...patch };
  if (camareiraAdmin !== undefined) patch.camareiraAdmin = validarCamareiraAdmin(camareiraAdmin, proximo);
  patch.camareiraAdmin = false;
  if (!isOperational(proximo) && tipoFuncionarioId != null) throw badRequest('Somente funcionários operacionais recebem um tipo de funcionário');
  if (isOperational(proximo)) await tipos.obter(atual.empresaId, tipoIdDoUsuario(proximo), { exigirAtivo: proximo.ativo === true });

  const authPatch = {};
  if (patch.nome !== undefined) authPatch.displayName = patch.nome;
  if (patch.ativo !== undefined) authPatch.disabled = !patch.ativo;
  await db.runTransaction(async tx => {
    const ref = usuarios().doc(uid), doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Usuário não encontrado');
    const next = { ...doc.data(), ...patch };
    await exigirDelegacaoUsuario(next.empresaId, solicitante, { nome, ativo, role, telefone, tipoFuncionarioId, camareiraAdmin }, { uid, ...doc.data() }, { tx });
    const vinculo = await tipos.prepararVinculo(tx, next.empresaId, next);
    tx.update(ref, { ...patch, camareiraAdmin: false, ...vinculo.campos, atualizadoEm: FieldValue.serverTimestamp() });
    vinculo.gravar();
  });
  // An invalid or concurrently disabled type must never enable an Auth account.
  if (patch.role !== undefined) await auth.setCustomUserClaims(uid, { role, empresaId: atual.empresaId });
  if (Object.keys(authPatch).length) await auth.updateUser(uid, authPatch);
  if (patch.role !== undefined || patch.ativo === false) await auth.revokeRefreshTokens(uid);
  return buscarUsuario(uid);
}
