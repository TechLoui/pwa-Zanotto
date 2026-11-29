import { FieldValue, tenantCollection } from '../config/firebase.js';
import { toJson, inicioDoDia, fimDoDia } from '../utils/serialize.js';
import { badRequest } from '../utils/httpError.js';

const configRef = (empresaId) => tenantCollection(empresaId, 'config').doc('financeiro');

/** { valorPadrao: number, valoresPorTipo: { [tipoQuarto]: number } } */
export async function obterConfig(empresaId) {
  const doc = await configRef(empresaId).get();
  const c = doc.exists ? doc.data() : {};
  return { valorPadrao: c.valorPadrao ?? 0, valoresPorTipo: c.valoresPorTipo ?? {} };
}

function valorValido(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) throw badRequest('Valor inválido');
  return Math.round(n * 100) / 100;
}

export async function salvarConfig(empresaId, { valorPadrao, valoresPorTipo }) {
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (valorPadrao !== undefined) patch.valorPadrao = valorValido(valorPadrao);
  if (valoresPorTipo !== undefined) {
    patch.valoresPorTipo = Object.fromEntries(
      Object.entries(valoresPorTipo || {})
        .filter(([tipo, v]) => tipo && v !== '' && v != null)
        .map(([tipo, v]) => [tipo, valorValido(v)])
    );
  }
  await configRef(empresaId).set(patch, { merge: true });
  return obterConfig(empresaId);
}

export async function valorDaLimpeza(empresaId, quarto) {
  const c = await obterConfig(empresaId);
  if (quarto?.tipo && c.valoresPorTipo[quarto.tipo] != null) return c.valoresPorTipo[quarto.tipo];
  return c.valorPadrao;
}

/**
 * Totais por camareira das limpezas concluídas no período.
 * Índice composto necessário: limpezas (status ASC, concluidoEm ASC) — ver firestore.indexes.json
 */
export async function resumo(empresaId, { de, ate, camareiraId } = {}) {
  let q = tenantCollection(empresaId, 'limpezas').where('status', '==', 'concluida');
  if (de) q = q.where('concluidoEm', '>=', inicioDoDia(de));
  if (ate) q = q.where('concluidoEm', '<=', fimDoDia(ate));
  const snap = await q.get();

  const porCamareira = new Map();
  for (const doc of snap.docs) {
    const l = doc.data();
    if (camareiraId && l.camareiraId !== camareiraId) continue;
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
    totais: { quantidade: itens.reduce((s, i) => s + i.quantidade, 0), total: soma('total'), pago: soma('pago'), aPagar: soma('aPagar') },
  };
}
