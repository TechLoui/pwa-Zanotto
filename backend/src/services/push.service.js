import webpush from 'web-push';
import { randomUUID } from 'node:crypto';
import { db, FieldValue, tenantCollection } from '../config/firebase.js';
import { env } from '../config/env.js';
import { encrypt, decrypt } from '../utils/crypto.js';
import { badRequest, forbidden, HttpError } from '../utils/httpError.js';
import { listar as listarQuartos } from './quartos.service.js';
import { exigirPermissaoOperacional } from './tiposFuncionario.service.js';
import { pushEligible } from './push.policy.js';
import { configAtual } from './servicoQuarto.validation.js';
import { createPushRunner } from './push.runner.js';
import { pushHash, pushAccount, validatePushSubscription } from './push.policy.js';

const devices = () => db.collection('push_aparelhos');
const stateRef = id => tenantCollection(id, 'config').doc('push_operacao');
let keysPromise;
export function pushKeys() {
  return keysPromise ||= db.runTransaction(async tx => {
    const ref = db.collection('sistema').doc('web_push'), doc = await tx.get(ref);
    if (doc.exists) {
      const data = doc.data();
      // A missing/damaged existing key must never silently rotate subscriptions.
      if (!data.publicKey || !data.privateKeyEnc) throw Error('Web Push configuration unavailable');
      return { subject: data.subject, publicKey: data.publicKey, privateKey: decrypt(data.privateKeyEnc) };
    }
    const keys = { ...webpush.generateVAPIDKeys(), subject: new URL(env.publicAppUrl).origin };
    tx.create(ref, { publicKey: keys.publicKey, privateKeyEnc: encrypt(keys.privateKey), subject: keys.subject, criadoEm: FieldValue.serverTimestamp() });
    return keys;
  }).catch(error => { keysPromise = null; throw error; });
}

export async function requirePushAccess(empresaId, user) {
  const doc = await db.collection('usuarios').doc(user.uid).get(), profile = doc.data();
  if (!doc.exists || profile.ativo !== true || profile.role !== user.role
    || user.role !== 'super_admin' && profile.empresaId !== empresaId) throw forbidden('Seu acesso à propriedade foi alterado');
}
export async function pushConfig(user) {
  const { publicKey } = await pushKeys();
  return { publicKey, account: pushAccount(user.uid) };
}
export async function registerPush(empresaId, user, input) {
  let subscription;
  try { subscription = validatePushSubscription(input?.subscription); } catch (error) { throw badRequest(error.message); }
  await pushKeys();
  const id = pushHash(subscription.endpoint), ref = devices().doc(id);
  const owned = await devices().where('uid', '==', user.uid).get();
  if (owned.docs.filter(doc => doc.data().ativo === true && doc.id !== id).length >= 10) throw new HttpError(429, 'Limite de aparelhos atingido para esta conta');
  // Seed the shared baseline before enabling the first device, avoiding an old-work alert storm.
  await processPushCompany(empresaId);
  await db.runTransaction(async tx => {
    const previous = await tx.get(ref), value = previous.data();
    tx.set(ref, { uid: user.uid, empresaId, ativo: true, subscriptionEnc: encrypt(JSON.stringify(subscription)),
      vinculo: value?.uid === user.uid && value?.empresaId === empresaId ? value.vinculo || randomUUID() : randomUUID(), atualizadoEm: FieldValue.serverTimestamp(),
      criadoEm: value?.uid === user.uid ? value.criadoEm || FieldValue.serverTimestamp() : FieldValue.serverTimestamp() });
  });
  return { id, account: pushAccount(user.uid), ativo: true };
}
export async function unregisterPush(user, id) {
  if (!/^[a-f0-9]{64}$/.test(id || '')) throw badRequest('Aparelho inválido');
  await db.runTransaction(async tx => {
    const ref = devices().doc(id), doc = await tx.get(ref);
    if (doc.exists && doc.data().uid === user.uid) tx.delete(ref);
  });
  return { ativo: false };
}

const list = snapshot => snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
export async function readPushOperation(empresaId) {
  const col = name => tenantCollection(empresaId, name);
  const [rooms, demands, requests, cancellations, config] = await Promise.all([
    listarQuartos(empresaId), col('demandas').where('status', '==', 'pendente').limit(300).get(),
    col('pedidos_quarto').where('status', 'in', ['aguardando_aceite', 'aceito']).limit(300).get(),
    col('cancelamentos_direcionados').where('status', '==', 'pendente').limit(100).get(), col('config').doc('servico_quarto').get(),
  ]);
  return { rooms, demands: list(demands), requests: list(requests), cancellations: list(cancellations), config: configAtual(config.data()) };
}

export const processPushCompany = createPushRunner({
  async claim(id, now) {
    return db.runTransaction(async tx => {
      const ref = stateRef(id), doc = await tx.get(ref), data = doc.data() || {};
      if (data.leaseAte?.toMillis?.() > now) return null;
      const token = randomUUID(); tx.set(ref, { lease: token, leaseAte: new Date(now + 120000) }, { merge: true });
      return token;
    });
  },
  readOperation: readPushOperation,
  async commit(id, lease, candidates, now) {
    return db.runTransaction(async tx => {
      const ref = stateRef(id), doc = await tx.get(ref), data = doc.data();
      if (data?.lease !== lease) return [];
      const seen = Object.fromEntries(Object.entries(data.seen || {}).filter(([, at]) => at > now - 7 * 86400000));
      const fresh = candidates.filter(item => !seen[item.key]);
      for (const item of candidates) seen[item.key] = now;
      const bounded = Object.fromEntries(Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, 4000));
      tx.set(ref, { initialized: true, seen: bounded, lease: null, leaseAte: null, atualizadoEm: new Date(now) });
      return data.initialized === true ? fresh : [];
    });
  },
  async subscriptions(empresaId) {
    const company = await db.collection('empresas').doc(empresaId).get();
    if (company.data()?.ativo !== true) return [];
    return list(await devices().where('empresaId', '==', empresaId).get()).filter(device => device.ativo === true);
  },
  async profile(uid) {
    const doc = await db.collection('usuarios').doc(uid).get();
    if (!doc.exists) return null;
    const user = { uid, ...doc.data() };
    if (user.role === 'camareira') return exigirPermissaoOperacional(user.empresaId, uid);
    return user;
  },
  async deliver(device, payload, selected) {
    const [current, user, company] = await Promise.all([devices().doc(device.id).get(), db.collection('usuarios').doc(device.uid).get(), db.collection('empresas').doc(device.empresaId).get()]);
    const live = current.data(), profile = user.data();
    if (live?.ativo !== true || live.vinculo !== device.vinculo || live.uid !== device.uid || live.empresaId !== device.empresaId
      || profile?.ativo !== true || profile.role !== 'super_admin' && profile.empresaId !== device.empresaId || company.data()?.ativo !== true) return false;
    let authorized = { uid: device.uid, ...profile };
    if (profile.role === 'camareira') {
      try { authorized = await exigirPermissaoOperacional(device.empresaId, device.uid); } catch { return false; }
    }
    if (!selected.every(candidate => pushEligible(candidate, authorized, device.empresaId))) return false;
    const subscription = validatePushSubscription(JSON.parse(decrypt(live.subscriptionEnc)));
    await webpush.sendNotification(subscription, JSON.stringify(payload), { vapidDetails: await pushKeys(), TTL: 300, urgency: 'high', timeout: 8000 });
    return true;
  },
  async remove(device) {
    await db.runTransaction(async tx => {
      const ref = devices().doc(device.id), doc = await tx.get(ref);
      if (doc.data()?.vinculo === device.vinculo) tx.delete(ref);
    });
  },
});

export async function processPush() {
  const active = await devices().where('ativo', '==', true).limit(1000).get();
  for (const id of new Set(active.docs.map(doc => doc.data().empresaId))) {
    try { await processPushCompany(id); } catch { console.warn('[push] Avisos da propriedade serão conferidos no próximo intervalo.'); }
  }
}
