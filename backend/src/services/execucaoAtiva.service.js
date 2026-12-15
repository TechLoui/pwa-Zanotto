/** One execution per maid, shared by room cleanings and additional-area work. */
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { HttpError, forbidden, notFound } from '../utils/httpError.js';
import { ROLES } from '../config/roles.js';
import { normalizarTrabalhoSelecionado } from './execucaoAtiva.validation.js';
import { servicoDeLimpezaCompleta } from './artax/reconciliation.js';
import { avaliarLimpezaOcupacao } from './limpezaOcupacao.js';
import { ocupacaoFonteValida } from './ocupacaoArtax.service.js';

const colecoes = { limpeza: 'limpezas', demanda: 'demandas' };
const guardaRef = (empresaId, uid) => tenantCollection(empresaId, 'execucoes_camareiras').doc(uid);
const mesma = (a, b) => a?.tipo === b.tipo && a?.id === b.id;

async function lerTrabalhos(tx, empresaId, uid, status = ['em_andamento']) {
  const snapshots = await Promise.all(Object.entries(colecoes).map(async ([tipo, colecao]) => ({
    tipo, snapshot: await tx.get(tenantCollection(empresaId, colecao)
      .where('camareiraId', '==', uid).where('status', 'in', status)),
  })));
  let trabalhos = snapshots.flatMap(({ tipo, snapshot }) => snapshot.docs.map(doc => ({ tipo, id: doc.id, dados: doc.data() })));
  const pendentes = trabalhos.filter(item => item.tipo === 'limpeza' && item.dados.status === 'pendente' && servicoDeLimpezaCompleta(item.dados));
  if (pendentes.length) {
    const ids = [...new Set(pendentes.map(item => item.dados.quartoId).filter(Boolean))];
    const [occupancy, company, source, ...rooms] = await tx.getAll(tenantCollection(empresaId, 'config').doc('ocupacao_atual'),
      db.collection('empresas').doc(empresaId), tenantCollection(empresaId, 'integracoes').doc('artax'),
      ...ids.map(id => tenantCollection(empresaId, 'quartos').doc(id)));
    const proof = ocupacaoFonteValida(occupancy.data(), company.data(), source.data()) ? occupancy.data() : null;
    const byId = new Map(rooms.map(doc => [doc.id, doc.exists ? { id: doc.id, ...doc.data() } : null]));
    // Keep the persisted assignment and focus untouched. A blocked pending
    // cleaning must not trap the worker on a screen she cannot start.
    trabalhos = trabalhos.filter(item => !pendentes.includes(item)
      || Boolean(byId.get(item.dados.quartoId) && avaliarLimpezaOcupacao(byId.get(item.dados.quartoId), item.dados, proof).permitida));
  }
  return trabalhos
    .sort((a, b) => (a.dados.iniciadoEm?.toMillis?.() || a.dados.solicitadoEm?.toMillis?.() || 0) - (b.dados.iniciadoEm?.toMillis?.() || b.dados.solicitadoEm?.toMillis?.() || 0)
      || a.tipo.localeCompare(b.tipo) || a.id.localeCompare(b.id));
}

/** Only reads here: callers commit this write after every other transaction read. */
export async function prepararInicioExecucao(tx, empresaId, uid, execucao) {
  if (!uid) return { revisao: null, gravar() {} };
  const ref = guardaRef(empresaId, uid);
  const [guard, executando] = await Promise.all([tx.get(ref), lerTrabalhos(tx, empresaId, uid)]);
  // Scan persisted work as well as the guard, so deployments preserve legacy starts.
  const outra = executando.find(item => !mesma(item, execucao));
  if (outra) throw new HttpError(409, 'Finalize o serviço em andamento antes de iniciar outro.', {
    codigo: 'EXECUCAO_JA_EM_ANDAMENTO', execucao: { tipo: outra.tipo, id: outra.id },
  });
  // Returning to the board wins against an already-delayed start request. An
  // explicit selection of this same pending work is required before starting it.
  if (mesma(guard.data()?.trabalhoRetornado, execucao) && !mesma(guard.data()?.trabalho, execucao)) {
    throw new HttpError(409, 'Abra novamente os detalhes deste serviço antes de iniciar.', { codigo: 'TRABALHO_NAO_SELECIONADO' });
  }
  const revisao = (Number.isSafeInteger(guard.data()?.revisao) ? guard.data().revisao : 0) + 1;
  return { revisao, gravar() {
    tx.set(ref, { ...execucao, revisao, camareiraId: uid,
      trabalho: { ...execucao, status: 'em_andamento' },
      iniciadoEm: FieldValue.serverTimestamp(), atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
  } };
}

/** A late completion must never release a different execution or lock generation. */
export async function prepararFimExecucao(tx, empresaId, uid, execucao, revisao) {
  if (!uid) return () => {};
  const ref = guardaRef(empresaId, uid), guard = await tx.get(ref), atual = guard.data();
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  // Resolve the pre-deployment focus before closing: cancelling a different queued
  // job must not erase it. Closing that focus leaves an empty durable sentinel.
  if (!guard.exists) {
    const trabalhos = await lerTrabalhos(tx, empresaId, uid, ['pendente', 'em_andamento']);
    const anterior = trabalhos.find(item => item.dados.status === 'em_andamento') || trabalhos[0];
    Object.assign(patch, { tipo: null, id: null, revisao: 0,
      trabalho: anterior && !mesma(anterior, execucao)
        ? { tipo: anterior.tipo, id: anterior.id, status: anterior.dados.status } : null });
  }
  else {
    const corresponde = mesma(atual, execucao), geracaoAtual = corresponde && atual.revisao === revisao;
    if (geracaoAtual) Object.assign(patch, { tipo: null, id: null });
    if (mesma(atual.trabalho, execucao) && (!corresponde || geracaoAtual)) patch.trabalho = null;
    if (Object.keys(patch).length === 1) return () => {};
  }
  return () => tx.set(ref, patch, { merge: true });
}

/** Explicit selection may reserve pending work without starting a second execution. */
function validarAceiteSemOutraExecucao(trabalhos, trabalho) {
  const outra = trabalhos.find(item => item.dados.status === 'em_andamento' && (!trabalho || !mesma(item, trabalho)));
  if (outra) throw new HttpError(409, 'Finalize ou cancele com justificativa o atendimento em execução antes de aceitar outro.', {
    codigo: 'EXECUCAO_JA_EM_ANDAMENTO', execucao: { tipo: outra.tipo, id: outra.id },
  });
}
export async function exigirAceiteSemOutraExecucao(tx, empresaId, uid, trabalho = null) {
  // Reading the same guard as iniciar() fences a concurrent start on another device.
  const [guard, trabalhos] = await Promise.all([tx.get(guardaRef(empresaId, uid)), lerTrabalhos(tx, empresaId, uid)]);
  validarAceiteSemOutraExecucao(trabalhos, trabalho);
  return guard;
}

export async function prepararFocoTrabalho(tx, empresaId, uid, trabalho) {
  const ref = guardaRef(empresaId, uid);
  const [guard, trabalhos] = await Promise.all([tx.get(ref), lerTrabalhos(tx, empresaId, uid, ['pendente', 'em_andamento'])]);
  validarAceiteSemOutraExecucao(trabalhos, trabalho);
  const atual = trabalhos.find(item => item.dados.status === 'em_andamento')
    || trabalhos.find(item => mesma(item, guard.data()?.trabalho || {}));
  if (atual) return () => {};
  return () => tx.set(ref, { trabalho, atualizadoEm: FieldValue.serverTimestamp() }, { merge: true });
}

/** New management assignments join the queue without becoming selected work. */
export async function prepararEntradaFila(tx, empresaId, uid, trabalho) {
  if (!uid) return () => {};
  const ref = guardaRef(empresaId, uid), guard = await tx.get(ref);
  if (guard.exists) return () => {};
  // Preserve any pre-deployment selected work, excluding this new assignment.
  const anteriores = (await lerTrabalhos(tx, empresaId, uid, ['pendente', 'em_andamento'])).filter(item => !mesma(item, trabalho));
  const anterior = anteriores.find(item => item.dados.status === 'em_andamento') || anteriores[0];
  return () => tx.set(ref, { tipo: null, id: null, revisao: 0,
    trabalho: anterior ? { tipo: anterior.tipo, id: anterior.id, status: anterior.dados.status } : null,
    atualizadoEm: FieldValue.serverTimestamp() });
}

/** Read-only recovery also finds older executions created before guards existed. */
export async function obterExecucaoAtiva(empresaId, uid) {
  return db.runTransaction(async tx => {
    const [guard, trabalhos] = await Promise.all([tx.get(guardaRef(empresaId, uid)), lerTrabalhos(tx, empresaId, uid, ['pendente', 'em_andamento'])]);
    const executando = trabalhos.filter(item => item.dados.status === 'em_andamento');
    const atual = executando.find(item => mesma(item, guard.data() || {})) || executando[0];
    const foco = atual || trabalhos.find(item => mesma(item, guard.data()?.trabalho || {})) || (!guard.exists ? trabalhos[0] : null);
    const pointer = item => item ? { tipo: item.tipo, id: item.id } : null;
    return { execucao: pointer(atual), trabalho: pointer(foco) };
  });
}

/** Return before starting: only the durable focus changes, never the assignment. */
export async function voltarAoInicio(empresaId, user, input) {
  const trabalho = normalizarTrabalhoSelecionado(input);
  if (user?.role !== ROLES.CAMAREIRA || user.empresaId !== empresaId || !user.uid) throw forbidden('Somente a responsável pode voltar deste atendimento');
  const guardRef = guardaRef(empresaId, user.uid);
  const serviceRef = tenantCollection(empresaId, colecoes[trabalho.tipo]).doc(trabalho.id);
  return db.runTransaction(async tx => {
    const [company, profile, record, guard, trabalhos] = await Promise.all([
      tx.get(db.collection('empresas').doc(empresaId)), tx.get(db.collection('usuarios').doc(user.uid)),
      tx.get(serviceRef), tx.get(guardRef), lerTrabalhos(tx, empresaId, user.uid, ['pendente', 'em_andamento']),
    ]);
    const pessoa = profile.data(), atual = record.data(), guarda = guard.data();
    if (!company.exists || company.data().ativo !== true || !profile.exists || pessoa.ativo !== true
      || pessoa.role !== ROLES.CAMAREIRA || pessoa.empresaId !== empresaId) throw forbidden('Funcionário indisponível nesta propriedade');
    if (!record.exists) throw notFound('Atendimento não encontrado');
    if (atual.camareiraId !== user.uid) throw forbidden('Este atendimento não está atribuído a você');
    const executando = trabalhos.find(item => item.dados.status === 'em_andamento');
    if (executando || guarda?.tipo || guarda?.id || guarda?.trabalho?.status === 'em_andamento') {
      throw new HttpError(409, 'Há um serviço iniciado. Para sair, finalize ou cancele com justificativa.', {
        codigo: 'EXECUCAO_JA_EM_ANDAMENTO', ...(executando ? { execucao: { tipo: executando.tipo, id: executando.id } } : {}),
      });
    }
    if (atual.status !== 'pendente' || atual.iniciadoEm != null) {
      throw new HttpError(409, 'Este atendimento já foi iniciado ou encerrado. Atualize a tela.', { codigo: 'TRABALHO_JA_INICIADO' });
    }
    const foco = guard.exists ? guarda?.trabalho : trabalhos[0];
    if (foco && !mesma(foco, trabalho)) {
      throw new HttpError(409, 'Outro atendimento foi selecionado. Atualize a tela.', { codigo: 'TRABALHO_SELECIONADO_ALTERADO' });
    }
    if (guard.exists && !foco) return { execucao: null, trabalho: null };
    tx.set(guardRef, { trabalho: null, trabalhoRetornado: trabalho, atualizadoEm: FieldValue.serverTimestamp(),
      ...(!guard.exists ? { tipo: null, id: null, revisao: 0, camareiraId: user.uid } : {}) }, { merge: true });
    return { execucao: null, trabalho: null };
  });
}
