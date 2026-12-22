/**
 * Fluxo de limpeza:
 *   pendente  -> em_andamento -> concluida      (ou cancelada pelo gestor)
 *
 * Origem: "checkout" (reserva em check-out no Artax), "hospede" (QR Code),
 *         "manual" (gestor) ou "artax" (alguém marcou a unidade como suja no Artax).
 * Cada quarto tem no máximo uma limpeza ativa (quarto.limpezaAtivaId).
 *
 * Atribuição: a primeira camareira que assume a demanda fica responsável.
 * Não há turno nem rodízio. A gestão também pode direcionar a demanda a uma camareira.
 *
 * Artax: Limpeza e Arrumação concluem como clean.
 * Outros serviços preservam o estado remoto e registram apenas o atendimento local.
 */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { ROLES } from '../config/roles.js';
import { docToJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { badRequest, forbidden, notFound, HttpError } from '../utils/httpError.js';
import { STATUS_APP, agoraArtax } from './artax/adapter.js';
import { artaxAbrirLimpeza, artaxCriarOrdem, artaxConcluirLimpeza, artaxMarcarSujo } from './integracao.service.js';
import { enviarMensagemModelo } from './notificacao.service.js';
import { contextoServicoAtribuido } from './whatsapp/contextos.js';
import { env } from '../config/env.js';
import { valorDaLimpeza } from './financeiro.service.js';
import { obterConfig as obterConfigOperacao } from './operacao.service.js';
import { createRoomQueue, reconciliationAction, servicoAlteraGovernanca, capturarEstadoAnteriorServico, estadoQuartoPreservado } from './artax/reconciliation.js';
import { resolverSnapshot, resolverTempoMinimo } from './servicos.service.js';
import { normalizarServicoLimpeza } from './servicos.validation.js';
import { camposInicioComTempo, camposPausa, comRelogioExecucao, exigirTempoParaConcluir } from './tempoExecucao.js';
import { concluirReposicaoDireta, prepararReposicaoParaConferencia, reposicaoDiretaJaConcluida, SERVICO_REPOSICAO_FRIGOBAR } from './frigobar.service.js';
import { prepararInicioExecucao, prepararFimExecucao, prepararFocoTrabalho, prepararEntradaFila } from './execucaoAtiva.service.js';
import { solicitarCancelamento as registrarPedidoCancelamento, recusarCancelamento as registrarRecusaCancelamento, encerrarPedidoCancelamento, prepararCancelamentoDireto } from './cancelamento.service.js';
import { abrirEspera, preservarEspera, confirmarCheckoutEspera } from './esperaLimpeza.js';
import { exigirPermissaoOperacional, anexarTipos } from './tiposFuncionario.service.js';
import { exigirGestaoOperacional, exigirAbaGestao } from './operationalManagement.service.js';
import { validarSolicitacaoDirecionada, solicitanteLimitado, SERVICOS_SOLICITAVEIS } from './solicitacoes.validation.js';
import { refreshSharedOccupancy, ocupacaoFonteValida } from './ocupacaoArtax.service.js';
import { limpezaExigeQuartoLivre, exigirLimpezaLivre, exigirQuartoSemRestricao, restricaoLimpezaDoQuarto } from './limpezaOcupacao.js';
import { prepararAvisoCancelamento } from './cancelamentosDirecionados.service.js';
import { retornoArrumacao, idRetornoArrumacao, arrumacaoPendente, idAtendimentoPedido } from './retornoArrumacao.js';
import { validarConclusaoGerencial } from './conclusaoGerencial.js';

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
const queueArtaxRoom = createRoomQueue();

async function atualizarOcupacaoDaLimpeza(empresaId, quartoId, servico, quartoObservado) {
  if (!servicoAlteraGovernanca(servico)) return;
  const quarto = quartoObservado || (await quartos(empresaId).doc(quartoId).get()).data();
  if (!restricaoLimpezaDoQuarto(quarto) && limpezaExigeQuartoLivre(quarto, servico)) await refreshSharedOccupancy(empresaId);
}

async function exigirOcupacaoLivre(tx, empresaId, quarto, servico) {
  exigirQuartoSemRestricao(quarto);
  if (!limpezaExigeQuartoLivre(quarto, servico)) return;
  const [snapshot, empresa, source] = await tx.getAll(tenantCollection(empresaId, 'config').doc('ocupacao_atual'),
    db.collection('empresas').doc(empresaId), tenantCollection(empresaId, 'integracoes').doc('artax'));
  const proof = ocupacaoFonteValida(snapshot.data(), empresa.data(), source.data()) ? snapshot.data() : null;
  exigirLimpezaLivre(quarto, servico, proof);
}

/** Preview the current rule for pending work; only iniciar() freezes its duration. */
async function comTempoPrevisto(empresaId, itens) {
  const tempos = new Map();
  return Promise.all(itens.map(async item => {
    if (item.status !== STATUS.PENDENTE) return item;
    const servicoId = item.servicoId || 'limpeza';
    if (servicoId === SERVICO_REPOSICAO_FRIGOBAR) return { ...item, tempoMinimoMin: 0 };
    if (!tempos.has(servicoId)) tempos.set(servicoId, resolverTempoMinimo(empresaId, servicoId).catch(error => {
      if ([400, 404].includes(error.status)) return null;
      throw error;
    }));
    return { ...item, tempoMinimoMin: await tempos.get(servicoId) };
  }));
}

/**
 * Outbox: a intenção é gravada na transação antes da chamada externa. Se o
 * processo cair ou o Artax falhar, a rotina retenta o estado atual do quarto.
 */
export function sincronizarLimpezaArtax(empresaId, limpezaId, quartoId) {
  return queueArtaxRoom(`${empresaId}:${quartoId}`, async () => {
    const ref = limpezas(empresaId).doc(limpezaId);
    const [doc, quartoDoc] = await Promise.all([ref.get(), quartos(empresaId).doc(quartoId).get()]);
    if (!doc.exists) return { enviado: false, ignorada: true };
    const limpeza = { id: doc.id, ...doc.data() };
    const quarto = quartoDoc.exists ? { id: quartoDoc.id, ...quartoDoc.data() } : null;
    const action = reconciliationAction(limpeza, quarto);
    if (action === 'none') return { enviado: false, ignorada: true };
    let result;
    if (action === 'skip') result = { enviado: true, suplantada: true };
    else if (action === 'dirty') result = await artaxMarcarSujo(empresaId, quarto);
    else if (action === 'close') result = await artaxConcluirLimpeza(empresaId, quarto, {
      startDate: limpeza.artaxOrdemData,
      obs: limpeza.observacaoConclusao || `${limpeza.servicoNome || 'Limpeza'} ${limpeza.status}${limpeza.camareiraNome ? ` por ${limpeza.camareiraNome}` : ''}`,
    });
    else {
      const obs = [limpeza.servicoNome, OBS_ORIGEM[limpeza.origem], limpeza.observacao].filter(Boolean).join(' — ');
      // Fixe a data ANTES da chamada. Mesmo um timeout após criar a ordem
      // pode ser reconciliado no dia seguinte sem abrir outra ordem/data.
      const startDate = limpeza.artaxOrdemData || agoraArtax().data;
      if (!limpeza.artaxOrdemData) await ref.update({ artaxOrdemData: startDate });
      result = await (action === 'create' ? artaxCriarOrdem : artaxAbrirLimpeza)(empresaId, quarto, { obs, startDate });
    }
    // A limpeza pode ter sido concluída/cancelada durante a chamada. Nesse
    // caso, preserve a intenção mais nova para o próximo envio da fila.
    await db.runTransaction(async tx => {
      const atual = await tx.get(ref);
      if (!atual.exists || (atual.data().artaxVersao || 0) !== (limpeza.artaxVersao || 0)) return;
      const quartoRef = quartos(empresaId).doc(quartoId);
      const quartoAtual = await tx.get(quartoRef);
      tx.update(ref, {
        artaxPendente: !result.enviado,
        artaxErro: result.enviado ? null : result.motivo || 'Falha de integração',
        artaxTentativas: FieldValue.increment(1),
        artaxTentativaEm: FieldValue.serverTimestamp(),
        ...(result.ordemStartDate ? { artaxOrdemData: result.ordemStartDate } : {}),
        ...(result.suplantada ? { artaxSuplantada: true } : {}),
      });
      if (result.enviado && quartoAtual.exists) {
        const patch = {};
        if (!result.suplantada) {
          patch.limpezaRevisao = FieldValue.increment(1);
          patch.statusArtax = action === 'close' ? 'clean' : 'dirty';
          // A response from an older in-flight GET must not replace this acknowledged baseline.
          patch.statusArtaxObservadoEm = FieldValue.serverTimestamp();
          if (quartoAtual.data().statusArtaxDuranteServico?.limpezaId === limpezaId) patch.statusArtaxDuranteServico = null;
        }
        if (quartoAtual.data().artaxPendenteLimpezaId === limpezaId) patch.artaxPendenteLimpezaId = null;
        if (Object.keys(patch).length) tx.update(quartoRef, patch);
      }
    });
    return result;
  });
}

/** No máximo dez efeitos por ciclo; todos os quartos pendentes ficam protegidos. */
export async function reconciliarPendenciasArtax(empresaId) {
  const snapshot = await limpezas(empresaId).where('artaxPendente', '==', true).get();
  const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }))
    .sort((a, b) => (a.artaxTentativaEm?.toMillis?.() || 0) - (b.artaxTentativaEm?.toMillis?.() || 0));
  let reconciliadas = 0;
  for (const limpeza of docs.slice(0, 10)) {
    const result = await sincronizarLimpezaArtax(empresaId, limpeza.id, limpeza.quartoId);
    if (result.enviado) reconciliadas++;
  }
  return { reconciliadas, quartosBloqueados: new Set(docs.map(limpeza => limpeza.quartoId)) };
}

const camposAtribuicao = (camareira, modo) => ({
  camareiraId: camareira?.uid || null,
  camareiraNome: camareira?.nome || null,
  atribuidaEm: camareira ? FieldValue.serverTimestamp() : null,
  distribuicaoDia: null,
  atribuicao: camareira ? modo : null,
});

async function avisar(empresaId, limpezaId, camareira, limpeza) {
  if (camareira?.telefone) {
    await enviarMensagemModelo(empresaId, camareira.telefone, 'servico_atribuido', contextoServicoAtribuido({
      nomeCamareira: camareira.nome, quarto: { numero: limpeza.quartoNumero }, origem: limpeza.origem,
      servicoNome: normalizarServicoLimpeza(limpeza).servicoNome, observacao: limpeza.observacao, limpezaId,
    }, env.publicAppUrl));
  }
}

/**
 * Abre uma solicitação de limpeza sem atribuição automática.
 * Uma camareira indicada pela gestão recebe a demanda na fila, sem iniciar a execução.
 * chaveUnica evita duplicar (ex.: "checkout_<reservaId>_<quarto>").
 * Retorna { limpeza, criada: boolean }.
 */
export async function solicitar(empresaId, { quartoId, origem, chaveUnica, observacao, solicitadoPor, revisaoObservada, servicoId, camareiraId, gestaoOperacionalPor }, opcoes = {}) {
  if (!ORIGENS.includes(origem)) throw badRequest('origem inválida');
  if (typeof quartoId !== 'string' || !quartoId || quartoId.length > 128 || quartoId.includes('/') || ['.', '..'].includes(quartoId)) throw badRequest('Quarto inválido');
  if (camareiraId != null && camareiraId !== '' && (typeof camareiraId !== 'string' || camareiraId.length > 128 || camareiraId.includes('/') || ['.', '..'].includes(camareiraId))) throw badRequest('Camareira inválida');
  if (camareiraId && origem !== 'manual') throw badRequest('O direcionamento deve ser feito pela gestão');
  const quartoRef = quartos(empresaId).doc(quartoId);
  const novaRef = chaveUnica ? limpezas(empresaId).doc(chaveUnica) : limpezas(empresaId).doc();
  const observedRoom = await quartoRef.get(), observed = observedRoom.data();
  // Discarded remote revisions and automatic duplicate work need no new PMS
  // read. Automatic work is checked against current proof in the tx; a live
  // management request records its own authorization there instead.
  const staleRemote = origem === 'artax' && (revisaoObservada === undefined
    || (observed?.limpezaRevisao || 0) !== revisaoObservada || observed?.artaxPendenteLimpezaId);
  if (observedRoom.exists && !staleRemote && !(origem === 'manual' && gestaoOperacionalPor) && (origem === 'manual' || !observed.limpezaAtivaId)) {
    await atualizarOcupacaoDaLimpeza(empresaId, quartoId, { servicoId }, observed);
  }

  const resultado = await db.runTransaction(async (tx) => {
    let solicitante = null;
    if (gestaoOperacionalPor) {
      const actor = await exigirGestaoOperacional(empresaId, gestaoOperacionalPor, { tx, aba: ['quartos', 'demandas', 'solicitacoes'] });
      validarSolicitacaoDirecionada(actor, { origem, servicoId, camareiraId });
      solicitante = actor;
    }
    const quartoDoc = await tx.get(quartoRef);
    if (!quartoDoc.exists) throw notFound('Quarto não encontrado');
    const quarto = { id: quartoDoc.id, ...quartoDoc.data() };
    const existente = chaveUnica ? await tx.get(novaRef) : null;

    const redirecionamento = opcoes.prepararRedirecionamento ? await opcoes.prepararRedirecionamento(tx, novaRef.id) : null;
    if (redirecionamento && Boolean(existente?.exists) !== redirecionamento.reutilizada) throw new HttpError(409, 'O vínculo desta solicitação foi alterado. Atualize os avisos.');

    if (existente?.exists) return { id: existente.id, criada: false, quarto };
    if (restricaoLimpezaDoQuarto(quarto) && ['checkout', 'artax'].includes(origem)) {
      return { criada: false, ignorada: 'quarto com restrição de limpeza' };
    }
    exigirQuartoSemRestricao(quarto);
    if (quarto.limpezaAtivaId) {
      if (redirecionamento) throw new HttpError(409, 'Este quarto já tem outro atendimento. Revise a solicitação antes de redirecionar.');
      if (origem === 'manual') {
        const activeDoc = await tx.get(limpezas(empresaId).doc(quarto.limpezaAtivaId));
        const active = activeDoc.data();
        if (activeDoc.exists && servicoId && (active.servicoId || 'limpeza') !== servicoId) throw new HttpError(409,
          `Este quarto já tem uma solicitação de ${active.servicoNome || ((active.servicoId || 'limpeza') === 'limpeza' ? 'Limpeza' : 'outro serviço')}. A gestão precisa revisar o serviço existente antes de abrir outro.`,
          { codigo: 'SERVICO_QUARTO_JA_SOLICITADO', limpezaId: activeDoc.id, servicoId: active.servicoId || 'limpeza' });
        if (activeDoc.exists && active.status === STATUS.PENDENTE) await exigirOcupacaoLivre(tx, empresaId, quarto, active);
      }
      if (origem === 'checkout' && quarto.statusLimpeza === STATUS_APP.SUJO) {
        const activeRef = limpezas(empresaId).doc(quarto.limpezaAtivaId), activeDoc = await tx.get(activeRef), active = activeDoc.data();
        if (activeDoc.exists && active.quartoId === quartoId && active.status === STATUS.PENDENTE
          && active.origem !== 'hospede' && (active.servicoId || 'limpeza') === 'limpeza') {
          const esperaLimpeza = confirmarCheckoutEspera(quarto, active);
          tx.update(quartoRef, { esperaLimpeza }); tx.update(activeRef, { esperaLimpeza });
        }
      }
      return { id: quarto.limpezaAtivaId, criada: false, quarto };
    }
    // O teste precisa estar na MESMA transação que cria a limpeza: uma
    // conclusão concorrente faz o Firestore repetir esta leitura/revalidação.
    if (origem === 'artax' && (revisaoObservada === undefined
      || (quarto.limpezaRevisao || 0) !== revisaoObservada || quarto.artaxPendenteLimpezaId)) {
      return { criada: false, ignorada: 'observação Artax anterior à última alteração local' };
    }

    const camareira = camareiraId ? await exigirPermissaoOperacional(empresaId, camareiraId, 'quartos', { tx }) : null;
    const snapshotServico = await resolverSnapshot(empresaId, servicoId, quarto, tx, {
      // Uma alteração no catálogo não pode interromper check-outs automáticos.
      permitirInativo: !servicoId && ['checkout', 'artax'].includes(origem),
    });
    const servico = { ...snapshotServico, ...(origem === 'manual' && solicitante ? {
      autorizadaDuranteHospedagem: true,
    } : {}) };
    const autor = solicitante?.uid || solicitadoPor || null;
    await exigirOcupacaoLivre(tx, empresaId, quarto, { ...servico, origem, solicitadoPor: autor });
    const gravarFila = await prepararEntradaFila(tx, empresaId, camareira?.uid, { tipo: 'limpeza', id: novaRef.id });
    const governanca = servicoAlteraGovernanca(servico), anterior = capturarEstadoAnteriorServico(quarto);
    const statusPreservado = estadoQuartoPreservado(quarto, anterior);
    const esperaLimpeza = governanca ? abrirEspera(quarto, origem) : statusPreservado === STATUS_APP.LIMPO ? null : preservarEspera(quarto);
    tx.set(novaRef, {
      quartoId,
      quartoNumero: quarto.numero,
      quartoTipo: quarto.tipo || null,
      ...servico,
      ...anterior,
      ...camposAtribuicao(camareira, 'manual'),
      origem,
      esperaLimpeza,
      observacao: observacao || null,
      status: STATUS.PENDENTE,
      solicitadoPor: autor,
      solicitadoEm: FieldValue.serverTimestamp(),
      iniciadoEm: null,
      concluidoEm: null,
      valor: null,
      pago: false,
      artaxOrdemData: null,
      artaxPendente: governanca && Boolean(quarto.artaxId),
      artaxVersao: governanca ? 1 : 0,
      artaxTentativas: 0,
    });
    tx.update(quartoRef, {
      statusLimpeza: governanca ? STATUS_APP.SUJO : statusPreservado, limpezaAtivaId: novaRef.id,
      esperaLimpeza,
      limpezaRevisao: FieldValue.increment(1),
      artaxPendenteLimpezaId: governanca ? quarto.artaxId ? novaRef.id : null : quarto.artaxPendenteLimpezaId || null,
    });
    gravarFila();
    redirecionamento?.gravar();
    return { id: novaRef.id, criada: true, quarto, servico, camareira };
  });

  if (resultado.ignorada) return { limpeza: null, criada: false, ignorada: resultado.ignorada };
  if (resultado.criada) {
    if (servicoAlteraGovernanca(resultado.servico)) await sincronizarLimpezaArtax(empresaId, resultado.id, quartoId);
    if (resultado.camareira) await avisar(empresaId, resultado.id, resultado.camareira, {
      quartoNumero: resultado.quarto.numero, ...resultado.servico, origem, observacao,
    });
  }
  return { limpeza: await buscar(empresaId, resultado.id), criada: resultado.criada };
}

/** One scoped read per source; availability never queries the PMS or sends messages. */
export async function listarResponsaveis(empresaId) {
  const [profiles, cleanings, demands] = await Promise.all([
    db.collection('usuarios').where('empresaId', '==', empresaId).get(),
    limpezas(empresaId).where('status', 'in', [STATUS.PENDENTE, STATUS.EM_ANDAMENTO]).get(),
    tenantCollection(empresaId, 'demandas').where('status', 'in', [STATUS.PENDENTE, STATUS.EM_ANDAMENTO]).get(),
  ]);
  const work = [
    ...cleanings.docs.map(doc => ({ ...doc.data(), tipo: 'limpeza', id: doc.id })),
    ...demands.docs.map(doc => ({ ...doc.data(), tipo: 'demanda', id: doc.id })),
  ];
  const typed = await anexarTipos(empresaId, profiles.docs.map(doc => ({ uid: doc.id, ...doc.data() })));
  const itens = typed.filter(user => user.role === ROLES.CAMAREIRA && user.ativo === true && user.permissoesOperacionais?.quartos === true).map(user => {
    const owned = work.filter(item => item.camareiraId === user.uid);
    const running = owned.filter(item => item.status === STATUS.EM_ANDAMENTO)
      .sort((a, b) => (a.iniciadoEm?.toMillis?.() || 0) - (b.iniciadoEm?.toMillis?.() || 0) || a.id.localeCompare(b.id))[0];
    return { uid: user.uid, nome: user.nome || 'Camareira', status: running ? 'em_atendimento' : 'livre',
      pendentes: owned.filter(item => item.status === STATUS.PENDENTE).length,
      emAtendimento: running ? { tipo: running.tipo, id: running.id,
        servicoNome: running.servicoNome || running.titulo || 'Limpeza',
        local: running.tipo === 'limpeza' ? running.quartoNumero || null : running.local || running.areaNome || null } : null };
  }).sort((a, b) => Number(a.status !== 'livre') - Number(b.status !== 'livre') || a.nome.localeCompare(b.nome, 'pt-BR'));
  return { itens, atualizadoEm: new Date().toISOString() };
}

/** First claimant wins, in the same transaction as the room's active pointer. */
export async function assumir(empresaId, quartoId, user) {
  if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente camareiras podem assumir demandas');
  if (typeof quartoId !== 'string' || !quartoId || quartoId.length > 128 || quartoId.includes('/') || ['.', '..'].includes(quartoId)) throw badRequest('Quarto inválido');
  const quartoRef = quartos(empresaId).doc(quartoId), novaRef = limpezas(empresaId).doc();
  // The shared source is refreshed outside the transaction; the proof is read
  // again inside it so no stale client can claim an occupied suite.
  const before = await quartoRef.get();
  const active = before.data()?.limpezaAtivaId
    ? await limpezas(empresaId).doc(before.data().limpezaAtivaId).get() : null;
  if (active?.data()?.status !== STATUS.EM_ANDAMENTO) {
    await atualizarOcupacaoDaLimpeza(empresaId, quartoId, active?.data(), before.data());
  }
  const result = await db.runTransaction(async tx => {
    const [quartoDoc, profile] = await Promise.all([tx.get(quartoRef), tx.get(db.collection('usuarios').doc(user.uid))]);
    const camareira = profile.data();
    if (!profile.exists || camareira.empresaId !== empresaId || camareira.role !== ROLES.CAMAREIRA || camareira.ativo === false) throw forbidden('Camareira indisponível');
    if (!quartoDoc.exists || quartoDoc.data().ativo === false) throw notFound('Quarto indisponível');
    const quarto = { id: quartoDoc.id, ...quartoDoc.data() };
    if (quarto.limpezaAtivaId) {
      const ref = limpezas(empresaId).doc(quarto.limpezaAtivaId), doc = await tx.get(ref), atual = doc.data();
      if (!doc.exists || atual.quartoId !== quartoId || ![STATUS.PENDENTE, STATUS.EM_ANDAMENTO].includes(atual.status)) throw new HttpError(409, 'A demanda deste quarto foi alterada. Atualize o mapa.');
      if (atual.status === STATUS.PENDENTE) await exigirOcupacaoLivre(tx, empresaId, quarto, atual);
      if (atual.camareiraId === user.uid) {
        const gravarFoco = await prepararFocoTrabalho(tx, empresaId, user.uid, { tipo: 'limpeza', id: ref.id, status: atual.status });
        gravarFoco();
        return { id: ref.id, criada: false, assumida: false };
      }
      await exigirPermissaoOperacional(empresaId, user.uid, 'quartos', { tx });
      if (atual.camareiraId || atual.status !== STATUS.PENDENTE) throw new HttpError(409, 'Outra camareira já assumiu esta demanda');
      const gravarFoco = await prepararFocoTrabalho(tx, empresaId, user.uid, { tipo: 'limpeza', id: ref.id, status: atual.status });
      tx.update(ref, camposAtribuicao({ uid: user.uid, nome: camareira.nome }, 'aceite'));
      gravarFoco();
      return { id: ref.id, criada: false, assumida: true };
    }
    await exigirPermissaoOperacional(empresaId, user.uid, 'quartos', { tx });
    if (quarto.statusLimpeza !== STATUS_APP.SUJO) throw badRequest('Este quarto não tem demanda de limpeza disponível');
    const servico = await resolverSnapshot(empresaId, 'limpeza', quarto, tx, { permitirInativo: true });
    await exigirOcupacaoLivre(tx, empresaId, quarto, servico);
    const gravarFoco = await prepararFocoTrabalho(tx, empresaId, user.uid, { tipo: 'limpeza', id: novaRef.id, status: STATUS.PENDENTE });
    const esperaLimpeza = preservarEspera(quarto);
    tx.create(novaRef, {
      quartoId, quartoNumero: quarto.numero, quartoTipo: quarto.tipo || null, ...servico,
      ...capturarEstadoAnteriorServico(quarto),
      ...camposAtribuicao({ uid: user.uid, nome: camareira.nome }, 'aceite'),
      origem: 'manual', observacao: null, status: STATUS.PENDENTE,
      esperaLimpeza,
      solicitadoPor: user.uid, solicitadoEm: FieldValue.serverTimestamp(), iniciadoEm: null,
      concluidoEm: null, valor: null, pago: false, artaxOrdemData: null,
      // Reserving a dirty room is local. Opening governance waits for iniciar().
      artaxPendente: false, artaxVersao: 0, artaxTentativas: 0,
    });
    tx.update(quartoRef, { limpezaAtivaId: novaRef.id, limpezaRevisao: FieldValue.increment(1), esperaLimpeza });
    gravarFoco();
    return { id: novaRef.id, criada: true, assumida: true };
  });
  return { limpeza: await buscar(empresaId, result.id), criada: result.criada, assumida: result.assumida };
}

/** Deactivation releases ordinary pending work; guest requests keep their first owner. */
export async function liberarPendentesDaCamareira(empresaId, uid) {
  const snapshot = await limpezas(empresaId).where('status', '==', STATUS.PENDENTE).where('camareiraId', '==', uid).get();
  let liberadas = 0;
  for (const doc of snapshot.docs) {
    const released = await db.runTransaction(async tx => {
      const current = await tx.get(doc.ref);
      if (!current.exists || current.data().status !== STATUS.PENDENTE || current.data().camareiraId !== uid || current.data().pedidoQuartoId) return false;
      tx.update(doc.ref, camposAtribuicao(null)); return true;
    });
    if (released) liberadas++;
  }
  return liberadas;
}

export async function buscar(empresaId, id) {
  const doc = await limpezas(empresaId).doc(id).get();
  if (!doc.exists) throw notFound('Limpeza não encontrada');
  const [limpeza] = await comTempoPrevisto(empresaId, [comRelogioExecucao(normalizarServicoLimpeza(docToJson(doc)))]);
  return limpeza;
}

function garantirAcesso(user, limpeza) {
  if (user.role === ROLES.CAMAREIRA && limpeza.camareiraId !== user.uid) {
    throw forbidden('Esta limpeza não está atribuída a você');
  }
}

function validarAgendaPedido(pedido, user) {
  if (user.role !== ROLES.CAMAREIRA || pedido.camareiraId !== user.uid) throw forbidden('Este pedido está atribuído a outra camareira');
  if (pedido.status !== 'aceito') throw badRequest('O pedido precisa estar aceito antes de iniciar');
  const now = Date.now();
  if (!pedido.agendadoPara?.toMillis || pedido.agendadoPara.toMillis() > now) throw badRequest('Aguarde o horário agendado para iniciar');
  if (!pedido.expiraEm?.toMillis || pedido.expiraEm.toMillis() <= now) throw badRequest('A hospedagem deste pedido não está mais válida');
}

const pedidoSomentePreparado = limpeza => Boolean(limpeza.pedidoQuartoId && limpeza.status === STATUS.PENDENTE
  && limpeza.artaxVersao === 0 && !limpeza.iniciadoEm);

async function transicionar(empresaId, id, user, { de, para, statusQuarto, extra, validar, aoGravar, autorizar, reutilizar }) {
  const ref = limpezas(empresaId).doc(id);
  return db.runTransaction(async (tx) => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const l = { id: doc.id, ...doc.data() };
    if (autorizar) await autorizar(l, tx); else garantirAcesso(user, l);
    if (reutilizar?.(l)) return { limpeza: l, quarto: null, reutilizada: true };
    if (!de.includes(l.status)) throw badRequest(`Limpeza está "${l.status}"`);
    if (para === STATUS.EM_ANDAMENTO && user.role === ROLES.CAMAREIRA) await exigirPermissaoOperacional(empresaId, user.uid, l.pedidoQuartoId ? 'servicoQuarto' : 'quartos', { tx });
    validar?.(l);

    const quartoRef = quartos(empresaId).doc(l.quartoId);
    const quartoDoc = await tx.get(quartoRef);
    const quarto = quartoDoc.exists ? { id: quartoDoc.id, ...quartoDoc.data() } : null;
    if (para === STATUS.EM_ANDAMENTO) {
      if (!quarto || quarto.ativo === false) throw notFound('Quarto indisponível');
      await exigirOcupacaoLivre(tx, empresaId, quarto, l);
    }
    const pedidoRef = l.pedidoQuartoId ? tenantCollection(empresaId, 'pedidos_quarto').doc(l.pedidoQuartoId) : null;
    const pedidoDoc = pedidoRef ? await tx.get(pedidoRef) : null;
    if (para === STATUS.EM_ANDAMENTO && pedidoRef) {
      if (!pedidoDoc.exists) throw notFound('Pedido não encontrado');
      const pedido = pedidoDoc.data();
      validarAgendaPedido(pedido, user);
      if (pedido.limpezaId !== id || pedido.quartoId !== l.quartoId || pedido.camareiraId !== l.camareiraId
        || !quarto || quarto.ativo === false || quarto.limpezaAtivaId !== id) throw badRequest('O vínculo deste pedido foi alterado. Atualize a tela.');
      const profile = await tx.get(db.collection('usuarios').doc(user.uid)), u = profile.data();
      if (!profile.exists || u.empresaId !== empresaId || u.role !== ROLES.CAMAREIRA || u.ativo === false) throw forbidden('Camareira indisponível');
    }
    const patch = { status: para, ...(await extra?.(l, quarto, tx)) };
    if (para === STATUS.EM_ANDAMENTO) Object.assign(patch, capturarEstadoAnteriorServico(quarto, l));
    const inicio = para === STATUS.EM_ANDAMENTO
      ? await prepararInicioExecucao(tx, empresaId, l.camareiraId, { tipo: 'limpeza', id }) : null;
    const gravarFim = [STATUS.CONCLUIDA, STATUS.CANCELADA].includes(para)
      ? await prepararFimExecucao(tx, empresaId, l.camareiraId, { tipo: 'limpeza', id }, l.execucaoRevisao) : null;
    if (inicio?.revisao != null) patch.execucaoRevisao = inicio.revisao;
    if ([STATUS.CONCLUIDA, STATUS.CANCELADA].includes(para)) {
      Object.assign(patch, encerrarPedidoCancelamento(l, user, para === STATUS.CANCELADA ? 'aprovado' : 'resolvido'));
    }
    tx.update(ref, patch);
    inicio?.gravar();
    gravarFim?.();
    if (pedidoDoc?.exists && para === STATUS.EM_ANDAMENTO) {
      tx.update(pedidoRef, { status: 'em_atendimento', iniciadoEm: patch.iniciadoEm,
        filaAgendadoPara: null, filaCamareiraId: null, proximoLembreteEm: null, proximaExpiracaoEm: null,
        lembreteStatus: pedidoDoc.data().lembreteStatus === 'enviado' ? 'enviado' : 'cancelado' });
    }
    if (pedidoDoc?.exists && pedidoDoc.data().limpezaId === id && [STATUS.CONCLUIDA, STATUS.CANCELADA].includes(para)) {
      tx.update(pedidoRef, {
        status: para === STATUS.CONCLUIDA ? 'concluido' : 'cancelado',
        [para === STATUS.CONCLUIDA ? 'concluidoEm' : 'canceladoEm']: FieldValue.serverTimestamp(),
        proximoLembreteEm: null,
        proximaExpiracaoEm: null,
        filaAgendadoPara: null, filaCamareiraId: null,
        lembreteStatus: pedidoDoc.data().lembreteStatus === 'enviado' ? 'enviado' : 'cancelado',
      });
    }
    aoGravar?.(tx, l);
    if (quarto) {
      const cancelarPreparacao = para === STATUS.CANCELADA && pedidoSomentePreparado(l);
      const terminal = [STATUS.CONCLUIDA, STATUS.CANCELADA].includes(para), governanca = servicoAlteraGovernanca(l);
      const preservado = cancelarPreparacao ? { ...l, ...capturarEstadoAnteriorServico(quarto, l) } : l;
      const estadoFinal = cancelarPreparacao || terminal && !governanca ? estadoQuartoPreservado(quarto, preservado) : statusQuarto;
      const liberarQuarto = terminal && quarto.limpezaAtivaId === l.id;
      const pointerAnterior = quarto.artaxPendenteLimpezaId === l.id ? null : quarto.artaxPendenteLimpezaId || null;
      tx.update(quartoRef, {
        statusLimpeza: estadoFinal,
        ...(liberarQuarto ? { esperaLimpeza: estadoFinal === STATUS_APP.LIMPO ? null : preservarEspera(quarto, l) } : {}),
        limpezaRevisao: FieldValue.increment(1),
        ...(para === STATUS.EM_ANDAMENTO && patch.artaxPendente ? { artaxPendenteLimpezaId: l.id } : {}),
        ...(para === STATUS.EM_ANDAMENTO && !governanca && quarto.artaxPendenteLimpezaId === l.id ? { artaxPendenteLimpezaId: null } : {}),
        ...(liberarQuarto ? { limpezaAtivaId: null } : {}),
        ...(terminal ? { artaxPendenteLimpezaId: governanca && patch.artaxPendente && !cancelarPreparacao
          ? quarto.artaxId ? l.id : null : pointerAnterior } : {}),
        ...(terminal && quarto.statusArtaxDuranteServico?.limpezaId === l.id ? { statusArtaxDuranteServico: null } : {}),
      });
    }
    return { limpeza: l, quarto };
  });
}

/** Select a guest request for details, without beginning work or opening PMS governance. */
export async function prepararPedidoQuarto(empresaId, pedidoId, user) {
  if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode preparar este pedido');
  const pedidoRef = tenantCollection(empresaId, 'pedidos_quarto').doc(pedidoId);
  const before = await pedidoRef.get();
  if (before.exists && before.data().status !== 'em_atendimento') await atualizarOcupacaoDaLimpeza(empresaId, before.data().quartoId, before.data());
  const limpezaId = await db.runTransaction(async tx => {
    const pedidoDoc = await tx.get(pedidoRef);
    if (!pedidoDoc.exists) throw notFound('Pedido não encontrado');
    const limpezaRef = limpezas(empresaId).doc(idAtendimentoPedido(pedidoId, pedidoDoc.data()));
    const existente = await tx.get(limpezaRef);
    const pedido = pedidoDoc.data();
    if (pedido.camareiraId !== user.uid) throw forbidden('Este pedido está atribuído a outra camareira');
    if (pedido.status === 'em_atendimento' && existente.exists && pedido.limpezaId === limpezaRef.id) return limpezaRef.id;
    await exigirPermissaoOperacional(empresaId, user.uid, 'servicoQuarto', { tx });
    validarAgendaPedido(pedido, user);
    const quartoRef = quartos(empresaId).doc(pedido.quartoId);
    const [quartoDoc, profile] = await Promise.all([tx.get(quartoRef), tx.get(db.collection('usuarios').doc(user.uid))]);
    const quarto = { id: quartoDoc.id, ...quartoDoc.data() }, camareira = profile.data();
    if (!quartoDoc.exists || quarto.ativo === false) throw notFound('Quarto indisponível');
    if (!profile.exists || camareira.empresaId !== empresaId || camareira.role !== ROLES.CAMAREIRA || camareira.ativo === false) throw forbidden('Camareira indisponível');
    await exigirOcupacaoLivre(tx, empresaId, quarto, pedido);
    if (existente.exists && (pedido.limpezaId !== limpezaRef.id || existente.data().status !== STATUS.PENDENTE
      || existente.data().camareiraId !== user.uid || existente.data().quartoId !== pedido.quartoId)) throw badRequest('Este pedido já possui uma execução registrada');
    if (quarto.limpezaAtivaId && quarto.limpezaAtivaId !== limpezaRef.id) throw badRequest('O quarto já tem outro serviço em execução');
    if (!existente.exists && pedido.limpezaId) throw badRequest('O vínculo deste pedido foi alterado. Atualize a tela.');
    const gravarFoco = await prepararFocoTrabalho(tx, empresaId, user.uid, { tipo: 'limpeza', id: limpezaRef.id, status: STATUS.PENDENTE });
    if (!existente.exists) {
      tx.create(limpezaRef, {
        quartoId: pedido.quartoId, quartoNumero: quarto.numero, quartoTipo: quarto.tipo || null,
        servicoId: pedido.servicoId, servicoNome: pedido.servicoNome, valorAplicado: pedido.valorAplicado,
        ...capturarEstadoAnteriorServico(quarto),
        ...camposAtribuicao({ uid: user.uid, nome: camareira.nome }, 'aceite_hospede'),
        pedidoQuartoId: pedidoId, agendadoPara: pedido.agendadoPara, origem: 'hospede', observacao: pedido.observacao || null,
        status: STATUS.PENDENTE, solicitadoPor: 'hospede', solicitadoEm: pedido.solicitadoEm,
        iniciadoEm: null, concluidoEm: null, valor: null, pago: false, artaxOrdemData: null,
        artaxPendente: false, artaxVersao: 0, artaxTentativas: 0,
      });
      tx.update(quartoRef, { limpezaAtivaId: limpezaRef.id, limpezaRevisao: FieldValue.increment(1) });
      tx.update(pedidoRef, { limpezaId: limpezaRef.id });
    }
    gravarFoco();
    return limpezaRef.id;
  });
  return buscar(empresaId, limpezaId);
}

/** At the scheduled time only: the first guest claimant remains responsible. */
export async function iniciarPedidoQuarto(empresaId, pedidoId, user, { limpezaEsperadaId } = {}) {
  if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode iniciar este pedido');
  const pedidoRef = tenantCollection(empresaId, 'pedidos_quarto').doc(pedidoId);
  const before = await pedidoRef.get();
  if (before.exists && before.data().status !== 'em_atendimento') await atualizarOcupacaoDaLimpeza(empresaId, before.data().quartoId, before.data());
  const result = await db.runTransaction(async tx => {
    const pedidoDoc = await tx.get(pedidoRef);
    if (!pedidoDoc.exists) throw notFound('Pedido não encontrado');
    const pedido = pedidoDoc.data();
    const limpezaRef = limpezas(empresaId).doc(idAtendimentoPedido(pedidoId, pedido));
    if (limpezaEsperadaId !== undefined && (limpezaEsperadaId !== limpezaRef.id || pedido.limpezaId !== limpezaEsperadaId)) {
      throw new HttpError(409, 'O vínculo deste pedido foi alterado. Atualize a tela.');
    }
    if (pedido.camareiraId !== user.uid) throw forbidden('Este pedido está atribuído a outra camareira');
    const existente = await tx.get(limpezaRef);
    if (pedido.status === 'em_atendimento' && existente.exists && pedido.limpezaId === limpezaRef.id) return { criada: false, quartoId: pedido.quartoId, id: limpezaRef.id };
    await exigirPermissaoOperacional(empresaId, user.uid, 'servicoQuarto', { tx });
    validarAgendaPedido(pedido, user);
    const quartoRef = quartos(empresaId).doc(pedido.quartoId);
    const [quartoDoc, usuarioDoc] = await Promise.all([
      tx.get(quartoRef), tx.get(db.collection('usuarios').doc(user.uid)),
    ]);
    const q = { id: quartoDoc.id, ...quartoDoc.data() }, u = usuarioDoc.data();
    if (!quartoDoc.exists || q.ativo === false) throw notFound('Quarto indisponível');
    if (!usuarioDoc.exists || u.empresaId !== empresaId || u.role !== ROLES.CAMAREIRA || u.ativo === false) throw forbidden('Camareira indisponível');
    await exigirOcupacaoLivre(tx, empresaId, q, pedido);
    const preparada = existente.exists && pedido.limpezaId === limpezaRef.id && existente.data().status === STATUS.PENDENTE
      && existente.data().camareiraId === user.uid && existente.data().quartoId === pedido.quartoId;
    if (q.limpezaAtivaId && (!preparada || q.limpezaAtivaId !== limpezaRef.id)) throw badRequest('O quarto já tem outro serviço em execução');
    if (existente.exists && !preparada) throw badRequest('Este pedido já possui uma execução registrada');
    const timing = camposInicioComTempo(pedido.servicoId === SERVICO_REPOSICAO_FRIGOBAR
      ? 0 : await resolverTempoMinimo(empresaId, pedido.servicoId || 'limpeza', tx));
    const execucao = await prepararInicioExecucao(tx, empresaId, user.uid, { tipo: 'limpeza', id: limpezaRef.id });
    const governanca = servicoAlteraGovernanca(pedido), anterior = capturarEstadoAnteriorServico(q, preparada ? existente.data() : {});
    const registro = {
      quartoId: pedido.quartoId, quartoNumero: q.numero, quartoTipo: q.tipo || null,
      servicoId: pedido.servicoId, servicoNome: pedido.servicoNome, valorAplicado: pedido.valorAplicado,
      ...anterior,
      ...camposAtribuicao({ uid: user.uid, nome: u.nome }, 'aceite_hospede'),
      pedidoQuartoId: pedidoId, agendadoPara: pedido.agendadoPara,
      origem: 'hospede', observacao: pedido.observacao || null, status: STATUS.EM_ANDAMENTO, execucaoRevisao: execucao.revisao,
      solicitadoPor: 'hospede', solicitadoEm: pedido.solicitadoEm, ...timing,
      concluidoEm: null, valor: null, pago: false, artaxOrdemData: null,
      artaxPendente: governanca && Boolean(q.artaxId), artaxVersao: 1, artaxTentativas: 0,
    };
    if (preparada) tx.update(limpezaRef, { status: STATUS.EM_ANDAMENTO, ...timing, execucaoRevisao: execucao.revisao,
      ...anterior, artaxPendente: governanca && Boolean(q.artaxId), artaxVersao: 1 });
    else tx.create(limpezaRef, registro);
    tx.update(quartoRef, { statusLimpeza: STATUS_APP.EM_LIMPEZA, limpezaAtivaId: limpezaRef.id,
      limpezaRevisao: FieldValue.increment(1), artaxPendenteLimpezaId: governanca ? q.artaxId ? limpezaRef.id : null
        : q.artaxPendenteLimpezaId === limpezaRef.id ? null : q.artaxPendenteLimpezaId || null });
    tx.update(pedidoRef, { status: 'em_atendimento', limpezaId: limpezaRef.id, iniciadoEm: timing.iniciadoEm,
      filaAgendadoPara: null, filaCamareiraId: null,
      proximoLembreteEm: null, proximaExpiracaoEm: null, lembreteStatus: pedido.lembreteStatus === 'enviado' ? 'enviado' : 'cancelado' });
    execucao.gravar();
    return { criada: true, quartoId: pedido.quartoId, governanca, id: limpezaRef.id };
  });
  if (result.criada && result.governanca) await sincronizarLimpezaArtax(empresaId, result.id, result.quartoId);
  return buscar(empresaId, result.id);
}

export async function iniciar(empresaId, id, user) {
  const before = await buscar(empresaId, id);
  garantirAcesso(user, before); // 403 antes de qualquer outra regra
  await atualizarOcupacaoDaLimpeza(empresaId, before.quartoId, before);
  const { limpeza, quarto } = await transicionar(empresaId, id, user, {
    de: [STATUS.PENDENTE],
    para: STATUS.EM_ANDAMENTO,
    statusQuarto: STATUS_APP.EM_LIMPEZA,
    extra: async (l, q, tx) => ({ ...camposInicioComTempo(await resolverTempoMinimo(empresaId, l.servicoId || 'limpeza', tx)),
      ...(!servicoAlteraGovernanca(l) ? { artaxPendente: false } : l.artaxVersao === 0 ? { artaxPendente: Boolean(q?.artaxId), artaxVersao: 1 } : {}) }),
  });
  if (servicoAlteraGovernanca(limpeza) && limpeza.artaxVersao === 0 && quarto?.artaxId) await sincronizarLimpezaArtax(empresaId, id, limpeza.quartoId);
  return buscar(empresaId, id);
}

export async function alterarPausa(empresaId, id, user, { pausada } = {}) {
  if (typeof pausada !== 'boolean') throw badRequest('Informe se deseja pausar ou retomar o serviço.');
  const ref = limpezas(empresaId).doc(id);
  await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const limpeza = doc.data();
    garantirAcesso(user, limpeza);
    if (user.role !== ROLES.CAMAREIRA) throw forbidden('Somente a camareira responsável pode pausar o serviço.');
    if (limpeza.status !== STATUS.EM_ANDAMENTO || !servicoAlteraGovernanca(limpeza)) throw badRequest('A pausa está disponível para limpezas e arrumações em andamento.');
    // Preserve the active execution guard and room assignment throughout the pause.
    if (Boolean(limpeza.pausadaEm) !== pausada) tx.update(ref, { ...camposPausa(limpeza, pausada), pausaVersao: FieldValue.increment(1) });
  });
  return buscar(empresaId, id);
}

export async function concluir(empresaId, id, user, { observacao, reposicaoVersao, itensReposicao } = {}) {
  // Camareira precisa comprovar com fotos (o gestor pode concluir sem)
  const { minFotosConclusao } = await obterConfigOperacao(empresaId);
  const exigirFotos = user.role === ROLES.CAMAREIRA && minFotosConclusao > 0;

  const { limpeza } = await transicionar(empresaId, id, user, {
    reutilizar: record => reposicaoDiretaJaConcluida(record, user, itensReposicao, reposicaoVersao),
    validar: (l) => {
      exigirTempoParaConcluir(l);
      const qtd = (l.fotos || []).length;
      if (exigirFotos && l.servicoId !== SERVICO_REPOSICAO_FRIGOBAR && qtd < minFotosConclusao) {
        throw badRequest(`Tire pelo menos ${minFotosConclusao} foto(s) do serviço antes de finalizar (tiradas: ${qtd})`);
      }
    },
    de: [STATUS.EM_ANDAMENTO],
    para: STATUS.CONCLUIDA,
    statusQuarto: STATUS_APP.LIMPO,
    extra: async (l, q, tx) => ({
      concluidoEm: FieldValue.serverTimestamp(),
      concluidoPor: user.uid,
      // Novas execuções preservam o preço da abertura. As antigas mantêm o cálculo legado.
      valor: l.valorAplicado ?? await valorDaLimpeza(empresaId, q),
      artaxPendente: servicoAlteraGovernanca(l) && Boolean(q?.artaxId),
      artaxVersao: FieldValue.increment(1),
      ...(itensReposicao === undefined ? prepararReposicaoParaConferencia(l, reposicaoVersao)
        : await concluirReposicaoDireta(tx, empresaId, l, user, { itens: itensReposicao, versao: reposicaoVersao })),
      ...(observacao ? { observacaoConclusao: observacao } : {}),
    }),
  });
  if (servicoAlteraGovernanca(limpeza)) await sincronizarLimpezaArtax(empresaId, id, limpeza.quartoId);
  return buscar(empresaId, id);
}

/** Management attests work already done, without fabricating a timer or payment. */
export async function concluirPelaGestao(empresaId, id, user, { camareiraIdEsperada } = {}) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw badRequest('Serviço inválido');
  if (typeof camareiraIdEsperada !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(camareiraIdEsperada)) throw badRequest('Confira a camareira responsável');
  const { limpeza } = await transicionar(empresaId, id, user, {
    autorizar: async (record, tx) => {
      await exigirAbaGestao(empresaId, user, ['quartos', 'demandas', 'solicitacoes', 'servicos'], { tx });
      validarConclusaoGerencial(record, camareiraIdEsperada);
    },
    // Concurrent retries acknowledge the same completion without changing its ledger entry.
    reutilizar: record => record.status === STATUS.CONCLUIDA,
    de: [STATUS.PENDENTE, STATUS.EM_ANDAMENTO], para: STATUS.CONCLUIDA, statusQuarto: STATUS_APP.LIMPO,
    extra: async (record, room, tx) => {
      if (!room || room.ativo === false || room.limpezaAtivaId !== id) throw new HttpError(409, 'O atendimento ativo do quarto mudou. Atualize a tela.');
      await exigirPermissaoOperacional(empresaId, record.camareiraId, 'quartos', { tx });
      return { concluidoEm: FieldValue.serverTimestamp(), concluidoPor: user.uid, conclusaoModo: 'gestao',
        valor: record.valorAplicado ?? await valorDaLimpeza(empresaId, room),
        artaxPendente: Boolean(room.artaxId), artaxVersao: FieldValue.increment(1),
        ...prepararReposicaoParaConferencia(record) };
    },
  });
  await sincronizarLimpezaArtax(empresaId, id, limpeza.quartoId);
  return buscar(empresaId, id);
}

export async function cancelar(empresaId, id, user, { motivo } = {}) {
  if (user.role === ROLES.CAMAREIRA) return cancelarPelaResponsavel(empresaId, id, user, motivo);
  const { limpeza } = await transicionar(empresaId, id, user, {
    de: [STATUS.PENDENTE, STATUS.EM_ANDAMENTO],
    para: STATUS.CANCELADA,
    statusQuarto: STATUS_APP.SUJO,
    extra: (l, q) => ({
      canceladoEm: FieldValue.serverTimestamp(), canceladoPor: user.uid,
      ...(typeof motivo === 'string' && motivo.trim() ? { motivoCancelamento: motivo.trim().slice(0,1000) } : {}),
      artaxPendente: servicoAlteraGovernanca(l) && !pedidoSomentePreparado(l) && Boolean(q?.artaxId), artaxVersao: pedidoSomentePreparado(l) ? 0 : FieldValue.increment(1),
    }),
  });
  if (servicoAlteraGovernanca(limpeza)) await sincronizarLimpezaArtax(empresaId, id, limpeza.quartoId);
  return buscar(empresaId, id);
}

async function cancelarPelaResponsavel(empresaId, id, user, motivo) {
  if (typeof id !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw badRequest('Serviço inválido');
  const ref = limpezas(empresaId).doc(id);
  const resultado = await db.runTransaction(async tx => {
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const atual = { id: doc.id, ...doc.data() };
    const patch = await prepararCancelamentoDireto(tx, empresaId, 'limpezas', id, user, atual, motivo);
    if (atual.status === STATUS.CANCELADA) return { reutilizada: true };
    if (![STATUS.PENDENTE, STATUS.EM_ANDAMENTO].includes(atual.status)) throw badRequest('Este serviço já foi encerrado');
    const quartoRef = quartos(empresaId).doc(atual.quartoId), quartoDoc = await tx.get(quartoRef);
    const quarto = quartoDoc.exists ? { id: quartoDoc.id, ...quartoDoc.data() } : null;
    const pedidoRef = atual.pedidoQuartoId ? tenantCollection(empresaId, 'pedidos_quarto').doc(atual.pedidoQuartoId) : null;
    const pedidoDoc = pedidoRef ? await tx.get(pedidoRef) : null;
    const retorno = quarto?.ativo !== false && quarto?.limpezaAtivaId === id
      ? retornoArrumacao(atual, user, pedidoDoc?.data()) : null;
    const retornoRef = retorno === 'fila' ? limpezas(empresaId).doc(idRetornoArrumacao(id)) : null;
    const retornoDoc = retornoRef ? await tx.get(retornoRef) : null;
    if (retornoDoc?.exists) throw new HttpError(409, 'Esta arrumação já voltou à fila. Atualize a tela.');
    const gravarAviso = await prepararAvisoCancelamento(tx, empresaId, 'limpeza', id, atual, user, patch.motivoCancelamento);
    const gravarFim = await prepararFimExecucao(tx, empresaId, atual.camareiraId, { tipo: 'limpeza', id }, atual.execucaoRevisao);
    const pertenceAoQuarto = quarto?.limpezaAtivaId === id;
    const soPreparada = pedidoSomentePreparado(atual);
    const governanca = servicoAlteraGovernanca(atual);
    const precisaSincronizar = Boolean(governanca && pertenceAoQuarto && quarto.artaxId && !soPreparada);
    tx.update(ref, { ...patch, status: STATUS.CANCELADA, atualizadoEm: FieldValue.serverTimestamp(),
      ...(retorno ? { solicitacaoRetornada: true, retornoPendenteId: retornoRef?.id || atual.pedidoQuartoId } : {}),
      artaxPendente: precisaSincronizar, artaxVersao: FieldValue.increment(1) });
    if (retornoRef) tx.create(retornoRef, { ...arrumacaoPendente(atual, quarto, FieldValue.serverTimestamp()), ...capturarEstadoAnteriorServico(quarto) });
    if (pertenceAoQuarto) {
      const preservado = soPreparada ? { ...atual, ...capturarEstadoAnteriorServico(quarto, atual) } : atual;
      const estadoFinal = !governanca || soPreparada ? estadoQuartoPreservado(quarto, preservado) : STATUS_APP.SUJO;
      tx.update(quartoRef, { statusLimpeza: estadoFinal,
        limpezaAtivaId: retornoRef?.id || null, limpezaRevisao: FieldValue.increment(1),
        esperaLimpeza: estadoFinal === STATUS_APP.LIMPO ? null : preservarEspera(quarto, atual),
        ...(quarto.statusArtaxDuranteServico?.limpezaId === id ? { statusArtaxDuranteServico: null } : {}),
        artaxPendenteLimpezaId: precisaSincronizar ? id : quarto.artaxPendenteLimpezaId === id ? null : quarto.artaxPendenteLimpezaId || null });
    }
    if (pedidoDoc?.exists && pedidoDoc.data().limpezaId === id && pedidoDoc.data().camareiraId === atual.camareiraId) {
      if (retorno === 'pedido') {
        const pedido = pedidoDoc.data();
        tx.update(pedidoRef, { status: 'aguardando_aceite', camareiraId: null, camareiraNome: null, limpezaId: null,
          aceitoEm: null, iniciadoEm: null, canceladoEm: null, canceladoPor: null,
          tentativaAtendimento: (Number.isSafeInteger(pedido.tentativaAtendimento) ? pedido.tentativaAtendimento : 0) + 1,
          ultimoAtendimentoCanceladoId: id, atualizadoEm: FieldValue.serverTimestamp(),
          proximoLembreteEm: null, proximaExpiracaoEm: pedido.expiraEm, filaAgendadoPara: pedido.agendadoPara, filaCamareiraId: null,
          lembreteStatus: 'pendente', lembreteTentativas: 0, lembreteLeaseAte: null, lembreteLeaseId: null, lembreteAppEm: null });
      } else tx.update(pedidoRef, { status: 'cancelado', canceladoEm: patch.canceladoEm, canceladoPor: user.uid,
        proximoLembreteEm: null, proximaExpiracaoEm: null, filaAgendadoPara: null, filaCamareiraId: null,
        lembreteStatus: pedidoDoc.data().lembreteStatus === 'enviado' ? 'enviado' : 'cancelado' });
    }
    gravarFim();
    gravarAviso();
    return { quartoId: atual.quartoId, precisaSincronizar };
  });
  if (resultado.precisaSincronizar) await sincronizarLimpezaArtax(empresaId, id, resultado.quartoId);
  return buscar(empresaId, id);
}

export async function solicitarCancelamento(empresaId, id, user, { motivo } = {}) {
  await registrarPedidoCancelamento(empresaId, 'limpezas', id, user, motivo);
  return buscar(empresaId, id);
}

export async function recusarCancelamento(empresaId, id, user) {
  await registrarRecusaCancelamento(empresaId, 'limpezas', id, user);
  return buscar(empresaId, id);
}

/** Gestor escolhe a camareira manualmente (ou devolve para a fila com null). */
export async function atribuir(empresaId, id, camareiraId, { servicoId, observacao, orientacaoRevisaoEsperada, gestaoOperacionalPor } = {}) {
  const roteamento = servicoId !== undefined || camareiraId !== undefined;
  const editarOrientacao = observacao !== undefined;
  if (editarOrientacao && (typeof observacao !== 'string' || observacao.length > 1000)) throw badRequest('As orientações devem ter até 1.000 caracteres');
  if (editarOrientacao && (!Number.isSafeInteger(orientacaoRevisaoEsperada) || orientacaoRevisaoEsperada < 0)) throw badRequest('Informe a revisão das orientações');
  if (editarOrientacao && !gestaoOperacionalPor) throw forbidden('Somente a gestão pode editar as orientações');
  const texto = editarOrientacao ? observacao.trim() : undefined;
  if (camareiraId !== undefined && camareiraId !== null && (typeof camareiraId !== 'string' || !camareiraId)) throw badRequest('Camareira inválida');
  let camareira = null;
  if (camareiraId) {
    const u = await db.collection('usuarios').doc(camareiraId).get();
    if (!u.exists || u.data().empresaId !== empresaId || u.data().role !== ROLES.CAMAREIRA || u.data().ativo === false) {
      throw badRequest('Camareira inválida');
    }
    camareira = { uid: u.id, ...u.data() };
  }
  const ref = limpezas(empresaId).doc(id);
  const before = await ref.get();
  if (roteamento && before.exists) await atualizarOcupacaoDaLimpeza(empresaId, before.data().quartoId,
    { ...before.data(), ...(servicoId !== undefined ? { servicoId } : {}) });
  const l = await db.runTransaction(async (tx) => {
    const actor = gestaoOperacionalPor ? await exigirGestaoOperacional(empresaId, gestaoOperacionalPor,
      { tx, aba: roteamento ? ['quartos', 'demandas', 'solicitacoes'] : ['quartos', 'demandas', 'solicitacoes', 'servicos'] }) : null;
    const doc = await tx.get(ref);
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const atual = doc.data();
    if (![STATUS.PENDENTE, STATUS.EM_ANDAMENTO].includes(atual.status)) throw badRequest('Este atendimento já foi encerrado. Atualize a tela.');
    if (roteamento && (atual.status !== STATUS.PENDENTE || atual.iniciadoEm)) throw badRequest('Serviço e responsável só podem ser alterados antes do início');
    if (solicitanteLimitado(actor) && !SERVICOS_SOLICITAVEIS.includes(atual.servicoId || 'limpeza')) throw forbidden('Este acesso gerencia somente Limpeza e Arrumação');
    if (editarOrientacao && solicitanteLimitado(actor) && (atual.pedidoQuartoId || atual.solicitacaoHospedeId || atual.origem === 'hospede')) throw forbidden('Este acesso não gerencia pedidos de hóspedes');
    if (actor && roteamento) validarSolicitacaoDirecionada(actor, { origem: 'manual',
      servicoId: servicoId ?? atual.servicoId ?? 'limpeza', camareiraId: camareiraId === undefined ? atual.camareiraId : camareiraId });
    if (camareiraId) camareira = await exigirPermissaoOperacional(empresaId, camareiraId, 'quartos', { tx });
    if ((atual.pedidoQuartoId || atual.solicitacaoHospedeId || atual.origem === 'hospede') && ((camareiraId !== undefined && camareiraId !== atual.camareiraId)
      || (servicoId !== undefined && servicoId !== atual.servicoId))) throw badRequest('Pedidos de hóspede preservam a camareira e o serviço do aceite original');
    const snapshotServico = servicoId !== undefined && servicoId !== (atual.servicoId || 'limpeza')
      ? await resolverSnapshot(empresaId, servicoId, { tipo: atual.quartoTipo, numero: atual.quartoNumero }, tx) : {};
    const mudouSolicitacao = Object.keys(snapshotServico).length || camareiraId !== undefined && camareiraId !== (atual.camareiraId || null);
    const servico = { ...snapshotServico, ...(actor && mudouSolicitacao
      ? { origem: 'manual', autorizadaDuranteHospedagem: true, solicitadoPor: actor.uid } : {}) };
    if (Object.keys(servico).length || camareiraId && camareiraId !== atual.camareiraId) {
      const room = await tx.get(quartos(empresaId).doc(atual.quartoId));
      if (!room.exists || room.data().ativo === false) throw notFound('Quarto indisponível');
      await exigirOcupacaoLivre(tx, empresaId, { id: room.id, ...room.data() }, { ...atual, ...servico });
    }
    const atribuicao = {};
    if (camareiraId !== undefined && camareiraId !== (atual.camareiraId || null)) {
      Object.assign(atribuicao, camposAtribuicao(camareira, 'manual'));
    }
    const gravarFila = Object.keys(atribuicao).length
      ? await prepararEntradaFila(tx, empresaId, camareira?.uid, { tipo: 'limpeza', id }) : () => {};
    const orientacao = {};
    if (editarOrientacao && texto !== (atual.observacao || '').trim()) {
      const revisao = atual.orientacaoRevisao || 0;
      if (revisao !== orientacaoRevisaoEsperada) throw new HttpError(409, 'As orientações foram alteradas por outra pessoa. Reabra o serviço e confira a versão atual antes de salvar.');
      const room = await tx.get(quartos(empresaId).doc(atual.quartoId));
      if (!room.exists || room.data().limpezaAtivaId !== id) throw new HttpError(409, 'O atendimento ativo do quarto mudou. Atualize a tela.');
      Object.assign(orientacao, { observacao: texto, orientacaoRevisao: revisao + 1,
        orientacaoAlteradaEm: FieldValue.serverTimestamp(), orientacaoAlteradaPor: actor.uid });
      // History is separate from mobile lists and records the authenticated author.
      tx.create(ref.collection('orientacoes').doc(String(revisao + 1)), {
        revisao: revisao + 1, anterior: atual.observacao || '', observacao: texto,
        autorId: actor.uid, registradoEm: FieldValue.serverTimestamp(),
      });
    }
    const alterada = Boolean(Object.keys(atribuicao).length || Object.keys(servico).length);
    if (alterada || Object.keys(orientacao).length) tx.update(ref, { ...atribuicao, ...servico, ...orientacao });
    gravarFila();
    return { ...atual, ...servico, ...orientacao, alterada };
  });
  if (l.alterada && camareiraId === undefined && l.camareiraId) {
    const doc = await db.collection('usuarios').doc(l.camareiraId).get();
    if (doc.exists && doc.data().empresaId === empresaId && doc.data().ativo !== false) camareira = { uid: doc.id, ...doc.data() };
  }
  if (l.alterada) await avisar(empresaId, id, camareira, l);
  return buscar(empresaId, id);
}

/** Small, tenant-scoped refresh while the worker's clock/photo step remains open. */
export async function obterOrientacao(empresaId, id, user) {
  return db.runTransaction(async tx => {
    const doc = await tx.get(limpezas(empresaId).doc(id));
    if (!doc.exists) throw notFound('Limpeza não encontrada');
    const record = doc.data();
    if (user?.role === ROLES.CAMAREIRA && record.camareiraId === user.uid) {
      await exigirPermissaoOperacional(empresaId, user.uid, null, { tx });
    } else await exigirGestaoOperacional(empresaId, user, { tx, aba: ['quartos', 'demandas', 'solicitacoes', 'servicos'] });
    return { id: doc.id, observacao: record.observacao || '', orientacaoRevisao: record.orientacaoRevisao || 0,
      orientacaoAlteradaEm: record.orientacaoAlteradaEm?.toDate?.().toISOString() || null };
  });
}

// Cada alteração grava a limpeza e um evento; 200 itens mantêm o lote abaixo
// do limite de 500 gravações do Firestore, inclusive na reversão de pagamento.
export const MAX_LOTE_PAGAMENTOS = 200;

export async function marcarPagamento(empresaId, ids, pago, autorId, user) {
  if (!Array.isArray(ids) || !ids.length) throw badRequest('Informe as limpezas');
  if (ids.length > MAX_LOTE_PAGAMENTOS) throw badRequest(`Selecione no máximo ${MAX_LOTE_PAGAMENTOS} limpezas por pagamento`);
  if (typeof pago !== 'boolean') throw badRequest('Informe pago como verdadeiro ou falso');
  if (typeof autorId !== 'string' || !autorId || autorId.length > 128) throw badRequest('Autor do pagamento inválido');
  if (ids.some(id => typeof id !== 'string' || !id || id.length > 128 || id.includes('/') || id === '.' || id === '..')) {
    throw badRequest('Identificador de limpeza inválido');
  }
  const itens = [...new Set(ids)].map(id => {
    const ref = limpezas(empresaId).doc(id);
    return { ref, eventoRef: ref.collection('pagamentos').doc() };
  });

  return db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'financeiro', { tx });
    const docs = await tx.getAll(...itens.map(item => item.ref));
    // Valide o lote inteiro antes de escrever: um item inválido não pode deixar
    // pagamentos parcialmente aplicados ou eventos sem a atualização da limpeza.
    for (const doc of docs) {
      if (!doc.exists) throw notFound('Limpeza não encontrada');
      if (doc.data().status !== STATUS.CONCLUIDA) throw badRequest('Somente limpezas concluídas podem ter pagamento alterado');
    }
    let atualizadas = 0;
    docs.forEach((doc, index) => {
      const anterior = doc.data().pago === true;
      if (anterior === pago) return;
      const { ref, eventoRef } = itens[index];
      tx.update(ref, {
        pago,
        pagoEm: pago ? FieldValue.serverTimestamp() : null,
        pagamentoAtualizadoPor: autorId,
        pagamentoAtualizadoEm: FieldValue.serverTimestamp(),
      });
      tx.create(eventoRef, {
        autorId,
        registradoEm: FieldValue.serverTimestamp(),
        pagoAnterior: anterior,
        pagoNovo: pago,
      });
      atualizadas++;
    });
    return { atualizadas, inalteradas: itens.length - atualizadas };
  });
}

/** Limpezas abertas (pendente/em andamento), opcionalmente de uma camareira. */
export async function listarAtivas(empresaId, { camareiraId } = {}) {
  let q = limpezas(empresaId).where('status', 'in', [STATUS.PENDENTE, STATUS.EM_ANDAMENTO]);
  if (camareiraId) q = q.where('camareiraId', '==', camareiraId);
  const snap = await q.get();
  const now = Date.now();
  return comTempoPrevisto(empresaId, snap.docs.map(doc => comRelogioExecucao(normalizarServicoLimpeza(docToJson(doc)), now))
    .sort((a, b) => String(a.solicitadoEm).localeCompare(String(b.solicitadoEm))));
}

/** Histórico por período de solicitação (filtros extras em memória). */
export async function listar(empresaId, { de, ate, status, camareiraId, quartoId, meta = false } = {}) {
  const limite = 1000;
  const comMetadados = meta === true || meta === '1';
  let q = limpezas(empresaId);
  if (de) q = q.where('solicitadoEm', '>=', inicioDoDia(de));
  if (ate) q = q.where('solicitadoEm', '<=', fimDoDia(ate));
  const snap = await q.orderBy('solicitadoEm', 'desc').limit(limite + (comMetadados ? 1 : 0)).get();
  // Detecte o corte antes dos filtros em memória: mesmo poucos itens de uma
  // camareira podem ser apenas parte do período consultado.
  const parcial = snap.size > limite;
  const itens = snap.docs.slice(0, limite)
    .map(doc => comRelogioExecucao(normalizarServicoLimpeza(docToJson(doc))))
    .filter((l) => (!status || l.status === status)
      && (!camareiraId || l.camareiraId === camareiraId)
      && (!quartoId || l.quartoId === quartoId));
  return comMetadados ? { itens, parcial, limite } : itens;
}

export async function listarPagamentos(empresaId, id) {
  if (typeof id !== 'string' || !id || id.length > 128 || id.includes('/')) throw badRequest('Identificador de limpeza inválido');
  // A busca pelo pai também impede consultar eventos órfãos ou de outro tenant.
  await buscar(empresaId, id);
  const eventos = await limpezas(empresaId).doc(id).collection('pagamentos')
    .orderBy('registradoEm', 'desc').limit(100).get();
  return eventos.docs.map(docToJson);
}
