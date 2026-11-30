// Regras operacionais da empresa (definidas pelo gestor).
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { badRequest } from '../utils/httpError.js';
import { MAX_FOTOS } from './fotos.service.js';
import { exigirAbaGestao } from './operationalManagement.service.js';

const ref = (empresaId) => tenantCollection(empresaId, 'config').doc('operacao');

const PADRAO = { minFotosConclusao: 1 };

export async function obterConfig(empresaId) {
  const doc = await ref(empresaId).get();
  return { ...PADRAO, ...(doc.exists ? doc.data() : {}), atualizadoEm: undefined };
}

export async function salvarConfig(empresaId, { minFotosConclusao }, user) {
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (minFotosConclusao !== undefined) {
    const n = Number(minFotosConclusao);
    if (!Number.isInteger(n) || n < 0 || n > MAX_FOTOS) throw badRequest(`Mínimo de fotos deve ser de 0 a ${MAX_FOTOS}`);
    patch.minFotosConclusao = n;
  }
  await db.runTransaction(async tx => {
    if (user) await exigirAbaGestao(empresaId, user, 'configuracoes', { tx });
    tx.set(ref(empresaId), patch, { merge: true });
  });
  return obterConfig(empresaId);
}
