import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { docToJson, toJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { badRequest } from '../utils/httpError.js';
import { validarValor, validarValoresPorTipo, normalizarServicoLimpeza, valorDoServico } from './servicos.validation.js';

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

export async function salvarConfig(empresaId, { valorPadrao, valoresPorTipo }) {
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (valorPadrao !== undefined) patch.valorPadrao = validarValor(valorPadrao);
  if (valoresPorTipo !== undefined) patch.valoresPorTipo = validarValoresPorTipo(valoresPorTipo);
  await db.runTransaction(async tx => {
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
export async function lancamentos(empresaId, { de, ate, camareiraId, servicoId, pago } = {}) {
  for (const data of [de, ate]) {
    if (!data) continue;
    const inicio = inicioDoDia(data);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data) || Number.isNaN(inicio.getTime()) || inicio.toISOString().slice(0, 10) !== data) throw badRequest('Período inválido');
  }
  if (de && ate && de > ate) throw badRequest('Período inválido');
  if (pago !== undefined && ![true, false, 'true', 'false'].includes(pago)) throw badRequest('Filtro de pagamento inválido');
  let q = tenantCollection(empresaId, 'limpezas').where('status', '==', 'concluida');
  // The existing status+camareira index reads only this person's records.
  // Filter dates locally on that smaller set, avoiding a new compound index.
  if (camareiraId) q = q.where('camareiraId', '==', camareiraId);
  else {
    if (de) q = q.where('concluidoEm', '>=', inicioDoDia(de));
    if (ate) q = q.where('concluidoEm', '<=', fimDoDia(ate));
  }
  const snap = await q.get();
  return snap.docs.map(doc => normalizarServicoLimpeza(docToJson(doc)))
    .filter(l => (!camareiraId || l.camareiraId === camareiraId)
      && (!de || Date.parse(l.concluidoEm) >= inicioDoDia(de).getTime())
      && (!ate || Date.parse(l.concluidoEm) <= fimDoDia(ate).getTime())
      && (!servicoId || l.servicoId === servicoId)
      && (pago === undefined || (l.pago === true) === (pago === true || pago === 'true')))
    .sort((a, b) => String(b.concluidoEm).localeCompare(String(a.concluidoEm)) || a.id.localeCompare(b.id));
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
    if (l.valor == null || !Number.isFinite(Number(l.valor)) || Number(l.valor) < 0) {
      acumulado.quantidadeSemValor++;
      continue;
    }
    const centavos = Math.round(Number(l.valor) * 100);
    acumulado.total += centavos;
    acumulado[l.pago === true ? 'pago' : 'aPagar'] += centavos;
  }
  const itens = registros.slice(0, limite).map(l => ({
    id: l.id,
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
    };
    const valor = Number(l.valor) || 0;
    item.quantidade++;
    item.total += valor;
    if (l.pago) item.pago += valor;
    else item.aPagar += valor;
    porCamareira.set(id, item);
    // Nome histórico faz parte do agrupamento: renomear o catálogo não reescreve relatórios.
    const chaveServico = JSON.stringify([l.servicoId, l.servicoNome]);
    const servico = porServico.get(chaveServico) || { servicoId: l.servicoId, servicoNome: l.servicoNome, quantidade: 0, total: 0, pago: 0, aPagar: 0 };
    servico.quantidade++;
    servico.total += valor;
    servico[l.pago ? 'pago' : 'aPagar'] += valor;
    porServico.set(chaveServico, servico);
  }

  const itens = [...porCamareira.values()].map((i) => toJson({
    ...i,
    total: Math.round(i.total * 100) / 100,
    pago: Math.round(i.pago * 100) / 100,
    aPagar: Math.round(i.aPagar * 100) / 100,
  }));
  const soma = (k) => Math.round(itens.reduce((s, i) => s + i[k], 0) * 100) / 100;
  return {
    periodo: { de: de || null, ate: ate || null },
    itens: itens.sort((a, b) => a.camareiraNome.localeCompare(b.camareiraNome, 'pt-BR')),
    servicos: [...porServico.values()].map(s => ({ ...s, total: Math.round(s.total * 100) / 100, pago: Math.round(s.pago * 100) / 100, aPagar: Math.round(s.aPagar * 100) / 100 })),
    totais: { quantidade: itens.reduce((s, i) => s + i.quantidade, 0), total: soma('total'), pago: soma('pago'), aPagar: soma('aPagar') },
  };
}
