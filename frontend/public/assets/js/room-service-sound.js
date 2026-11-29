// Short, user-provided chime. This module never reads business APIs or guest data.
const MAX_IDS = 512, RETENTION_MS = 7 * 86400000;
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,256}$/.test(value);

export function createRoomServiceSound({ usuarioId, empresaId, role = 'camareira', soundUrl, onBlocked = () => {} }) {
  if (![usuarioId, empresaId].every(validId) || !['camareira', 'gestor', 'super_admin'].includes(role) || typeof soundUrl !== 'string' || !soundUrl) throw new TypeError('Informe o acesso, a propriedade e o som do aviso.');
  const key = `zanotto:room-service:sound:v1:${encodeURIComponent(usuarioId)}:${encodeURIComponent(empresaId)}:${role}`;
  let active = false, destroyed = false, generation = 0, fresh = false, latest = new Set(), memory = null;
  let context = null, buffer = null, bufferPromise = null, unlockPromise = null, mediaFailed = false, userUnlocked = false, blocked = false;
  let serial = Promise.resolve();
  const sources = new Set(), controllers = new Set();
  const allowed = () => active && !destroyed && !document.hidden && navigator.onLine !== false;
  const current = version => allowed() && fresh && generation === version;
  function reportBlocked(value) { value = Boolean(value); if (blocked === value) return; blocked = value; try { onBlocked(value); } catch {} }
  function read() {
    let value = memory;
    try { const stored = localStorage.getItem(key); value = stored ? JSON.parse(stored) : memory; } catch {}
    const cutoff = Date.now() - RETENTION_MS;
    if (!value || value.v !== 1 || value.seeded !== true || !Array.isArray(value.seen) || !Array.isArray(value.pending)) return { v: 1, seeded: false, seen: [], pending: [] };
    const seen = value.seen.filter(pair => Array.isArray(pair) && validId(pair[0]) && Number.isFinite(pair[1]) && pair[1] >= cutoff).slice(-MAX_IDS);
    const known = new Set(seen.map(pair => pair[0]));
    return { v: 1, seeded: true, seen, pending: [...new Set(value.pending.filter(id => validId(id) && known.has(id)))].slice(-MAX_IDS) };
  }
  function save(value) { memory = value; try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
  function locked(callback) {
    const execute = () => navigator.locks?.request ? navigator.locks.request(key, callback) : callback();
    const result = serial.then(execute, execute); serial = result.catch(() => {}); return result;
  }
  function deadline(promise, milliseconds) {
    let timer;
    return Promise.race([promise, new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('Sound timeout')), milliseconds); })]).finally(() => clearTimeout(timer));
  }
  function loadBuffer() {
    if (buffer) return Promise.resolve(buffer);
    if (bufferPromise) return bufferPromise;
    if (mediaFailed || !context) return Promise.reject(new Error('Sound needs an explicit retry'));
    const audioContext = context, controller = new AbortController(); controllers.add(controller);
    const timeout = setTimeout(() => controller.abort(), 10000);
    bufferPromise = (async () => {
      const response = await fetch(soundUrl, { signal: controller.signal, credentials: 'same-origin', cache: 'force-cache' });
      if (!response.ok) throw new Error('Sound unavailable');
      const bytes = await response.arrayBuffer();
      const decoded = await audioContext.decodeAudioData(bytes);
      if (destroyed || audioContext !== context) throw new Error('Sound closed');
      buffer = decoded; return decoded;
    })().catch(error => { if (!destroyed && active) mediaFailed = true; throw error; })
      .finally(() => { clearTimeout(timeout); controllers.delete(controller); bufferPromise = null; });
    return bufferPromise;
  }
  async function ring(version) {
    if (!current(version)) return false;
    let state = read(), pending = state.pending.filter(id => latest.has(id));
    if (!pending.length) { reportBlocked(false); return false; }
    if (!context || context.state !== 'running' || mediaFailed) { reportBlocked(true); return false; }
    try {
      const decoded = await loadBuffer();
      if (!current(version) || context.state !== 'running') return false;
      // A second tab may have consumed the same persisted batch while media loaded.
      state = read(); pending = state.pending.filter(id => latest.has(id));
      if (!pending.length) { reportBlocked(false); return false; }
      const source = context.createBufferSource(); source.buffer = decoded; source.loop = false; source.connect(context.destination);
      source.onended = () => { sources.delete(source); try { source.disconnect(); } catch {} };
      // Starting is synchronous. Persist only after it succeeds, inside the same Web Lock.
      source.start(0); sources.add(source);
      save({ ...state, pending: state.pending.filter(id => !pending.includes(id)) }); reportBlocked(false); return true;
    } catch { if (current(version)) reportBlocked(true); return false; }
  }
  function observe(items) {
    if (!allowed() || !Array.isArray(items)) return Promise.resolve(false);
    const version = generation;
    const observed = new Set(items.filter(item => validId(item?.id) && item.status === 'aguardando_aceite' && (role !== 'camareira' || item.podeAceitar === true)).map(item => item.id));
    latest = observed;
    fresh = true;
    return locked(async () => {
      if (!current(version)) return false;
      const state = read(), now = Date.now(), seen = new Map(state.seen);
      const added = [...observed].filter(id => !seen.has(id));
      for (const id of observed) seen.set(id, now);
      const retained = [...seen].slice(-MAX_IDS), retainedIds = new Set(retained.map(pair => pair[0]));
      save({ v: 1, seeded: true, seen: retained, pending: state.seeded ? [...new Set([...state.pending, ...added])].filter(id => latest.has(id) && retainedIds.has(id)).slice(-MAX_IDS) : [] });
      return ring(version);
    });
  }
  async function unlock({ retryMedia = true } = {}) {
    if (!allowed()) return false;
    if (unlockPromise) return unlockPromise;
    const version = generation;
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) { reportBlocked(read().pending.some(id => latest.has(id))); return false; }
      if (!context || context.state === 'closed') context = new AudioContextClass();
      // resume() is invoked synchronously from the click/key gesture, before any fetch/await.
      const resumed = context.state === 'running' ? Promise.resolve() : context.resume();
      if (retryMedia) mediaFailed = false;
      unlockPromise = (async () => {
        try {
          await deadline(resumed, 3000);
          if (!allowed() || generation !== version) return false;
          userUnlocked = context.state === 'running';
          if (!userUnlocked) { reportBlocked(fresh && read().pending.some(id => latest.has(id))); return false; }
          if (!fresh) return true;
          return await locked(() => ring(version));
        } catch { if (allowed() && generation === version) reportBlocked(fresh && read().pending.some(id => latest.has(id))); return false; }
        finally { unlockPromise = null; }
      })();
      return unlockPromise;
    } catch { reportBlocked(fresh && read().pending.some(id => latest.has(id))); return false; }
  }
  function stopSources() { for (const source of sources) { try { source.stop(); source.disconnect(); } catch {} } sources.clear(); }
  function suspend() {
    active = false; fresh = false; generation += 1; latest = new Set(); stopSources(); reportBlocked(false);
    for (const controller of controllers) controller.abort();
    if (context?.state === 'running') Promise.resolve(context.suspend()).catch(() => {});
  }
  function resume() {
    if (destroyed || active) return;
    active = true; generation += 1; fresh = false;
    if (userUnlocked && context?.state === 'suspended') {
      const version = generation;
      Promise.resolve(context.resume()).then(() => { if (current(version)) return locked(() => ring(version)); }).catch(() => {});
    }
  }
  const gesture = event => { if (event.type !== 'keydown' || ['Enter', ' ', 'Spacebar'].includes(event.key)) void unlock({ retryMedia: false }); };
  const hidden = () => { if (document.hidden) suspend(); };
  const storageChanged = event => { if (event.key === key && !read().pending.length) reportBlocked(false); };
  document.addEventListener('click', gesture, { capture: true }); document.addEventListener('keydown', gesture, { capture: true });
  document.addEventListener('visibilitychange', hidden); window.addEventListener('offline', suspend); window.addEventListener('pagehide', suspend); window.addEventListener('storage', storageChanged);
  function destroy() {
    if (destroyed) return; suspend(); destroyed = true;
    document.removeEventListener('click', gesture, { capture: true }); document.removeEventListener('keydown', gesture, { capture: true }); document.removeEventListener('visibilitychange', hidden);
    window.removeEventListener('offline', suspend); window.removeEventListener('pagehide', suspend); window.removeEventListener('storage', storageChanged);
    if (context && context.state !== 'closed') Promise.resolve(context.close()).catch(() => {});
  }
  return { observe, unlock, suspend, resume, destroy };
}
