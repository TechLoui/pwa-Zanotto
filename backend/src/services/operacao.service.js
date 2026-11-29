// Regras operacionais da empresa (definidas pelo gestor).
import { FieldValue, tenantCollection } from '../config/firebase.js';
import { badRequest } from '../utils/httpError.js';
import { MAX_FOTOS } from './fotos.service.js';

const ref = (empresaId) => tenantCollection(empresaId, 'config').doc('operacao');

const PADRAO = { minFotosConclusao: 1 };

export async function obterConfig(empresaId) {
  const doc = await ref(empresaId).get();
  return { ...PADRAO, ...(doc.exists ? doc.data() : {}), atualizadoEm: undefined };
}

export async function salvarConfig(empresaId, { minFotosConclusao }) {
  const patch = { atualizadoEm: FieldValue.serverTimestamp() };
  if (minFotosConclusao !== undefined) {
    const n = Number(minFotosConclusao);
    if (!Number.isInteger(n) || n < 0 || n > MAX_FOTOS) throw badRequest(`Mínimo de fotos deve ser de 0 a ${MAX_FOTOS}`);
    patch.minFotosConclusao = n;
  }
  await ref(empresaId).set(patch, { merge: true });
  return obterConfig(empresaId);
}
