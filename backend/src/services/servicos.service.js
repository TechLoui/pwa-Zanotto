import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { docToJson } from '../utils/serialize.js';
import { badRequest, notFound } from '../utils/httpError.js';
import { NOMES_PADRAO, SERVICO_PADRAO, validarServicoId, validarServico, validarTempoMinimo, validarRegraPrecificacao, servicoSintetico, snapshotServico } from './servicos.validation.js';
import { exigirAbaGestao } from './operationalManagement.service.js';

const colecao = empresaId => tenantCollection(empresaId, 'servicos');
const financeiroRef = empresaId => tenantCollection(empresaId, 'config').doc('financeiro');

/** Defaults são projeções em memória: consultar nunca cria documentos. */
export async function listar(empresaId, { publico = false } = {}) {
  const [docs, financeiro] = await Promise.all([colecao(empresaId).get(), financeiroRef(empresaId).get()]);
  const itens = docs.docs.map(doc => ({ ...docToJson(doc), sintetico: false }));
  for (const id of Object.keys(NOMES_PADRAO)) {
    if (!itens.some(item => item.id === id)) itens.push(servicoSintetico(id, financeiro.data() || {}));
  }
  itens.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  return publico ? itens.filter(item => item.ativo !== false && item.liberadoHospede === true).map(({ id, nome, descricao }) => ({ id, nome, descricao }))
    : itens.map(item => ({ ...item, liberadoHospede: item.liberadoHospede === true, tempoMinimoMin: item.tempoMinimoMin === undefined ? 0 : validarTempoMinimo(item.tempoMinimoMin) }));
}

export async function criar(empresaId, dados, user) {
  const campos = validarServico(dados);
  const ref = dados.id ? colecao(empresaId).doc(validarServicoId(dados.id)) : colecao(empresaId).doc();
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'configuracoes', { tx });
    if ((await tx.get(ref)).exists) throw badRequest('Serviço já cadastrado');
    tx.create(ref, { ...campos, criadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() });
  });
  return { ...docToJson(await ref.get()), sintetico: false };
}

export async function atualizar(empresaId, id, dados, user) {
  validarServicoId(id);
  const campos = validarServico(dados, { parcial: true });
  const ref = colecao(empresaId).doc(id);
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'configuracoes', { tx });
    const doc = await tx.get(ref);
    if (!doc.exists && !Object.hasOwn(NOMES_PADRAO, id)) throw notFound('Serviço não encontrado');
    let base = {};
    if (!doc.exists) {
      const financeiro = await tx.get(financeiroRef(empresaId));
      const { id: _id, sintetico: _sintetico, ...sintetico } = servicoSintetico(id, financeiro.data() || {});
      base = { ...sintetico, criadoEm: FieldValue.serverTimestamp() };
    }
    // Maps de categorias são substituídos inteiros, permitindo remover preços antigos.
    const registro = { ...(doc.data() || {}), ...base, ...campos, atualizadoEm: FieldValue.serverTimestamp() };
    validarRegraPrecificacao(registro);
    tx.set(ref, registro);
  });
  return { ...docToJson(await ref.get()), sintetico: false };
}

/** Leia dentro da transação da execução para fixar um preço coerente ao abrir. */
export async function resolverSnapshot(empresaId, id = SERVICO_PADRAO, quarto, tx, { permitirInativo = false, exigirLiberadoHospede = false } = {}) {
  validarServicoId(id);
  const ref = colecao(empresaId).doc(id);
  const ler = ref => tx ? tx.get(ref) : ref.get();
  const doc = await ler(ref);
  let servico;
  if (doc.exists) servico = { ...doc.data(), id };
  else if (Object.hasOwn(NOMES_PADRAO, id)) {
    const financeiro = id === SERVICO_PADRAO ? await ler(financeiroRef(empresaId)) : null;
    servico = servicoSintetico(id, financeiro?.data() || {});
  } else throw notFound('Serviço não encontrado');
  if (servico.ativo === false && !permitirInativo) throw badRequest('Serviço inativo');
  if (exigirLiberadoHospede && servico.liberadoHospede !== true) throw badRequest('Serviço indisponível para hóspedes');
  return snapshotServico(servico, quarto);
}

/** Freeze the current duration rule only when execution actually starts. */
export async function resolverTempoMinimo(empresaId, id = SERVICO_PADRAO, tx) {
  validarServicoId(id);
  const ref = colecao(empresaId).doc(id), doc = await (tx ? tx.get(ref) : ref.get());
  if (!doc.exists && !Object.hasOwn(NOMES_PADRAO, id)) throw notFound('Serviço não encontrado');
  const value = doc.data()?.tempoMinimoMin;
  return value === undefined ? 0 : validarTempoMinimo(value);
}
