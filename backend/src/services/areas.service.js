import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { docToJson } from '../utils/serialize.js';
import { notFound, HttpError } from '../utils/httpError.js';
import { validarArea, validarId, chaveNome } from './demandas.validation.js';
import { exigirAbaGestao } from './operationalManagement.service.js';

const areas = empresaId => tenantCollection(empresaId, 'areas');
// An atomic name reservation avoids duplicate areas, including concurrent submissions.
const nomes = empresaId => tenantCollection(empresaId, 'areas_nomes');

export async function listar(empresaId) {
  const docs = await areas(empresaId).get();
  return docs.docs.map(doc => ({ ...docToJson(doc), valor: 0 })).sort((a,b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}
export async function criar(empresaId, input, user) {
  const dados = validarArea(input), chave = chaveNome(dados.nome), ref = areas(empresaId).doc();
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'demandas', { tx });
    const reserva = await tx.get(nomes(empresaId).doc(chave));
    if (dados.ativo && reserva.exists) throw new HttpError(409, 'Já existe uma área ativa com este nome');
    tx.create(ref, { ...dados, valor: 0, criadoPor: user.uid, criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() });
    if (dados.ativo) tx.set(nomes(empresaId).doc(chave), { areaId: ref.id });
  });
  return { ...docToJson(await ref.get()), valor: 0 };
}
export async function atualizar(empresaId, id, input, user) {
  validarId(id, 'Área');
  const patch = validarArea(input, { parcial: true }), ref = areas(empresaId).doc(id);
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'demandas', { tx });
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Área não encontrada');
    const antes = doc.data(), depois = { ...antes, ...patch }, velha = chaveNome(antes.nome), nova = chaveNome(depois.nome);
    const [oldName, newName] = await Promise.all([tx.get(nomes(empresaId).doc(velha)), tx.get(nomes(empresaId).doc(nova))]);
    if (depois.ativo && newName.exists && newName.data().areaId !== id) throw new HttpError(409, 'Já existe uma área ativa com este nome');
    if ((velha !== nova || !depois.ativo) && oldName.exists && oldName.data().areaId === id) tx.delete(nomes(empresaId).doc(velha));
    if (depois.ativo) tx.set(nomes(empresaId).doc(nova), { areaId: id });
    tx.update(ref, { ...patch, valor: 0, atualizadoEm: FieldValue.serverTimestamp() });
  });
  return { ...docToJson(await ref.get()), valor: 0 };
}
