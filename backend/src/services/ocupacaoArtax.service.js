/** Shared read-only Artax occupancy mirror. Never writes PMS or active work documents. */
import { randomUUID, createHash } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { obterArtax } from './integracao.service.js';
import { createSharedOccupancyMirror, OCUPACAO_RETRY_MS, OCUPACAO_MAX_AGE_MS } from './ocupacaoQuartos.js';

const ref = empresaId => tenantCollection(empresaId, 'config').doc('ocupacao_atual');
const companyRef = empresaId => db.collection('empresas').doc(empresaId);
const integrationRef = empresaId => tenantCollection(empresaId, 'integracoes').doc('artax');
const epoch = value => value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : Date.parse(value || ''));
const versionTime = value => Number.isFinite(epoch(value)) ? epoch(value) : null;
const configured = data => data?.ativo === true && ((data.authMode || 'api_key') === 'legacy' ? Boolean(data.clientIdEnc && data.clientSecretEnc) : (data.authMode || 'api_key') === 'api_key' && Boolean(data.apiKeyEnc));
const identity = data => createHash('sha256').update(JSON.stringify([data?.authMode || 'api_key', data?.apiKeyEnc || null, data?.clientIdEnc || null, data?.clientSecretEnc || null])).digest('hex');
const matches = (company, source, lease) => company?.ativo === true && configured(source)
  && identity(source) === lease.integrationIdentity && versionTime(source.atualizadoEm) === lease.integrationUpdatedAt;

/** Recheck inside the work transaction; a credential/deactivation change fences older snapshots. */
export const ocupacaoFonteValida = (snapshot, company, source) => company?.ativo === true && configured(source)
  && snapshot?.fonteIdentidade === identity(source) && snapshot?.fonteAtualizadaEm === versionTime(source.atualizadoEm);

export function createOccupancyMirrorService({ now = Date.now, integration = obterArtax } = {}) {
  return createSharedOccupancyMirror({ now, integration,
    async unavailable(empresaId) {
      const pointer = ref(empresaId);
      return db.runTransaction(async tx => {
        const state = await tx.get(pointer); if (!state.exists) return null;
        tx.update(pointer, { completa: false, erroAtualizacao: 'Integração de ocupação indisponível.' });
        return { ...state.data(), completa: false };
      });
    },
    async claim(empresaId, { now: time, refreshMs, integration }) {
      const pointer = ref(empresaId), token = randomUUID();
      return db.runTransaction(async tx => {
        const [state, company, source] = await tx.getAll(pointer, companyRef(empresaId), integrationRef(empresaId));
        const data = state.data(), current = source.data(), sourceIdentity = identity(current), sourceVersion = versionTime(current?.atualizadoEm);
        if (company.data()?.ativo !== true || !configured(current)
          || integration?.config && (identity(integration.config) !== sourceIdentity || versionTime(integration.config.atualizadoEm) !== sourceVersion)) {
          if (data) tx.update(pointer, { completa: false, erroAtualizacao: 'Integração de ocupação indisponível.' });
          return { claimed: false, nextAt: time + refreshMs, snapshot: null };
        }
        const nextAt = epoch(data?.proximaTentativaEm);
        if (data?.fonteIdentidade === sourceIdentity && data?.fonteAtualizadaEm === sourceVersion && Number.isFinite(nextAt) && nextAt > time) return { claimed: false, nextAt, snapshot: data };
        // Reserve before HTTP across restarts/processes. The source is at most three pages.
        tx.set(pointer, { tentativaEm: new Date(time), proximaTentativaEm: new Date(time + OCUPACAO_RETRY_MS), leaseId: token,
          fonteIdentidade: sourceIdentity, fonteAtualizadaEm: sourceVersion,
          ...(data?.fonteIdentidade !== sourceIdentity || data?.fonteAtualizadaEm !== sourceVersion ? { completa: false } : {}) }, { merge: true });
        return { claimed: true, token, observadoEm: time, integrationIdentity: sourceIdentity, integrationUpdatedAt: sourceVersion };
      });
    },
    async capture(empresaId) {
      const rooms = await tenantCollection(empresaId, 'quartos').select('artaxId', 'numero', 'nome', 'ativo').limit(500).get();
      if (rooms.size >= 500) throw Error('Occupancy room limit exceeded');
      return rooms.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },
    async save(empresaId, result, lease, time, refreshMs) {
      const pointer = ref(empresaId);
      await db.runTransaction(async tx => {
        const [state, company, source] = await tx.getAll(pointer, companyRef(empresaId), integrationRef(empresaId));
        const data = state.data(); if (data?.leaseId !== lease.token || epoch(data.observadoEm) > lease.observadoEm) return;
        const valid = matches(company.data(), source.data(), lease) && time >= lease.observadoEm && time - lease.observadoEm < OCUPACAO_MAX_AGE_MS;
        const patch = { completa: valid && result?.completa === true, observadoEm: new Date(lease.observadoEm),
          proximaTentativaEm: new Date(time + (valid ? refreshMs : OCUPACAO_RETRY_MS)), erroAtualizacao: valid ? null : 'Não foi possível confirmar a ocupação atual.' };
        if (patch.completa) Object.assign(patch, { quartos: result.quartos, unidades: result.unidades, dia: result.dia, paginas: result.paginas, paginasSaidas: result.paginasSaidas || 0,
          historicosSemConfirmacao: result.historicosSemConfirmacao || 0, atualizadoEm: FieldValue.serverTimestamp() });
        // update replaces the complete room map instead of recursively retaining removed units.
        tx.update(pointer, patch);
      });
      return (await pointer.get()).data();
    },
    async failed(empresaId, lease, time, retryMs) {
      const pointer = ref(empresaId);
      await db.runTransaction(async tx => {
        const state = await tx.get(pointer); if (state.data()?.leaseId !== lease.token) return;
        tx.update(pointer, { completa: false, erroAtualizacao: 'Ocupação indisponível. A consulta será tentada novamente depois.',
          falhaEm: FieldValue.serverTimestamp(), proximaTentativaEm: new Date(time + retryMs) });
      });
      return (await pointer.get()).data();
    },
  });
}

const sharedMirror = createOccupancyMirrorService();
export const refreshSharedOccupancy = (empresaId, _options = {}) => sharedMirror(empresaId);
export const refreshSharedOccupancyInBackground = empresaId => sharedMirror(empresaId, { awaitCompletion: true });
