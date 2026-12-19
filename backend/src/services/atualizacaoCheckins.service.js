/** A bounded, shared arrival refresh. This never runs the full PMS sync. */
import { randomUUID } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { obterArtax } from './integracao.service.js';
import { createUpcomingCheckinReader, createUpcomingSnapshotRefresher, precisaAtualizarCheckins, CHECKIN_RETRY_MS } from './proximosCheckins.js';

const ref = empresaId => tenantCollection(empresaId, 'config').doc('proximos_checkins');
const epoch = value => value?.toMillis?.() ?? Date.parse(value || '');
const read = createUpcomingCheckinReader();

export const atualizarProximosCheckins = createUpcomingSnapshotRefresher({
  integration: obterArtax,
  read,
  async claim(empresaId, { now, refreshMs, retryMs }) {
    const pointer = ref(empresaId), token = randomUUID();
    return db.runTransaction(async tx => {
      const current = await tx.get(pointer), snapshot = current.data();
      if (!precisaAtualizarCheckins(snapshot, now, refreshMs)) return { claimed: false, snapshot, nextAt: epoch(snapshot.atualizadoEm) + refreshMs };
      const nextAt = epoch(snapshot?.proximaTentativaEm);
      if (Number.isFinite(nextAt) && nextAt > now) return { claimed: false, snapshot, nextAt };
      tx.set(pointer, { tentativaAutomaticaEm: new Date(now), proximaTentativaEm: new Date(now + retryMs), atualizacaoId: token }, { merge: true });
      return { claimed: true, token, observadoEm: now };
    });
  },
  async save(empresaId, result, lease, now) {
    const pointer = ref(empresaId);
    await db.runTransaction(async tx => {
      const current = await tx.get(pointer), snapshot = current.data();
      if (snapshot?.atualizacaoId !== lease.token || epoch(snapshot.observadoEm) > lease.observadoEm) return;
      const patch = { completa: result?.completa === true, observadoEm: new Date(lease.observadoEm), tentativaEm: FieldValue.serverTimestamp(),
        proximaTentativaEm: new Date(now + CHECKIN_RETRY_MS), erroAtualizacao: result?.completa === true ? null : 'Não foi possível confirmar todas as próximas entradas.' };
      if (result?.completa === true) Object.assign(patch, { quartos: result.quartos || {}, inicio: result.inicio, fim: result.fim, incluiPreReservas: result.incluiPreReservas === true,
        atualizadoEm: FieldValue.serverTimestamp(), motivo: null });
      else patch.motivo = patch.erroAtualizacao;
      // update replaces the entire `quartos` map. merge:true would recursively
      // retain cancelled/absent arrivals and wrongly make them look fresh.
      tx.update(pointer, patch);
    });
    return (await pointer.get()).data();
  },
  async failed(empresaId, lease, now, retryMs) {
    const pointer = ref(empresaId);
    await db.runTransaction(async tx => {
      const current = await tx.get(pointer);
      if (current.data()?.atualizacaoId !== lease.token) return;
      // A transport failure does not invalidate a previous complete snapshot;
      // the existing 24-hour projection still rejects expired dates.
      tx.set(pointer, { tentativaEm: FieldValue.serverTimestamp(), proximaTentativaEm: new Date(now + retryMs),
        erroAtualizacao: 'Próximas entradas indisponíveis. A consulta será tentada novamente depois.' }, { merge: true });
    });
    return (await pointer.get()).data();
  },
});
