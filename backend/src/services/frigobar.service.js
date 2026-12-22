import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, HttpError, notFound } from '../utils/httpError.js';
import { docToJson } from '../utils/serialize.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { servicoAlteraGovernanca } from './artax/reconciliation.js';

const grupos = [
  ['Bebidas alcoólicas', [['corona', 'Corona'], ['heineken', 'Heineken']]],
  ['Bebidas não alcoólicas', [['agua-com-gas', 'Água com gás'], ['agua-sem-gas', 'Água sem gás'], ['coca-normal', 'Coca normal'], ['coca-zero', 'Coca zero'], ['energetico', 'Energético'], ['guarana', 'Guaraná'], ['todinho', 'Todinho']]],
  ['Doces e guloseimas', [['bis', 'Chocolate Bis'], ['prestigio', 'Chocolate Prestígio'], ['halls', 'Halls'], ['trident', 'Trident']]],
  ['Lanches e salgadinhos', [['amendoim', 'Amendoim'], ['barra-de-cereal', 'Barra de cereal'], ['batata', 'Batata'], ['bauducco', 'Bauducco']]],
];
export const catalogoFrigobar = grupos.map(([nome, produtos]) => ({ nome, itens: produtos.map(([id, nome]) => ({ id, nome })) }));
const produtosPorId = new Map(catalogoFrigobar.flatMap(grupo => grupo.itens.map(item => [item.id, item.nome])));

export function normalizarReposicao(itens) {
  if (!Array.isArray(itens) || itens.length > produtosPorId.size) throw badRequest('Selecione os itens do frigobar.');
  const quantidades = new Map();
  for (const item of itens) {
    if (!produtosPorId.has(item?.id) || quantidades.has(item.id)
      || !Number.isInteger(item.quantidade) || item.quantidade < 1 || item.quantidade > 99) {
      throw badRequest('Informe uma quantidade de 1 a 99 para cada item do frigobar.');
    }
    quantidades.set(item.id, item.quantidade);
  }
  return [...produtosPorId].filter(([id]) => quantidades.has(id))
    .map(([id, nome]) => ({ id, nome, quantidade: quantidades.get(id) }));
}

const limpezaRef = (empresaId, id) => tenantCollection(empresaId, 'limpezas').doc(id);
const conflitoReposicao = () => new HttpError(409, 'A reposição foi alterada em outro aparelho. Abra a lista novamente para conferir.');

export async function registrarReposicao(empresaId, id, user, { itens, versao } = {}) {
  const lista = normalizarReposicao(itens);
  if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode registrar a reposição.');
  if (!Number.isSafeInteger(versao) || versao < 0) throw badRequest('Abra a lista novamente antes de salvar.');
  const ref = limpezaRef(empresaId, id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado.');
    const record = doc.data();
    if (record.camareiraId !== user.uid) throw forbidden('Este serviço está atribuído a outra camareira.');
    if (record.status !== 'em_andamento' || !servicoAlteraGovernanca(record)) throw badRequest('A reposição está disponível durante a limpeza ou a arrumação.');
    if (record.pausadaEm != null) throw badRequest('Retome o atendimento para registrar a reposição.');
    const anterior = record.reposicaoFrigobar;
    if (JSON.stringify(anterior?.itens ?? []) === JSON.stringify(lista)) return;
    if ((anterior?.versao ?? 0) !== versao) throw conflitoReposicao();
    tx.update(ref, { reposicaoFrigobar: { itens: lista, status: 'rascunho', versao: versao + 1,
      registradaPor: user.uid, registradaEm: FieldValue.serverTimestamp() } });
  });
  return docToJson(await ref.get()).reposicaoFrigobar ?? null;
}

export function prepararReposicaoParaConferencia(record, versao) {
  const reposicao = record.reposicaoFrigobar;
  if (versao !== undefined && (!Number.isSafeInteger(versao) || versao !== (reposicao?.versao ?? 0))) throw conflitoReposicao();
  return reposicao?.itens?.length ? { 'reposicaoFrigobar.status': 'pendente' } : {};
}

export async function listarReposicoesPendentes(empresaId) {
  const snap = await tenantCollection(empresaId, 'limpezas').where('reposicaoFrigobar.status', '==', 'pendente')
    .select('quartoNumero', 'servicoNome', 'camareiraNome', 'concluidoEm', 'reposicaoFrigobar').limit(101).get();
  const itens = snap.docs.slice(0, 100).map(docToJson)
    .sort((a, b) => String(a.concluidoEm).localeCompare(String(b.concluidoEm)));
  return { itens, parcial: snap.size > 100 };
}

export async function conferirReposicao(empresaId, id, user) {
  const ref = limpezaRef(empresaId, id);
  await db.runTransaction(async tx => {
    await exigirAbaGestao(empresaId, user, 'servicos', { tx });
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado.');
    const record = doc.data(), reposicao = record.reposicaoFrigobar;
    if (record.status !== 'concluida' || !reposicao?.itens?.length) throw badRequest('Este serviço não tem reposição concluída.');
    if (reposicao.status === 'conferida') return;
    if (reposicao.status !== 'pendente') throw badRequest('Esta reposição ainda não está disponível para conferência.');
    tx.update(ref, { 'reposicaoFrigobar.status': 'conferida', 'reposicaoFrigobar.conferidaPor': user.uid,
      'reposicaoFrigobar.conferidaEm': FieldValue.serverTimestamp() });
  });
  return docToJson(await ref.get()).reposicaoFrigobar;
}
