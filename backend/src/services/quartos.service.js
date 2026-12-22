import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { randomToken } from '../utils/crypto.js';
import { docToJson } from '../utils/serialize.js';
import { badRequest, notFound, forbidden } from '../utils/httpError.js';
import { STATUS_APP } from './artax/adapter.js';
import { esperaDoQuarto, abrirEspera } from './esperaLimpeza.js';
import { checkinDoSnapshot, compararNumeroQuarto } from './proximosCheckins.js';
import { exigirAbaGestao } from './operationalManagement.service.js';
import { ocupacaoFonteValida } from './ocupacaoArtax.service.js';
import { ocupacaoParaQuarto } from './ocupacaoQuartos.js';
import { restricaoLimpezaDoQuarto } from './limpezaOcupacao.js';

const quartos = (empresaId) => tenantCollection(empresaId, 'quartos');
// Índice global token -> quarto, usado pela página pública do QR Code
const qrcodes = () => db.collection('qrcodes');
export async function listar(empresaId, { camareira = false } = {}) {
  // GET reads the shared state immediately, even while an upstream scan is slow.
  // The independent daemon refreshes it and SSE invalidates changed views.
  // Occupancy expiry/source/unit fences still apply before offering any cleaning.
  const [snap, active, arrivals, occupancy, company, source] = await Promise.all([
    quartos(empresaId).get(),
    tenantCollection(empresaId, 'limpezas').where('status', 'in', ['pendente', 'em_andamento'])
      .select('quartoId', 'status', 'camareiraId', 'camareiraNome', 'servicoId', 'servicoNome', 'atribuidaEm', 'atribuicao', 'origem', 'solicitadoPor', 'autorizadaDuranteHospedagem', 'pedidoQuartoId', 'solicitacaoHospedeId', 'iniciadoEm', 'pausadaEm', 'solicitadoEm', 'esperaLimpeza', 'observacao', 'orientacaoRevisao').get(),
    tenantCollection(empresaId, 'config').doc('proximos_checkins').get(),
    tenantCollection(empresaId, 'config').doc('ocupacao_atual').get(),
    db.collection('empresas').doc(empresaId).get(),
    tenantCollection(empresaId, 'integracoes').doc('artax').get(),
  ]);
  const records = snap.docs.map(docToJson);
  const checkinSnapshot = arrivals.data();
  const occupancySnapshot = ocupacaoFonteValida(occupancy.data(), company.data(), source.data()) ? occupancy.data() : null;
  const now = Date.now(), servidorAgora = new Date(now).toISOString();
  const byId = new Map(active.docs.map(doc => [doc.id, docToJson(doc)]));
  return records
    .map(room => {
      const task = byId.get(room.limpezaAtivaId);
      const limpezaAtiva = task?.quartoId === room.id ? {
        id: task.id, status: task.status, camareiraId: task.camareiraId || null,
        camareiraNome: task.camareiraNome || null, servicoId: task.servicoId || 'limpeza',
        servicoNome: task.servicoNome || 'Limpeza', atribuidaEm: task.atribuidaEm || null, atribuicao: task.atribuicao || null,
        origem: task.origem || null, solicitadoPor: task.solicitadoPor || null, autorizadaDuranteHospedagem: task.autorizadaDuranteHospedagem === true,
        pedidoQuartoId: task.pedidoQuartoId || null, solicitacaoHospedeId: task.solicitacaoHospedeId || null, iniciadoEm: task.iniciadoEm || null, pausadaEm: task.pausadaEm || null,
        observacao: task.observacao || null, orientacaoRevisao: task.orientacaoRevisao || 0, solicitadoEm: task.solicitadoEm || null,
      } : null;
      const esperaLimpeza = esperaDoQuarto(room, task?.quartoId === room.id ? task : null, now);
      const proximoCheckin = checkinDoSnapshot(checkinSnapshot, room.id, now);
      const ocupacao = ocupacaoParaQuarto(occupancySnapshot, room, now);
      if (!camareira) return { ...room, limpezaAtiva, esperaLimpeza, servidorAgora, proximoCheckin, ocupacao };
      return { id: room.id, numero: room.numero, nome: room.nome || null, tipo: room.tipo || null,
        ativo: room.ativo !== false, statusLimpeza: room.statusLimpeza, restricaoLimpeza: restricaoLimpezaDoQuarto(room),
        limpezaAtivaId: room.limpezaAtivaId || null, limpezaAtiva, esperaLimpeza, servidorAgora, proximoCheckin, ocupacao,
        statusArtaxDuranteServico: room.statusArtaxDuranteServico?.limpezaId === room.limpezaAtivaId && ['clean','dirty'].includes(room.statusArtaxDuranteServico?.status)
          ? { limpezaId: room.statusArtaxDuranteServico.limpezaId, status: room.statusArtaxDuranteServico.status, observadoEm: room.statusArtaxDuranteServico.observadoEm || null } : null };
    })
    .sort(compararNumeroQuarto);
}

/** One atomic snapshot: a partial scan never clears or advertises old dates. */
export async function salvarProximosCheckins(empresaId, snapshot, { observadoEm = Date.now() } = {}) {
  const ref = tenantCollection(empresaId, 'config').doc('proximos_checkins');
  await db.runTransaction(async tx => {
    const current = await tx.get(ref);
    if ((current.data()?.observadoEm?.toMillis?.() || 0) > observadoEm) return;
    const base = { completa: snapshot?.completa === true, observadoEm: new Date(observadoEm), tentativaEm: FieldValue.serverTimestamp() };
    if (snapshot?.completa === true) {
      tx.set(ref, { ...base, quartos: snapshot.quartos || {}, inicio: snapshot.inicio, fim: snapshot.fim, incluiPreReservas: snapshot.incluiPreReservas === true,
        atualizadoEm: FieldValue.serverTimestamp(), motivo: null });
    } else {
      tx.set(ref, { ...base, motivo: 'Não foi possível confirmar todas as próximas entradas.' }, { merge: true });
    }
  });
}

/** A changed employee type may resume only its own already-running room work. */
export async function listarDaExecucao(empresaId, uid) {
  const snapshot = await tenantCollection(empresaId, 'limpezas').where('camareiraId', '==', uid).where('status', '==', 'em_andamento').get();
  if (snapshot.empty) throw forbidden('Quartos são exclusivos do tipo Camareira');
  const own = snapshot.docs.map(docToJson), ids = [...new Set(own.map(item => item.quartoId).filter(Boolean))];
  if (!ids.length) return [];
  const [docs, occupancy, company, source] = await Promise.all([
    db.getAll(...ids.map(id => quartos(empresaId).doc(id))),
    tenantCollection(empresaId, 'config').doc('ocupacao_atual').get(),
    db.collection('empresas').doc(empresaId).get(),
    tenantCollection(empresaId, 'integracoes').doc('artax').get(),
  ]);
  const occupancySnapshot = ocupacaoFonteValida(occupancy.data(), company.data(), source.data()) ? occupancy.data() : null;
  const now = Date.now();
  return docs.filter(doc => doc.exists).map(doc => {
    const room = docToJson(doc), task = own.find(item => item.quartoId === room.id && item.id === room.limpezaAtivaId);
    return { id: room.id, numero: room.numero, nome: room.nome || null, tipo: room.tipo || null, ativo: room.ativo !== false,
      statusLimpeza: task ? 'em_limpeza' : room.statusLimpeza, limpezaAtivaId: task?.id || null,
      limpezaAtiva: task ? { id: task.id, status: task.status, camareiraId: uid, camareiraNome: task.camareiraNome || null, servicoId: task.servicoId || 'limpeza', servicoNome: task.servicoNome || 'Limpeza', origem: task.origem || null, solicitadoPor: task.solicitadoPor || null, autorizadaDuranteHospedagem: task.autorizadaDuranteHospedagem === true, observacao: task.observacao || null, solicitadoEm: task.solicitadoEm || null } : null,
      ocupacao: ocupacaoParaQuarto(occupancySnapshot, room, now), restricaoLimpeza: restricaoLimpezaDoQuarto(room),
      servidorAgora: new Date().toISOString() };
  });
}

/** Versão local ANTES da observação remota; importação de metadados não a altera. */
export async function obterRevisoesLimpeza(empresaId) {
  const snapshot = await quartos(empresaId).select('limpezaRevisao').get();
  return new Map(snapshot.docs.map(doc => [doc.id, doc.data().limpezaRevisao || 0]));
}

export async function buscar(empresaId, quartoId) {
  const doc = await quartos(empresaId).doc(quartoId).get();
  if (!doc.exists) throw notFound('Quarto não encontrado');
  return docToJson(doc);
}

async function novoQr(empresaId, quartoId, batch) {
  const token = randomToken();
  batch.set(qrcodes().doc(token), { empresaId, quartoId, criadoEm: FieldValue.serverTimestamp() });
  return token;
}

export async function criar(empresaId, { numero, nome, tipo, artaxId }, docId, user) {
  if (!numero) throw badRequest('numero é obrigatório');
  const ref = docId ? quartos(empresaId).doc(docId) : quartos(empresaId).doc();
  const batch = db.batch();
  const qrToken = await novoQr(empresaId, ref.id, batch);
  batch.set(ref, {
    numero: String(numero),
    nome: nome || null,
    tipo: tipo || null,
    artaxId: artaxId || null,
    statusArtax: null,
    statusLimpeza: STATUS_APP.LIMPO,
    limpezaAtivaId: null,
    limpezaRevisao: 0,
    artaxPendenteLimpezaId: null,
    qrToken,
    ativo: true,
    criadoEm: FieldValue.serverTimestamp(),
  });
  if (user) {
    await db.runTransaction(async tx => {
      await exigirAbaGestao(empresaId, user, 'quartos', { tx });
      tx.set(qrcodes().doc(qrToken), { empresaId, quartoId: ref.id, criadoEm: FieldValue.serverTimestamp() });
      tx.set(ref, { numero: String(numero), nome: nome || null, tipo: tipo || null, artaxId: artaxId || null, statusArtax: null,
        statusLimpeza: STATUS_APP.LIMPO, limpezaAtivaId: null, limpezaRevisao: 0, artaxPendenteLimpezaId: null, qrToken, ativo: true, criadoEm: FieldValue.serverTimestamp() });
    });
  } else await batch.commit();
  return buscar(empresaId, ref.id);
}

export async function atualizar(empresaId, quartoId, { numero, nome, tipo, ativo, restricaoLimpeza }, user) {
  const ref = quartos(empresaId).doc(quartoId);
  if (!(await ref.get()).exists) throw notFound('Quarto não encontrado');
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (numero !== undefined) patch.numero = String(numero);
  if (nome !== undefined) patch.nome = nome || null;
  if (tipo !== undefined) patch.tipo = tipo || null;
  if (ativo !== undefined) patch.ativo = Boolean(ativo);
  if (restricaoLimpeza !== undefined) {
    if (restricaoLimpeza !== null && !restricaoLimpezaDoQuarto({ restricaoLimpeza })) throw badRequest('Selecione Liberado, Em manutenção ou Bloqueado');
    patch.restricaoLimpeza = restricaoLimpeza;
  }
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'quartos', { tx });
    if (!(await tx.get(ref)).exists) throw notFound('Quarto não encontrado');
    tx.update(ref, patch);
  });
  return buscar(empresaId, quartoId);
}

/** Invalida o QR antigo (ex.: plaquinha extraviada) e gera outro. */
export async function regenerarQr(empresaId, quartoId, user) {
  const quarto = await buscar(empresaId, quartoId);
  const batch = db.batch();
  if (quarto.qrToken) batch.delete(qrcodes().doc(quarto.qrToken));
  const qrToken = await novoQr(empresaId, quartoId, batch);
  batch.update(quartos(empresaId).doc(quartoId), { qrToken });
  if (user) {
    await db.runTransaction(async tx => {
      await exigirAbaGestao(empresaId, user, 'servico_quarto', { tx });
      const current = await tx.get(quartos(empresaId).doc(quartoId));
      if (!current.exists) throw notFound('Quarto não encontrado');
      if (current.data().qrToken) tx.delete(qrcodes().doc(current.data().qrToken));
      tx.set(qrcodes().doc(qrToken), { empresaId, quartoId, criadoEm: FieldValue.serverTimestamp() });
      tx.update(quartos(empresaId).doc(quartoId), { qrToken });
    });
  } else await batch.commit();
  return { ...quarto, qrToken };
}

export async function resolverQr(token) {
  const doc = await qrcodes().doc(String(token)).get();
  if (!doc.exists) throw notFound('QR Code inválido');
  const { empresaId, quartoId } = doc.data();
  const empresa = await db.collection('empresas').doc(empresaId).get();
  if (!empresa.exists || empresa.data().ativo !== true) throw notFound('Propriedade indisponível');
  const quarto = await buscar(empresaId, quartoId);
  if (quarto.qrToken !== token || quarto.ativo === false) throw notFound('QR Code inválido');
  return { empresaId, quarto };
}

/** Cria/atualiza quartos vindos do Artax (id do doc = artax_<id>). */
export async function sincronizarDoArtax(empresaId, lista, { revisoesObservadas = null } = {}) {
  let criados = 0;
  let atualizados = 0;
  for (const q of lista) {
    const docId = `artax_${q.artaxId}`;
    const ref = quartos(empresaId).doc(docId);
    const atual = await ref.get();
    if (!atual.exists) {
      await criar(empresaId, { numero: q.numero, nome: q.nome, tipo: q.tipo, artaxId: q.artaxId }, docId);
      criados++;
    } else {
      atualizados++;
    }
    await db.runTransaction(async tx => {
      const latest = await tx.get(ref), room = latest.data();
      if (!latest.exists) return;
      const revisionCurrent = !revisoesObservadas || (revisoesObservadas.get(docId) || 0) === (room.limpezaRevisao || 0);
      // Importing remote metadata must not reopen an old dirty observation after
      // a local completion, nor reset the first wait of an active service.
      const marker = q.statusArtax === 'dirty' && revisionCurrent && !room.artaxPendenteLimpezaId && !room.limpezaAtivaId
        ? { esperaLimpeza: abrirEspera({ ...room, statusLimpeza: room.esperaLimpeza ? 'sujo' : room.statusLimpeza }, 'artax') }
        : q.statusArtax === 'clean' && room.statusLimpeza === STATUS_APP.LIMPO && !room.limpezaAtivaId && !room.artaxPendenteLimpezaId
          ? { esperaLimpeza: null } : {};
      tx.update(ref, {
        numero: String(q.numero),
        ...(q.nome !== undefined ? { nome: q.nome } : {}),
        ...(q.tipo !== undefined ? { tipo: q.tipo } : {}),
        andar: q.andar ?? null,
        artaxTipoId: q.tipoId ?? null,
        tempoLimpezaMin: q.tempoLimpezaMin ?? null,
        statusArtax: q.statusArtax ?? null,
        sincronizadoEm: FieldValue.serverTimestamp(), ...marker,
      });
    });
  }
  return { criados, atualizados };
}

export async function buscarPorArtaxId(empresaId, artaxId) {
  const doc = await quartos(empresaId).doc(`artax_${artaxId}`).get();
  return doc.exists ? docToJson(doc) : null;
}

/** Acha o quarto de uma unidade de reserva (pelo unit_id e, se não bater, pelo nome/número). */
export async function buscarPorUnidadeArtax(empresaId, { unitId, nome }) {
  if (unitId) {
    const q = await buscarPorArtaxId(empresaId, unitId);
    if (q) return q;
  }
  if (nome) {
    const snap = await quartos(empresaId).where('numero', '==', String(nome)).limit(1).get();
    if (!snap.empty) return docToJson(snap.docs[0]);
  }
  return null;
}
