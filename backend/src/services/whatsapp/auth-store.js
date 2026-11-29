import { createHash } from 'node:crypto';

const BATCH_SIZE = 400;
const error = operation => Object.assign(new Error(`Não foi possível ${operation} a sessão de WhatsApp`), { code: 'WHATSAPP_AUTH_STORE_FAILED' });
const keyId = (type, id) => createHash('sha256').update(JSON.stringify([type, id])).digest('hex');

function validKey(type, id) {
  if (typeof type !== 'string' || !type || type.length > 128
    || typeof id !== 'string' || !id || id.length > 2048) throw error('acessar');
}

/**
 * Firebase/crypto are supplied by the backend wrapper; importing this module does
 * not load environment files, create a Firebase app or establish a connection.
 * Only the optional Baileys codec defaults are loaded lazily.
 */
export async function createFirestoreAuthStore(empresaId, deps = {}) {
  if (typeof empresaId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(empresaId)) throw error('acessar');
  const { db, encrypt, decrypt } = deps;
  if (typeof db?.collection !== 'function' || typeof db?.batch !== 'function'
    || typeof encrypt !== 'function' || typeof decrypt !== 'function') throw error('acessar');
  let { initAuthCreds, BufferJSON, proto } = deps;
  if (!initAuthCreds || !BufferJSON || !proto) {
    const sdk = await import('@whiskeysockets/baileys');
    initAuthCreds ||= sdk.initAuthCreds;
    BufferJSON ||= sdk.BufferJSON;
    proto ||= sdk.proto;
  }
  if (typeof initAuthCreds !== 'function' || typeof BufferJSON?.replacer !== 'function'
    || typeof BufferJSON?.reviver !== 'function') throw error('acessar');

  const root = db.collection('empresas').doc(empresaId).collection('config').doc('whatsapp_auth');
  const keys = root.collection('keys');
  const encode = value => {
    const text = JSON.stringify(value, BufferJSON.replacer);
    if (typeof text !== 'string') throw error('salvar');
    const dataEnc = encrypt(text);
    if (typeof dataEnc !== 'string' || !dataEnc) throw error('salvar');
    return { dataEnc };
  };
  const decode = doc => {
    if (!doc.exists) return undefined;
    const dataEnc = doc.data()?.dataEnc;
    if (typeof dataEnc !== 'string' || !dataEnc) throw error('ler');
    return JSON.parse(decrypt(dataEnc), BufferJSON.reviver);
  };

  let creds, hasCredentials;
  try {
    const doc = await root.get();
    hasCredentials = doc.exists;
    creds = doc.exists ? decode(doc) : await initAuthCreds();
    if (!creds || typeof creds !== 'object' || Array.isArray(creds)) throw error('ler');
  } catch { throw error('ler'); }

  let closed = false;
  let pending = Promise.resolve();
  let clearing;
  function enqueue(work) {
    if (closed) return Promise.resolve(false);
    const result = pending.then(work);
    // An individual caller receives its failure, but does not poison later work.
    pending = result.catch(() => {});
    return result;
  }
  const missing = ids => Object.fromEntries(ids.map(id => [id, undefined]));

  const state = {
    creds,
    keys: {
      async get(type, ids) {
        if (!Array.isArray(ids)) throw error('acessar');
        ids.forEach(id => validKey(type, id));
        if (!ids.length || closed) return missing(ids);
        await pending;
        if (closed) return missing(ids);
        try {
          const values = [];
          for (let offset = 0; offset < ids.length; offset += BATCH_SIZE) {
            const slice = ids.slice(offset, offset + BATCH_SIZE);
            const refs = slice.map(id => keys.doc(keyId(type, id)));
            const docs = typeof db.getAll === 'function' ? await db.getAll(...refs)
              : await Promise.all(refs.map(ref => ref.get()));
            docs.forEach((doc, index) => {
              let value = decode(doc);
              if (type === 'app-state-sync-key' && value !== undefined) {
                value = proto.Message.AppStateSyncKeyData.fromObject(value);
              }
              values.push([slice[index], value]);
            });
          }
          return Object.fromEntries(values);
        } catch { throw error('ler'); }
      },
      async set(data) {
        if (closed) return false;
        let changes;
        try {
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw error('salvar');
          changes = Object.entries(data).flatMap(([type, entries]) => {
            if (!entries || typeof entries !== 'object' || Array.isArray(entries)) throw error('salvar');
            return Object.entries(entries).flatMap(([id, value]) => {
              validKey(type, id);
              if (value === undefined) return [];
              return [{ ref: keys.doc(keyId(type, id)), fields: value === null ? null : encode(value) }];
            });
          });
        } catch { throw error('salvar'); }
        // Capture encrypted values before enqueueing: later mutations of SDK
        // buffers/objects cannot change a previously accepted persistence call.
        return enqueue(async () => {
          try {
            for (let offset = 0; offset < changes.length; offset += BATCH_SIZE) {
              const batch = db.batch();
              for (const change of changes.slice(offset, offset + BATCH_SIZE)) {
                if (change.fields === null) batch.delete(change.ref);
                else batch.set(change.ref, change.fields);
              }
              await batch.commit();
            }
            return true;
          } catch { throw error('salvar'); }
        });
      },
    },
  };

  function saveCreds() {
    if (closed) return Promise.resolve(false);
    let fields;
    try { fields = encode(state.creds); }
    catch { return Promise.reject(error('salvar')); }
    return enqueue(async () => {
      try {
        await root.set(fields, { merge: true });
        hasCredentials = true;
        return true;
      } catch { throw error('salvar'); }
    });
  }

  function close() {
    // Already accepted writes drain in order; callbacks arriving after this
    // boundary are no-ops. clear() waits this same queue before removing data.
    closed = true;
    return pending;
  }

  function clear() {
    if (clearing) return clearing;
    closed = true;
    clearing = (async () => {
      await pending;
      try {
        while (true) {
          const snapshot = await keys.limit(BATCH_SIZE).get();
          if (!snapshot.docs.length) break;
          const batch = db.batch();
          snapshot.docs.forEach(doc => batch.delete(doc.ref));
          await batch.commit();
        }
        await root.delete();
        hasCredentials = false;
      } catch { throw error('apagar'); }
    })().catch(failure => {
      // A temporary storage failure may be retried, while the store stays closed.
      clearing = undefined;
      throw failure;
    });
    return clearing;
  }

  return { state, saveCreds, clear, close, get hasCredentials() { return hasCredentials; } };
}
