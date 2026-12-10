import { pushCandidates, pushEligible, pushHash, pushAccount } from './push.policy.js';

/** All inputs are committed app data. This runner never calls or writes the PMS. */
export function createPushRunner({ claim, readOperation, commit, subscriptions, profile, deliver, remove, now = Date.now }) {
  return async function processCompany(empresaId) {
    const lease = await claim(empresaId, now());
    if (!lease) return { skipped: true };
    const candidates = pushCandidates({ ...await readOperation(empresaId), now: now() });
    const fresh = await commit(empresaId, lease, candidates, now());
    if (!fresh.length) return { sent: 0 };
    const devices = await subscriptions(empresaId), profiles = new Map();
    let sent = 0;
    for (const device of devices) {
      if (!profiles.has(device.uid)) profiles.set(device.uid, await profile(device.uid).catch(() => null));
      const user = profiles.get(device.uid), eligible = fresh.filter(item => pushEligible(item, user, empresaId));
      if (!eligible.length) continue;
      // Recheck the live device binding and operation before sending. Never send
      // a delayed assignment to its former owner after a reassignment/cancel.
      const current = new Map(pushCandidates({ ...await readOperation(empresaId), now: now() }).map(item => [item.key, item]));
      const selected = eligible.filter(item => current.has(item.key) && pushEligible(current.get(item.key), user, empresaId));
      if (!selected.length) continue;
      const management = selected.every(item => item.audience.management), first = selected[0];
      const payload = { title: selected.length === 1 ? first.title : `${selected.length} novidades na operação`,
        body: selected.length === 1 ? first.body : 'Novos serviços e prioridades aguardam você. Confira no aplicativo.',
        path: management ? first.kind === 'pedido-admin' ? '/servico-de-quarto' : '/demandas' : '/demandas',
        account: pushAccount(device.uid), empresaId, tag: 'zanotto-' + pushHash(selected.map(item => item.key).sort().join(':')).slice(0, 24) };
      try { if (await deliver(device, payload, selected)) sent++; }
      catch (error) { if ([404, 410].includes(error.statusCode)) await remove(device); }
    }
    return { sent };
  };
}
