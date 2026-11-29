/**
 * Fluxo de limpeza:
 *   pendente  -> em_andamento -> concluida      (ou cancelada pelo gestor)
 *
 * Origem: "checkout" (reserva em check-out no Artax), "hospede" (QR Code),
 *         "manual" (gestor) ou "artax" (alguém marcou a unidade como suja no Artax).
 * Cada quarto tem no máximo uma limpeza ativa (quarto.limpezaAtivaId).
 *
 * Atribuição: RODÍZIO JUSTO entre as camareiras em turno (ver distribuicao.js).
 * Sem ninguém em turno, a limpeza fica na fila (camareiraId = null) e é distribuída
 * no próximo check-in. Não existe "dona" fixa do quarto.
 *
 * Artax: ao abrir → status dirty + ordem de serviço; ao concluir → fecha a ordem (unidade clean).
 */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { docToJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { badRequest, forbidden, notFound } from '../utils/httpError.js';
import { STATUS_APP } from './artax/adapter.js';
import { artaxAbrirLimpeza, artaxCriarOrdem, artaxConcluirLimpeza } from './integracao.service.js';
import { enviarWhatsApp, mensagemNovaLimpeza } from './notificacao.service.js';
import { valorDaLimpeza } from './financeiro.service.js';
import { obterConfig as obterConfigOperacao } from './operacao.service.js';
import { prepararEscolha, ajustarContagem, diaAtual, presencaCol } from './distribuicao.js';

export const STATUS = Object.freeze({
  PENDENTE: 'pendente',
  EM_ANDAMENTO: 'em_andamento',
  CONCLUIDA: 'concluida',
  CANCELADA: 'cancelada',
});
const ORIGENS = ['checkout', 'hospede', 'manual', 'artax'];
const OBS_ORIGEM = { checkout: 'Check-out', hospede: 'Solicitado pelo hóspede (QR Code)', manual: 'Solicitado pela governança' };

const limpezas = (empresaId) => tenantCollection(empresaId, 'limpezas');
const quartos = (empresaId) => tenantCollection(empresaId, 'quartos');

const camposAtribuicao = (camareira, dia, modo) => ({
  camareiraId: camareira?.uid || null,
  camareiraNome: camareira?.nome || null,
  atribuidaEm: camareira ? FieldValue.serverTimestamp() : null,
  distribuicaoDia: camareira ? dia : null,
  atribuicao: camareira ? modo : null,
});

async function avisar(camareira, quartoNumero, origem) {
  if (camareira?.telefone) {
    await enviarWhatsApp(camareira.telefone, mensagemNovaLimpeza({ nomeCamareira: camareira.nome, quarto: { numero: quartoNumero }, origem }));
  }
}

/**
 * Abre uma solicitação de limpeza para o quarto e já sorteia a camareira.
 * chaveUnica evita duplicar (ex.: "checkout_<reservaId>_<quarto>").
 * Retorna { limpeza, criada: boolean }.
 */
export async function solicitar(empresaId, { quartoId, origem, chaveUnica, observacao, solicitadoPor }) {
  if (!ORIGENS.includes(origem)) throw badRequest('origem inválida');
  const quartoRef = quartos(empresaId).doc(quartoId);
  const novaRef = chaveUnica ? limpezas(empresaId).doc(chaveUnica) : limpezas(empresaId).doc();

  const resultado = await db.runTransaction(async (tx) => {
    const quartoDoc = await tx.get(quartoRef);
    if (!quartoDoc.exists) throw notFound('Quarto não encontrado');
    const quarto = { id: quartoDoc.id, ...quartoDoc.data() };
    const existente = chaveUnica ? await tx.get(novaRef) : null;
    const escolha = await prepararEscolha(tx, empresaId);

    if (existente?.exists) return { id: existente.id, criada: false, quarto };
    if (quarto.limpezaAtivaId) return { id: quarto.limpezaAtivaId, criada: false, quarto };

    const camareira = escolha.escolher();
    tx.set(novaRef, {
      quartoId,
      quartoNumero: quarto.numero,
      quartoTipo: quarto.tipo || null,
      ...camposAtribuicao(camareira, escolha.dia, 'automatica'),
      origem,
      observacao: observacao || null,
      status: STATUS.PENDENTE,
      solicitadoPor: solicitadoPor || null,
      solicitadoEm: FieldValue.serverTimestamp(),
      iniciadoEm: null,
      concluidoEm: null,
      valor: null,
      pago: false,
      artaxOrdemData: null,
    });
    ajustarContagem(tx, empresaId, escolha.dia, camareira?.uid, 1);
    tx.update(quartoRef, { statusLimpeza: STATUS_APP.SUJO, limpezaAtivaId: novaRef.id });
    return { id: novaRef.id, criada: true, quarto, camareira };
  });

  if (resultado.criada) {
    const obs = [OBS_ORIGEM[origem], observacao].filter(Boolean).join(' — ');
    // No check-out (e quando já veio suja do Artax) a unidade já está dirty: só cria a ordem
    const artaxRes = ['checkout', 'artax'].includes(origem)
      ? await artaxCriarOrdem(empresaId, resultado.quarto, { obs })
      : await artaxAbrirLimpeza(empresaId, resultado.quarto, { obs });
    if (artaxRes.ordemStartDate) await novaRef.update({ artaxOrdemData: artaxRes.ordemStartDate });
    await avisar(resultado.camareira, resultado.quarto.numero, origem);
  }
  return { limpeza: await buscar(empresaId, resultado.id), criada: resultado.criada };
}

/**
 * Sorteia (de novo) a camareira de uma limpeza pendente.
 * - excluir: camareira que está saindo do turno (a limpeza dela vai para outra).
 * Retorna a camareira escolhida ou null (ficou na fila).
 */
export async function atribuirAutomaticamente(empresaId, limpezaId, { excluir } = {}) {
  const ref = limpezas(empresaId).doc(limpezaId);
  const r = await db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    const escolha = await prepararEscolha(tx, empresaId);
    if (!doc.exists) return null;
    const l = doc.data();
    if (l.status !== STATUS.PENDENTE) return null;
    if (excluir ? l.camareiraId !== excluir : l.camareiraId) return null; // alguém já mexeu

    const nova = escolha.escolher({ excluir });
    if (!nova && !l.camareiraId) return null; // continua na fila
    ajustarContagem(tx, empresaId, l.distribuicaoDia, l.camareiraId, -1);
    ajustarContagem(tx, empresaId, escolha.dia, nova?.uid, 1);
    tx.update(ref, camposAtribuicao(nova, escolha.dia, 'automatica'));
    return { nova, quartoNumero: l.quartoNumero, origem: l.origem };
  });
  if (r?.nova) await avisar(r.nova, r.quartoNumero, r.origem);
  return r?.nova || null;
}

/** Distribui as limpezas que estão na fila (sem camareira), das mais antigas para as mais novas. */
export async function distribuirFila(empresaId) {
  const snap = await limpezas(empresaId).where('status', '==', STATUS.PENDENTE).where('camareiraId', '==', null).get();
  const fila = snap.docs.map(docToJson).sort((a, b) => String(a.solicitadoEm).localeCompare(String(b.solicitadoEm)));
  let distribuidas = 0;
  for (const l of fila) {
    if (await atribuirAutomaticamente(empresaId, l.id)) distribuidas++;
    else break; // ninguém disponível
  }
  return distribuidas;
}

export async function buscar(empresaId, id) {
  const doc = await limpezas(empresaId).doc(id).get();
  if (!doc.exists) throw notFound('Limpeza não encontrada');
  return docToJson(doc);
}

function garantirAcesso(user, limpeza) {
  if (user.role === ROLES.CAMAREIRA && limpeza.camareiraId !== user.uid) {
    throw forbidden('Esta limpeza não está atribuída a você');
  }
}

async function transicionar(empresaId, id, user, { de, para, statusQuarto, extra, validar, aoGravar }) {
  const ref = limpezas(empresaId).doc(id);
  return db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const l = { id: doc.id, ...doc.data() };
    garantirAcesso(user, l);
    if (!de.includes(l.status)) throw badRequest(`Limpeza está "${l.status}"`);
    validar?.(l);

    const quartoRef = quartos(empresaId).doc(l.quartoId);
    const quartoDoc = await tx.get(quartoRef);
    const quarto = quartoDoc.exists ? { id: quartoDoc.id, ...quartoDoc.data() } : null;
    const patch = { status: para, ...(await extra?.(l, quarto)) };
    tx.update(ref, patch);
    aoGravar?.(tx, l);
    if (quarto) {
      tx.update(quartoRef, {
        statusLimpeza: statusQuarto,
        ...(para === STATUS.CONCLUIDA || para === STATUS.CANCELADA ? { limpezaAtivaId: null } : {}),
      });
    }
    return { limpeza: l, quarto };
  });
}

async function exigirTurno(empresaId, user) {
  if (user.role !== ROLES.CAMAREIRA) return;
  const p = await presencaCol(empresaId).doc(user.uid).get();
  if (!p.exists || !p.data().disponivel) throw badRequest('Faça o check-in do turno para começar a limpar');
}

export async function iniciar(empresaId, id, user) {
  garantirAcesso(user, await buscar(empresaId, id)); // 403 antes de qualquer outra regra
  await exigirTurno(empresaId, user);
  await transicionar(empresaId, id, user, {
    de: [STATUS.PENDENTE],
    para: STATUS.EM_ANDAMENTO,
    statusQuarto: STATUS_APP.EM_LIMPEZA,
    extra: () => ({ iniciadoEm: FieldValue.serverTimestamp() }),
  });
  return buscar(empresaId, id);
}

export async function concluir(empresaId, id, user, { observacao } = {}) {
  // Camareira precisa comprovar com fotos (o gestor pode concluir sem)
  const { minFotosConclusao } = await obterConfigOperacao(empresaId);
  const exigirFotos = user.role === ROLES.CAMAREIRA && minFotosConclusao > 0;

  const { limpeza, quarto } = await transicionar(empresaId, id, user, {
    validar: (l) => {
      const qtd = (l.fotos || []).length;
      if (exigirFotos && qtd < minFotosConclusao) {
        throw badRequest(`Tire pelo menos ${minFotosConclusao} foto(s) do quarto limpo antes de finalizar (tiradas: ${qtd})`);
      }
    },
    de: [STATUS.PENDENTE, STATUS.EM_ANDAMENTO],
    para: STATUS.CONCLUIDA,
    statusQuarto: STATUS_APP.LIMPO,
    extra: async (_l, q) => ({
      concluidoEm: FieldValue.serverTimestamp(),
      concluidoPor: user.uid,
      valor: await valorDaLimpeza(empresaId, q),
      ...(observacao ? { observacaoConclusao: observacao } : {}),
    }),
  });
  const r = await artaxConcluirLimpeza(empresaId, quarto, {
    startDate: limpeza.artaxOrdemData,
    obs: observacao || `Limpeza concluída${limpeza.camareiraNome ? ` por ${limpeza.camareiraNome}` : ''}`,
  });
  if (!r.enviado && quarto?.artaxId) {
    await limpezas(empresaId).doc(id).update({ artaxPendente: true, artaxErro: r.motivo });
  }
  return buscar(empresaId, id);
}

export async function cancelar(empresaId, id, user) {
  await transicionar(empresaId, id, user, {
    de: [STATUS.PENDENTE, STATUS.EM_ANDAMENTO],
    para: STATUS.CANCELADA,
    statusQuarto: STATUS_APP.LIMPO,
    extra: () => ({ canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid }),
    // limpeza cancelada não conta no rodízio
    aoGravar: (tx, l) => ajustarContagem(tx, empresaId, l.distribuicaoDia, l.camareiraId, -1),
  });
  return buscar(empresaId, id);
}

/** Gestor escolhe a camareira manualmente (ou devolve para a fila com null). */
export async function atribuir(empresaId, id, camareiraId) {
  let camareira = null;
  if (camareiraId) {
    const u = await db.collection('usuarios').doc(camareiraId).get();
    if (!u.exists || u.data().empresaId !== empresaId || u.data().role !== ROLES.CAMAREIRA || u.data().ativo === false) {
      throw badRequest('Camareira inválida');
    }
    camareira = { uid: u.id, ...u.data() };
  }
  const ref = limpezas(empresaId).doc(id);
  const l = await db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const atual = doc.data();
    if (atual.status !== STATUS.PENDENTE) throw badRequest('Só dá para trocar a camareira antes de a limpeza começar');
    const dia = diaAtual();
    ajustarContagem(tx, empresaId, atual.distribuicaoDia, atual.camareiraId, -1);
    ajustarContagem(tx, empresaId, dia, camareira?.uid, 1);
    tx.update(ref, camposAtribuicao(camareira, dia, 'manual'));
    return atual;
  });
  await avisar(camareira, l.quartoNumero, l.origem);
  return buscar(empresaId, id);
}

export async function marcarPagamento(empresaId, ids, pago) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Informe as limpezas');
  const batch = db.batch();
  for (const id of ids) {
    batch.update(limpezas(empresaId).doc(id), {
      pago: Boolean(pago),
      pagoEm: pago ? FieldValue.serverTimestamp() : null,
    });
  }
  await batch.commit();
  return { atualizadas: ids.length };
}

/** Limpezas abertas (pendente/em andamento), opcionalmente de uma camareira. */
export async function listarAtivas(empresaId, { camareiraId } = {}) {
  let q = limpezas(empresaId).where('status', 'in', [STATUS.PENDENTE, STATUS.EM_ANDAMENTO]);
  if (camareiraId) q = q.where('camareiraId', '==', camareiraId);
  const snap = await q.get();
  return snap.docs.map(docToJson).sort((a, b) => String(a.solicitadoEm).localeCompare(String(b.solicitadoEm)));
}

/** Histórico por período de solicitação (filtros extras em memória). */
export async function listar(empresaId, { de, ate, status, camareiraId, quartoId } = {}) {
  let q = limpezas(empresaId);
  if (de) q = q.where('solicitadoEm', '>=', inicioDoDia(de));
  if (ate) q = q.where('solicitadoEm', '<=', fimDoDia(ate));
  const snap = await q.orderBy('solicitadoEm', 'desc').limit(1000).get();
  return snap.docs
    .map(docToJson)
    .filter((l) => (!status || l.status === status)
      && (!camareiraId || l.camareiraId === camareiraId)
      && (!quartoId || l.quartoId === quartoId));
}
