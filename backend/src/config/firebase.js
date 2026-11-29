import admin from 'firebase-admin';
import { env } from './env.js';

if (!admin.apps.length) {
  const serviceAccount = env.firebaseServiceAccount();
  // Railway/variáveis de ambiente costumam escapar as quebras de linha da chave ("\\n" literal)
  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(/\\n/g, '\n');
  }
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    storageBucket: env.storageBucket || `${serviceAccount.project_id}.firebasestorage.app`,
  });
}

export const auth = admin.auth();
export const db = admin.firestore();
export const FieldValue = admin.firestore.FieldValue;
/** Bucket do Firebase Storage (fotos das limpezas). Só o backend acessa. */
export const bucket = () => admin.storage().bucket();

/**
 * Multi-empresa: todo dado de negócio fica em empresas/{empresaId}/{colecao}.
 * Use sempre este helper para nunca misturar dados entre empresas.
 */
export function tenantCollection(empresaId, nome) {
  if (!empresaId) throw new Error('empresaId obrigatório para acessar dados da empresa');
  return db.collection('empresas').doc(empresaId).collection(nome);
}
