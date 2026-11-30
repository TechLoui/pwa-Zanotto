import { createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { badRequest, forbidden, notFound, HttpError } from '../utils/httpError.js';
import { ROLES } from '../config/roles.js';
import { TIPO_CAMAREIRA, tipoLegado, validarTipoFuncionario, validarTipoFuncionarioId, tipoIdDoUsuario, isOperational, comTipoFuncionario, normalizarGestao, funcaoDoTipo } from './tiposFuncionario.validation.js';

const collection = empresaId => tenantCollection(empresaId, 'tipos_funcionario');
const names = empresaId => tenantCollection(empresaId, 'tipos_funcionario_nomes');
const normalized = nome => nome.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
const nameKey = nome => createHash('sha256').update(normalized(nome)).digest('hex');
const dto = (id, data) => { const funcaoOperacional = funcaoDoTipo({ ...data, id }); return { id, nome: data.nome, ativo: data.ativo === true, sistema: id === TIPO_CAMAREIRA,
  funcaoOperacional, gestao: normalizarGestao(data.gestao), permissoes: { quartos: funcaoOperacional === 'camareira', servicoQuarto: funcaoOperacional === 'camareira' } }; };

export async function listar(empresaId) {
  const snapshot = await collection(empresaId).get(), rows = new Map([[TIPO_CAMAREIRA, tipoLegado()]]);
  snapshot.docs.forEach(doc => rows.set(doc.id, dto(doc.id, doc.data())));
  return [...rows.values()].sort((a, b) => Number(b.sistema) - Number(a.sistema) || a.nome.localeCompare(b.nome, 'pt-BR'));
}
export async function obter(empresaId, id, { tx, exigirAtivo = false } = {}) {
  validarTipoFuncionarioId(id);
  const ref = collection(empresaId).doc(id), doc = await (tx ? tx.get(ref) : ref.get());
  const tipo = doc.exists ? dto(id, doc.data()) : id === TIPO_CAMAREIRA ? tipoLegado() : null;
  if (!tipo || (exigirAtivo && !tipo.ativo)) throw badRequest('Tipo de funcionário indisponível nesta propriedade');
  return tipo;
}
export async function criar(empresaId, input, user) {
  const dados = validarTipoFuncionario(input), ref = collection(empresaId).doc(), key = nameKey(dados.nome);
  if (normalized(dados.nome) === normalized('Camareira')) throw new HttpError(409, 'Já existe um tipo de funcionário com este nome');
  await db.runTransaction(async tx => {
    const name = await tx.get(names(empresaId).doc(key));
    if (name.exists) throw new HttpError(409, 'Já existe um tipo de funcionário com este nome');
    tx.create(ref, { ...dados, criadoPor: user.uid, criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() });
    tx.create(names(empresaId).doc(key), { tipoId: ref.id });
  });
  return obter(empresaId, ref.id);
}
export async function atualizar(empresaId, id, input) {
  validarTipoFuncionarioId(id);
  const patch = validarTipoFuncionario(input, { parcial: true, sistema: id === TIPO_CAMAREIRA }), ref = collection(empresaId).doc(id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref), before = doc.exists ? dto(id, doc.data()) : id === TIPO_CAMAREIRA ? tipoLegado() : null;
    if (!before) throw notFound('Tipo de funcionário não encontrado');
    const after = { ...before, ...patch }, oldKey = nameKey(before.nome), newKey = nameKey(after.nome);
    if (id !== TIPO_CAMAREIRA && normalized(after.nome) === normalized('Camareira')) throw new HttpError(409, 'Já existe um tipo de funcionário com este nome');
    const name = await tx.get(names(empresaId).doc(newKey));
    if (name.exists && name.data().tipoId !== id) throw new HttpError(409, 'Já existe um tipo de funcionário com este nome');
    if (after.ativo === false) {
      const profiles = await tx.get(db.collection('usuarios').where('empresaId', '==', empresaId));
      if (profiles.docs.some(profile => profile.data().ativo === true && isOperational(profile.data()) && tipoIdDoUsuario(profile.data()) === id)) {
        throw new HttpError(409, 'Reatribua ou desative os funcionários ativos deste tipo antes de desativá-lo');
      }
    }
    if (oldKey !== newKey) tx.delete(names(empresaId).doc(oldKey));
    tx.set(names(empresaId).doc(newKey), { tipoId: id });
    tx.set(ref, { ...after, atualizadoEm: FieldValue.serverTimestamp(), vinculosRevisao: FieldValue.increment(1) }, { merge: true });
  });
  return obter(empresaId, id);
}

/** Every active binding writes the same type document, fencing deactivation races. */
export async function prepararVinculo(tx, empresaId, usuario) {
  if (!isOperational(usuario)) return { campos: { tipoFuncionarioId: null, tipoFuncionarioNome: null }, gravar() {} };
  const id = tipoIdDoUsuario(usuario), tipo = await obter(empresaId, id, { tx, exigirAtivo: usuario.ativo === true });
  return { campos: { tipoFuncionarioId: id, tipoFuncionarioNome: tipo.nome }, gravar() {
    tx.set(collection(empresaId).doc(id), { ...tipo, atualizadoEm: FieldValue.serverTimestamp(), vinculosRevisao: FieldValue.increment(1) }, { merge: true });
  } };
}
export async function anexarTipos(empresaId, rows) {
  const catalog = new Map((await listar(empresaId)).map(tipo => [tipo.id, tipo]));
  return rows.map(usuario => comTipoFuncionario(usuario, catalog.get(tipoIdDoUsuario(usuario))));
}
export async function anexarTipo(usuario) {
  if (!isOperational(usuario)) return comTipoFuncionario(usuario, null);
  let tipo;
  try { tipo = await obter(usuario.empresaId, tipoIdDoUsuario(usuario)); }
  catch (error) { if (error.status !== 400) throw error; }
  return comTipoFuncionario(usuario, tipo);
}
export async function exigirPermissaoOperacional(empresaId, uid, permissao, { tx } = {}) {
  const ref = db.collection('usuarios').doc(uid), doc = await (tx ? tx.get(ref) : ref.get()), user = doc.data();
  if (!doc.exists || user.empresaId !== empresaId || user.ativo !== true || !isOperational(user)) throw forbidden('Funcionário indisponível nesta propriedade');
  const tipo = await obter(empresaId, tipoIdDoUsuario(user), { tx, exigirAtivo: true });
  if (permissao && tipo.permissoes[permissao] !== true) throw forbidden('Seu tipo de funcionário não possui acesso a este atendimento');
  return { ...comTipoFuncionario(user, tipo), uid };
}
