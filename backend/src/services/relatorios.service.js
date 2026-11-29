import { db, tenantCollection } from '../config/firebase.js';
import { createProductivityReportReader } from './relatorios.produtividade.js';
import { anexarTipos } from './tiposFuncionario.service.js';

// This service has no dependency on PMS clients, notification senders or write paths.
export const produtividade = createProductivityReportReader({
  collectionFor: tenantCollection,
  companyFor: async empresaId => (await db.collection('empresas').doc(empresaId).get()).data() || {},
  usersFor: async empresaId => {
    const snapshot = await db.collection('usuarios').where('empresaId', '==', empresaId).select('nome', 'role', 'ativo', 'tipoFuncionarioId', 'tipoFuncionarioNome').get();
    return anexarTipos(empresaId, snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })));
  },
});
