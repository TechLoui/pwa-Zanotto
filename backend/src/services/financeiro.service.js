import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { docToJson, toJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { badRequest, notFound } from '../utils/httpError.js';
import { validarValor, validarValoresPorTipo, normalizarServicoLimpeza, valorDoServico } from './servicos.validation.js';
import { AVULSAS_SERVICO_ID, registroAvulsoFinanceiro, validarItensPagamento, validarFiltrosFinanceiro, valorHistoricoCentavos } from './financeiro.registros.js';
import { exigirAbaGestao } from './operationalManagement.service.js';

const configRef = (empresaId) => tenantCollection(empresaId, 'config').doc('financeiro');

/** { valorPadrao: number, valoresPorTipo: { [tipoQuarto]: number } } */
export async function obterConfig(empresaId) {
  const [doc, servico] = await Promise.all([
    configRef(empresaId).get(), tenantCollection(empresaId, 'servicos').doc('limpeza').get(),
  ]);
  const c = servico.exists ? servico.data() : doc.data() || {};
  return { valorPadrao: c.valorPadrao ?? 0, valoresPorTipo: c.valoresPorTipo ?? {},
    ...(c.precificacao !== undefined ? { precificacao: c.precificacao } : {}),
    ...(c.valoresPorSuite !== undefined ? { valoresPorSuite: c.valoresPorSuite } : {}) };
}

export async function salvarConfig(empresaId, { valorPadrao, valoresPorTipo }, user) {
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (valorPadrao !== undefined) patch.valorPadrao = validarValor(valorPadrao);
  if (valoresPorTipo !== undefined) patch.valoresPorTipo = validarValoresPorTipo(valoresPorTipo);
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'configuracoes', { tx });
    const ref = tenantCollection(empresaId, 'servicos').doc('limpeza');
    const [servico, config] = await Promise.all([tx.get(ref), tx.get(configRef(empresaId))]);
    tx.set(configRef(empresaId), { ...(config.data() || {}), ...patch });
    // Compatibilidade: a tela financeira antiga edita o mesmo preço de Limpeza.
    if (servico.exists) tx.update(ref, patch);
  });
  return obterConfig(empresaId);
}

export async function valorDaLimpeza(empresaId, quarto) {
  const c = await obterConfig(empresaId);
  return valorDoServico(c, quarto);
}

/**
 * Totais por camareira das limpezas concluídas no período.
 * Índice composto necessário: limpezas (status ASC, concluidoEm ASC) — ver firestore.indexes.json
 */
async function lancamentosLimpezas(empresaId, { de, ate, camareiraId, servicoId, pago } = {}) {
  validarFiltrosFinanceiro({ de,ate,camareiraId,servicoId,pago });
  let q = tenantCollection(empresaId, 'limpezas').where('status', '==', 'concluida');
  // The existing status+camareira index reads only this person's records.
  // Filter dates locally on that smaller set, avoiding a new compound index.
  if (camareiraId) q = q.where('camareiraId', '==', camareiraId);
  else {
    if (de) q = q.where('concluidoEm', '>=', inicioDoDia(de));
    if (ate) q = q.where('concluidoEm', '<=', fimDoDia(ate));
  }
  const snap = await q.get();
  return snap.docs.map(doc => normalizarServicoLimpeza(docToJson(doc))).map(record => {
    const centavos = valorHistoricoCentavos(record);
    return { ...record, pago: record.pago === true, valor: centavos === null ? null : centavos / 100, ...(centavos === null ? { valorAplicado: null } : {}) };
  })
    .filter(l => (!camareiraId || l.camareiraId === camareiraId)
      && (!de || Date.parse(l.concluidoEm) >= inicioDoDia(de).getTime())
      && (!ate || Date.parse(l.concluidoEm) <= fimDoDia(ate).getTime())
      && (!servicoId || l.servicoId === servicoId)
      && (pago === undefined || (l.pago === true) === (pago === true || pago === 'true')))
    .sort((a, b) => String(b.concluidoEm).localeCompare(String(a.concluidoEm)) || a.id.localeCompare(b.id));
}

/** One ledger joins room services and completed one-off work; area work stays zero/separate. */
export async function lancamentos(empresaId, filtros = {}) {
  const { de, ate, camareiraId, servicoId, pago } = filtros;
  validarFiltrosFinanceiro(filtros);
  const roomRecords = servicoId === AVULSAS_SERVICO_ID ? [] : await lancamentosLimpezas(empresaId, filtros);
  if (servicoId && servicoId !== AVULSAS_SERVICO_ID) return roomRecords;
  let query = tenantCollection(empresaId, 'demandas');
  if (camareiraId) query = query.where('camareiraId', '==', camareiraId);
  else if (de || ate) {
    if (de) query = query.where('concluidoEm', '>=', inicioDoDia(de));
    if (ate) query = query.where('concluidoEm', '<=', fimDoDia(ate));
  } else query = query.where('status', '==', 'concluida');
  // Date-only or owner-only indexes avoid a new compound-index dependency.
  const snapshot = await query.get();
  const oneOff = snapshot.docs.map(doc => registroAvulsoFinanceiro(docToJson(doc))).filter(Boolean)
    .filter(row => (!camareiraId || row.camareiraId === camareiraId)
      && (!de || Date.parse(row.concluidoEm) >= inicioDoDia(de).getTime())
      && (!ate || Date.parse(row.concluidoEm) <= fimDoDia(ate).getTime())
      && (pago === undefined || row.pago === (pago === true || pago === 'true')));
  return [...roomRecords, ...oneOff].sort((a,b) => String(b.concluidoEm).localeCompare(String(a.concluidoEm)) || a.id.localeCompare(b.id));
}

/** Read-only personal ledger. No guest, photo, integration or payment-author data. */
export async function meusLancamentos(empresaId, camareiraId, filtros = {}) {
  // This ID comes from the verified session, never from query parameters.
  if (!camareiraId) throw badRequest('Camareira não identificada');
  const registros = await lancamentos(empresaId, { ...filtros, camareiraId });
  const limite = 1000;
  const acumulado = { total: 0, pago: 0, aPagar: 0, quantidadePagos: 0, quantidadePendentes: 0, quantidadeSemValor: 0 };
  for (const l of registros) {
    acumulado[l.pago === true ? 'quantidadePagos' : 'quantidadePendentes']++;
    const centavos = valorHistoricoCentavos(l);
    if (centavos === null) {
      acumulado.quantidadeSemValor++;
      continue;
    }
    acumulado.total += centavos;
    acumulado[l.pago === true ? 'pago' : 'aPagar'] += centavos;
  }
  const itens = registros.slice(0, limite).map(l => ({
    id: l.id,
    tipoRegistro: l.tipoRegistro || 'limpeza', registroId: l.registroId || l.id,
    tituloTarefa: l.tituloTarefa || null, localNome: l.localNome || null,
    quartoId: l.quartoId ?? null,
    quartoNumero: l.quartoNumero ?? null,
    quartoTipo: l.quartoTipo ?? null,
    servicoId: l.servicoId,
    servicoNome: l.servicoNome,
    camareiraId,
    status: 'concluida',
    valor: l.valor ?? null,
    pago: l.pago === true,
    pagoEm: l.pago === true ? l.pagoEm ?? null : null,
    iniciadoEm: l.iniciadoEm ?? null,
    concluidoEm: l.concluidoEm ?? null,
  }));
  return {
    itens, total: registros.length, truncado: registros.length > limite, limite,
    totais: {
      quantidade: registros.length,
      total: acumulado.total / 100, pago: acumulado.pago / 100, aPagar: acumulado.aPagar / 100,
      quantidadePagos: acumulado.quantidadePagos,
      quantidadePendentes: acumulado.quantidadePendentes,
      quantidadeSemValor: acumulado.quantidadeSemValor,
    },
  };
}

/** A mixed payment batch is atomic: validate every item before writing any event. */
export async function marcarPagamentoRegistros(empresaId, itens, pago, autorId, user) {
  const selection = validarItensPagamento(itens, pago, autorId).map(item => {
    const ref = tenantCollection(empresaId, item.tipo === 'demanda' ? 'demandas' : 'limpezas').doc(item.id);
    return { ...item, ref, event: ref.collection('pagamentos').doc() };
  });
  return db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'financeiro', { tx });
    const docs = await tx.getAll(...selection.map(item => item.ref));
    docs.forEach((doc, index) => {
      if (!doc.exists) throw notFound('Registro não encontrado');
      if (doc.data().status !== 'concluida') throw badRequest('Somente serviços concluídos podem ter pagamento alterado');
      if (selection[index].tipo === 'demanda' && doc.data().tipo !== 'avulsa') throw badRequest('Demandas de áreas não geram lançamento de remuneração');
      if (selection[index].tipo === 'demanda' && valorHistoricoCentavos(doc.data()) === 0) throw badRequest('Esta tarefa não possui remuneração adicional');
      if (valorHistoricoCentavos(doc.data()) === null) throw badRequest('O registro não possui valor histórico válido');
    });
    let atualizadas = 0;
    docs.forEach((doc,index) => {
      const anterior = doc.data().pago === true; if (anterior === pago) return;
      tx.update(selection[index].ref, { pago, pagoEm: pago ? FieldValue.serverTimestamp() : null,
        pagamentoAtualizadoPor: autorId, pagamentoAtualizadoEm: FieldValue.serverTimestamp() });
      tx.create(selection[index].event, { autorId, registradoEm: FieldValue.serverTimestamp(), pagoAnterior: anterior, pagoNovo: pago });
      atualizadas++;
    });
    return { atualizadas, inalteradas: selection.length - atualizadas };
  });
}

export async function historicoPagamento(empresaId, tipo, id) {
  const [item] = validarItensPagamento([{ tipo,id }], true, 'gestao');
  const ref = tenantCollection(empresaId, item.tipo === 'demanda' ? 'demandas' : 'limpezas').doc(item.id), doc = await ref.get();
  if (!doc.exists || (tipo === 'demanda' && doc.data().tipo !== 'avulsa')) throw notFound('Registro financeiro não encontrado');
  const events = await ref.collection('pagamentos').orderBy('registradoEm','desc').limit(50).get();
  return events.docs.map(docToJson);
}

export async function resumo(empresaId, filtros = {}) {
  const { de, ate } = filtros;
  const limpezas = await lancamentos(empresaId, filtros);

  const porCamareira = new Map();
  const porServico = new Map();
  for (const l of limpezas) {
    const id = l.camareiraId || 'sem_camareira';
    const item = porCamareira.get(id) || {
      camareiraId: l.camareiraId || null,
      camareiraNome: l.camareiraNome || 'Sem camareira',
      quantidade: 0,
      total: 0,
      pago: 0,
      aPagar: 0,
      quantidadeSemValor: 0,
    };
    const centavos = valorHistoricoCentavos(l), valor = centavos ?? 0;
    if (centavos === null) item.quantidadeSemValor++;
    item.quantidade++;
    item.total += valor;
    if (l.pago === true) item.pago += valor;
    else item.aPagar += valor;
    porCamareira.set(id, item);
    // Nome histórico faz parte do agrupamento: renomear o catálogo não reescreve relatórios.
    const chaveServico = JSON.stringify([l.servicoId, l.servicoNome]);
    const servico = porServico.get(chaveServico) || { servicoId: l.servicoId, servicoNome: l.servicoNome, quantidade: 0, total: 0, pago: 0, aPagar: 0 };
    servico.quantidade++;
    servico.total += valor;
    servico[l.pago === true ? 'pago' : 'aPagar'] += valor;
    porServico.set(chaveServico, servico);
  }

  const itens = [...porCamareira.values()].map((i) => toJson({
    ...i,
    total: i.total / 100,
    pago: i.pago / 100,
    aPagar: i.aPagar / 100,
  }));
  const soma = (k) => [...porCamareira.values()].reduce((s, i) => s + i[k], 0) / 100;
  return {
    periodo: { de: de || null, ate: ate || null },
    itens: itens.sort((a, b) => a.camareiraNome.localeCompare(b.camareiraNome, 'pt-BR')),
    servicos: [...porServico.values()].map(s => ({ ...s, total: s.total / 100, pago: s.pago / 100, aPagar: s.aPagar / 100 })),
    totais: { quantidade: itens.reduce((s, i) => s + i.quantidade, 0), total: soma('total'), pago: soma('pago'), aPagar: soma('aPagar'), quantidadeSemValor: itens.reduce((s,i)=>s+i.quantidadeSemValor,0) },
  };
}
