// Local work evidence only. No credentials, HTTP, timers for the service, or job writes.
const memory = new Map(), validId = value => typeof value === 'string' && value.length > 0 && value.length <= 128;
export function newCaptureId() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2, '0')).join('');
}
export function createWorkDraftStore({ usuarioId, empresaId, indexedDB = globalThis.indexedDB } = {}) {
  if (!validId(usuarioId) || !validId(empresaId)) throw new TypeError('Identificação do atendimento inválida');
  let opening = null;
  const keyOf = (kind, id) => {
    if (!['limpeza', 'demanda'].includes(kind) || !validId(id)) throw new TypeError('Atendimento inválido');
    return [usuarioId, empresaId, kind, id].map(encodeURIComponent).join(':');
  };
  function database() {
    if (opening) return opening;
    opening = new Promise((resolve, reject) => {
      if (!indexedDB) return reject(Error('Armazenamento local indisponível'));
      let settled = false;
      const timer = setTimeout(() => { settled = true; reject(Error('Armazenamento local demorou')); }, 4000);
      const request = indexedDB.open('zanotto-work-drafts', 1);
      request.onupgradeneeded = () => { if (!request.result.objectStoreNames.contains('photos')) request.result.createObjectStore('photos', { keyPath: 'key' }); };
      request.onerror = request.onblocked = () => { clearTimeout(timer); if (!settled) { settled = true; reject(Error('Não foi possível abrir o armazenamento local')); } };
      request.onsuccess = () => {
        clearTimeout(timer); if (settled) { request.result.close(); return; } settled = true;
        request.result.onversionchange = () => { request.result.close(); opening = null; }; resolve(request.result);
      };
    }).catch(error => { opening = null; throw error; });
    return opening;
  }
  async function transaction(key, change) {
    const db = await database();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('photos', change ? 'readwrite' : 'readonly'), store = tx.objectStore('photos'); let result;
      const timer = setTimeout(() => { try { tx.abort(); } catch {} reject(Error('Armazenamento local demorou')); }, 4000);
      tx.oncomplete = () => { clearTimeout(timer); resolve(result); };
      tx.onerror = tx.onabort = () => { clearTimeout(timer); reject(tx.error || Error('Não foi possível salvar a foto local')); };
      const request = store.get(key);
      request.onsuccess = () => {
        result = change ? change(request.result || null) : request.result || null;
        if (change) { if (result) store.put(result); else store.delete(key); }
      };
    });
  }
  function valid(record, key) {
    return record?.key === key && record.usuarioId === usuarioId && record.empresaId === empresaId
      && /^[a-f0-9]{32}$/.test(record.capturaId || '') && ['preview', 'ready'].includes(record.state)
      && record.blob instanceof Blob && record.blob.size > 0 && record.blob.size <= 5 * 1024 * 1024;
  }
  return {
    async read(kind, id) {
      const key = keyOf(kind, id), fallback = memory.get(key);
      try {
        const stored = await transaction(key);
        let record = stored;
        if (stored?.bytes instanceof ArrayBuffer) {
          const { bytes, mime, ...metadata } = stored;
          record = { ...metadata, blob: new Blob([bytes], { type: mime || 'image/jpeg' }) };
        }
        if (fallback && !fallback.persistent && (!record || fallback.updatedAt >= record.updatedAt)) return { ...fallback };
        if (!valid(record, key)) return null;
        const value = { ...record, persistent: true }; memory.set(key, value); return value;
      } catch { return fallback ? { ...fallback } : null; }
    },
    async save(kind, id, { blob, capturaId = newCaptureId(), state = 'preview' }) {
      const key = keyOf(kind, id), record = { key, usuarioId, empresaId, kind, id, blob, capturaId, state, updatedAt: Date.now() };
      if (!valid(record, key)) throw new TypeError('Foto local inválida');
      let persistent = false;
      try {
        // ArrayBuffer avoids WebKit's Blob/File backing-store failure while
        // keeping the same JPEG bytes and capture identity across app restarts.
        const { blob: image, ...metadata } = record;
        const stored = { ...metadata, bytes: await image.arrayBuffer(), mime: image.type };
        await transaction(key, () => stored); persistent = true;
      } catch {}
      const value = { ...record, persistent }; memory.set(key, value); return value;
    },
    async remove(kind, id, capturaId) {
      const key = keyOf(kind, id);
      try { await transaction(key, record => !record || record.capturaId === capturaId ? null : record); }
      catch { if (memory.get(key)?.capturaId === capturaId) memory.delete(key); return false; }
      if (memory.get(key)?.capturaId === capturaId) memory.delete(key);
      return true;
    },
  };
}
