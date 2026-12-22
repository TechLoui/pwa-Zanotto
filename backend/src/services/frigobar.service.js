import { randomUUID } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { badRequest, forbidden, HttpError, notFound } from '../utils/httpError.js';
import { docToJson } from '../utils/serialize.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { servicoAlteraGovernanca } from './artax/reconciliation.js';

const grupos = [
  ['alcoolicas', 'Bebidas alcoólicas', [['corona', 'Corona'], ['heineken', 'Heineken']]],
  ['nao-alcoolicas', 'Bebidas não alcoólicas', [['agua-com-gas', 'Água com gás'], ['agua-sem-gas', 'Água sem gás'], ['coca-normal', 'Coca normal'], ['coca-zero', 'Coca zero'], ['energetico', 'Energético'], ['guarana', 'Guaraná'], ['todinho', 'Todinho']]],
  ['doces', 'Doces e guloseimas', [['bis', 'Chocolate Bis'], ['prestigio', 'Chocolate Prestígio'], ['halls', 'Halls'], ['trident', 'Trident']]],
  ['lanches', 'Lanches e salgadinhos', [['amendoim', 'Amendoim'], ['barra-de-cereal', 'Barra de cereal'], ['batata', 'Batata'], ['bauducco', 'Bauducco']]],
];
const categorias = grupos.map(([id, nome]) => ({ id, nome }));
const padrao = grupos.flatMap(([categoriaId, , produtos]) => produtos.map(([id, nome]) => ({ id, nome, categoriaId, fotoId: id, ativo: true, versao: 0 })));
const fotos = padrao.map(({ id, nome }) => ({ id, nome }));
const fotosValidas = new Set(fotos.map(foto => foto.id));
const configRef = empresaId => tenantCollection(empresaId, 'config').doc('frigobar');

export const SERVICO_REPOSICAO_FRIGOBAR = 'reposicao-frigobar';
export const reposicaoFrigobarSolicitavel = { servicoId: SERVICO_REPOSICAO_FRIGOBAR, servicoNome: 'Reposição de frigobar', valorAplicado: 0 };
export const permiteRegistrarFrigobar = record => servicoAlteraGovernanca(record) || record?.servicoId === SERVICO_REPOSICAO_FRIGOBAR;

function produtosDoCatalogo(snapshot) {
  const customizados = new Map((snapshot.data()?.produtos || []).map(produto => [produto.id, produto]));
  return [...new Map([...padrao.map(produto => [produto.id, produto]), ...customizados]).values()];
}

export async function listarProdutosFrigobar(empresaId, { gestao = false } = {}) {
  const produtos = produtosDoCatalogo(await configRef(empresaId).get());
  if (gestao) return { produtos, categorias, fotos };
  return categorias.map(categoria => ({ nome: categoria.nome, itens: produtos
    .filter(produto => produto.ativo && produto.categoriaId === categoria.id)
    .map(({ id, nome, fotoId }) => ({ id, nome, fotoId })) })).filter(grupo => grupo.itens.length);
}

export async function salvarProdutoFrigobar(empresaId, user, input, id) {
  const { nome, categoriaId, fotoId = null, ativo, versao } = input;
  if (typeof nome !== 'string' || !nome.trim() || nome.trim().length > 80
    || !categorias.some(categoria => categoria.id === categoriaId) || (fotoId !== null && !fotosValidas.has(fotoId))
    || typeof ativo !== 'boolean' || (id && (!Number.isSafeInteger(versao) || versao < 0))) {
    throw badRequest('Confira o nome, a categoria e a disponibilidade do produto.');
  }
  const novoId = id || randomUUID();
  const ref = configRef(empresaId);
  return db.runTransaction(async tx => {
    await exigirAbaGestao(empresaId, user, 'servicos', { tx });
    const snapshot = await tx.get(ref), produtos = produtosDoCatalogo(snapshot);
    const anterior = produtos.find(produto => produto.id === novoId);
    if (id && !anterior) throw notFound('Produto não encontrado.');
    if (anterior && anterior.versao !== versao) throw new HttpError(409, 'Este produto foi editado. Atualize o catálogo e tente novamente.');
    if (!id && produtos.length >= 200) throw badRequest('O catálogo já tem 200 produtos cadastrados.');
    const nomeLimpo = nome.trim();
    if (ativo && produtos.some(produto => produto.id !== novoId && produto.ativo && produto.categoriaId === categoriaId
      && produto.nome.localeCompare(nomeLimpo, 'pt-BR', { sensitivity: 'base' }) === 0)) throw badRequest('Já existe um produto ativo com esse nome na categoria.');
    const produto = { id: novoId, nome: nomeLimpo, categoriaId, fotoId, ativo, versao: (anterior?.versao ?? 0) + 1 };
    const configurados = (snapshot.data()?.produtos || []).filter(item => item.id !== novoId);
    tx.set(ref, { produtos: [...configurados, produto], atualizadoEm: FieldValue.serverTimestamp(), atualizadoPor: user.uid });
    return produto;
  });
}

function normalizarReposicao(itens, produtos, anteriores) {
  const produtosPorId = new Map(produtos.filter(item => item.ativo).map(item => [item.id, item.nome]));
  for (const item of anteriores) produtosPorId.set(item.id, item.nome);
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
  if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode registrar a reposição.');
  if (!Number.isSafeInteger(versao) || versao < 0) throw badRequest('Abra a lista novamente antes de salvar.');
  const ref = limpezaRef(empresaId, id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Serviço não encontrado.');
    const record = doc.data();
    if (record.camareiraId !== user.uid) throw forbidden('Este serviço está atribuído a outra camareira.');
    if (record.status !== 'em_andamento' || !permiteRegistrarFrigobar(record)) throw badRequest('A reposição está disponível durante o atendimento no quarto.');
    if (record.pausadaEm != null) throw badRequest('Retome o atendimento para registrar a reposição.');
    const anterior = record.reposicaoFrigobar;
    const produtos = produtosDoCatalogo(await tx.get(configRef(empresaId)));
    const lista = normalizarReposicao(itens, produtos, anterior?.itens ?? []);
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

export async function concluirReposicaoDireta(tx, empresaId, record, user, { itens, versao }) {
  if (record.servicoId !== SERVICO_REPOSICAO_FRIGOBAR) throw badRequest('Este atendimento não é um pedido de frigobar.');
  if (user.role !== ROLES.CAMAREIRA || record.camareiraId !== user.uid) throw forbidden('Somente a camareira responsável pode registrar a reposição.');
  const anterior = record.reposicaoFrigobar;
  if (!Number.isSafeInteger(versao) || versao !== (anterior?.versao ?? 0)) throw conflitoReposicao();
  const produtos = produtosDoCatalogo(await tx.get(configRef(empresaId)));
  const lista = normalizarReposicao(itens, produtos, anterior?.itens ?? []);
  return { reposicaoFrigobar: { itens: lista, status: lista.length ? 'pendente' : 'sem-itens', versao: versao + 1,
    registradaPor: user.uid, registradaEm: FieldValue.serverTimestamp() } };
}

export function reposicaoDiretaJaConcluida(record, user, itens, versao) {
  const reposicao = record.reposicaoFrigobar;
  if (record.status !== 'concluida' || record.servicoId !== SERVICO_REPOSICAO_FRIGOBAR
    || user.role !== ROLES.CAMAREIRA || record.concluidoPor !== user.uid
    || !Number.isSafeInteger(versao) || reposicao?.versao !== versao + 1 || !Array.isArray(itens) || !Array.isArray(reposicao.itens)
    || itens.length !== reposicao.itens.length) return false;
  const quantidades = new Map(itens.map(item => [item?.id, item?.quantidade]));
  return reposicao.itens.every(item => quantidades.get(item.id) === item.quantidade);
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
