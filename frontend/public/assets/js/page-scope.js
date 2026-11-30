// A cached page owns its UI resources. Authentication and the shared API/feed stay global.
let current = null;
export const currentPageScope = () => current;
export function runGlobal(fn, ...args) { const previous = current; current = null; try { return fn(...args); } finally { current = previous; } }
window.__zanottoOwnPageController = value => current ? current.own(value) : value;
const native = {
  add: EventTarget.prototype.addEventListener, remove: EventTarget.prototype.removeEventListener,
  timeout: globalThis.setTimeout.bind(globalThis), clearTimeout: globalThis.clearTimeout.bind(globalThis),
  interval: globalThis.setInterval.bind(globalThis), clearInterval: globalThis.clearInterval.bind(globalThis),
  frame: globalThis.requestAnimationFrame?.bind(globalThis), cancelFrame: globalThis.cancelAnimationFrame?.bind(globalThis),
  appendChild: Node.prototype.appendChild, append: Element.prototype.append, prepend: Element.prototype.prepend,
  documentQuery: Document.prototype.querySelector, documentQueryAll: Document.prototype.querySelectorAll,
};
const eventRecords = new WeakMap(), timerRecords = new Map();
let timerSequence = 0;
const capture = options => typeof options === 'boolean' ? options : Boolean(options?.capture);
const never = () => new Promise(() => {});

// Imported controllers use the real document; route their synchronous scoped
// callbacks to the same detached page as the factory's lexical document proxy.
for (const method of ['getElementById', 'querySelector', 'querySelectorAll', 'getElementsByClassName', 'getElementsByTagName', 'getElementsByName']) {
  const original = Document.prototype[method];
  Document.prototype[method] = function(...args) {
    return current && this === document ? current.document[method](...args) : original.apply(this, args);
  };
}

EventTarget.prototype.addEventListener = function(type, listener, options) {
  return current && listener ? current.listen(this, type, listener, options) : native.add.call(this, type, listener, options);
};
EventTarget.prototype.removeEventListener = function(type, listener, options) {
  const record = [...(eventRecords.get(this) || [])].find(item => item.type === type && item.listener === listener && item.capture === capture(options));
  if (record) record.remove();
  return native.remove.call(this, type, listener, options);
};
function rememberPortal(parent, nodes) {
  if (!current || current.disposed || parent !== document.body) return;
  for (const node of nodes) {
    if (node instanceof DocumentFragment) { rememberPortal(parent, [...node.children]); continue; }
    if (node instanceof Element) { current.portals.add(node); node.dataset.pageScope = current.id; }
  }
}
const appendTarget = parent => current && !current.active && parent === document.body ? current.portalHost : parent;
Node.prototype.appendChild = function(node) { rememberPortal(this, [node]); return native.appendChild.call(appendTarget(this), node); };
Element.prototype.append = function(...nodes) { rememberPortal(this, nodes); return native.append.apply(appendTarget(this), nodes); };
Element.prototype.prepend = function(...nodes) { rememberPortal(this, nodes); return native.prepend.apply(appendTarget(this), nodes); };

for (const [set, clear, kind] of [['setTimeout','clearTimeout','timeout'], ['setInterval','clearInterval','interval'], ['requestAnimationFrame','cancelAnimationFrame','frame']]) {
  if (!globalThis[set]) continue;
  globalThis[set] = function(callback, delay, ...args) { return current && typeof callback === 'function' ? current.schedule(kind, callback, delay, args) : native[kind](callback, delay, ...args); };
  globalThis[clear] = function(id) { const record = timerRecords.get(id); return record ? record.cancel() : (kind === 'frame' ? native.cancelFrame : native[clear])(id); };
}

const observerTypes = ['MutationObserver', 'ResizeObserver', 'IntersectionObserver'];
for (const type of observerTypes) {
  const Original = globalThis[type]; if (!Original) continue;
  globalThis[type] = class extends Original {
    constructor(callback, options) {
      const owner = current;
      super((...args) => { if (!owner) callback(...args); else if (owner.active && !owner.disposed) owner.run(callback, ...args); }, options);
      if (!owner) return;
      const targets = new Map(), originalObserve = this.observe.bind(this), originalDisconnect = this.disconnect.bind(this), originalUnobserve = this.unobserve?.bind(this);
      const record = { disconnect: originalDisconnect, resume() { for (const [target, args] of targets) originalObserve(target, ...args); }, dispose() { originalDisconnect(); targets.clear(); } };
      owner.observers.add(record);
      this.observe = (target, ...args) => { targets.set(target, args); if (owner.active && !owner.disposed) originalObserve(target, ...args); };
      this.disconnect = () => { targets.clear(); originalDisconnect(); };
      if (originalUnobserve) this.unobserve = target => { targets.delete(target); originalUnobserve(target); };
    }
  };
}

export function createPageScope({ id, config, root }) {
  if (!root || !id) throw new TypeError('Página sem contexto de navegação.');
  const listeners = new Set(), timers = new Set(), subscriptions = new Set(), destroyers = new Set(), bindings = new WeakMap(), returnedObjects = new WeakMap();
  let active = false, disposed = false, generation = 0, waiters = [];
  const portals = new Set(), observers = new Set();
  const scope = {
    id: String(id), config, root, portals, observers, portalHost: document.createDocumentFragment(), own: value => wrapReturn(value),
    get active() { return active; }, get disposed() { return disposed; },
    get stats() { return { active, disposed, generation, listeners: listeners.size, timers: timers.size, observers: observers.size, subscriptions: subscriptions.size, portals: portals.size, waiters: waiters.length }; },
    run(fn, ...args) { if (disposed) return; const previous = current; current = scope; try { return fn(...args); } finally { current = previous; } },
    listen(target, type, listener, options) {
      if (disposed || !listener || options?.signal?.aborted) return;
      let all = eventRecords.get(target); if (!all) eventRecords.set(target, all = new Set());
      if ([...all].some(item => item.type === type && item.listener === listener && item.capture === capture(options))) return;
      const record = { target, type, listener, capture: capture(options), once: Boolean(options?.once), invoke(event, force = false) {
        if (disposed || !active && !force) return;
        if (record.once) record.remove();
        return scope.run(() => typeof listener === 'function' ? listener.call(target, event) : listener.handleEvent.call(listener, event));
      }, remove() { native.remove.call(target, type, wrapped, record.capture); listeners.delete(record); all.delete(record); if (options?.signal) native.remove.call(options.signal, 'abort', record.remove); } };
      const wrapped = event => record.invoke(event);
      listeners.add(record); all.add(record);
      const registeredOptions = typeof options === 'object' && options ? { ...options, once: false } : options;
      native.add.call(target, type, wrapped, registeredOptions);
      if (options?.signal) native.add.call(options.signal, 'abort', record.remove, { once: true });
    },
    schedule(kind, callback, delay = 0, args = []) {
      if (disposed) return 0;
      const id = --timerSequence, interval = kind === 'interval', record = { id, kind, callback, args, delay: Math.max(0, Number(delay) || 0), remaining: Math.max(0, Number(delay) || 0), handle: null, started: 0,
        pause() { if (record.handle === null) return; if (kind === 'frame') native.cancelFrame?.(record.handle); else native.clearTimeout(record.handle); if (!interval && kind !== 'frame') record.remaining = Math.max(0, record.remaining - (performance.now() - record.started)); record.handle = null; },
        resume() { if (disposed || !active || record.handle !== null) return; record.started = performance.now();
          const fire = timestamp => { record.handle = null; if (!active || disposed) return; if (!interval) { timers.delete(record); timerRecords.delete(id); } try { scope.run(callback, ...(kind === 'frame' ? [timestamp] : args)); } finally { if (interval && timers.has(record)) { record.remaining = record.delay; record.resume(); } } };
          record.handle = kind === 'frame' ? native.frame(fire) : native.timeout(fire, record.remaining);
        }, cancel() { record.pause(); timers.delete(record); timerRecords.delete(id); } };
      timers.add(record); timerRecords.set(id, record); record.resume(); return id;
    },
    setTimeout(callback, delay, ...args) { return scope.schedule('timeout', callback, delay, args); },
    clearTimeout(id) { const record = timerRecords.get(id); return record ? record.cancel() : native.clearTimeout(id); },
    setInterval(callback, delay, ...args) { return scope.schedule('interval', callback, delay, args); },
    clearInterval(id) { const record = timerRecords.get(id); return record ? record.cancel() : native.clearInterval(id); },
    requestAnimationFrame(callback) { return scope.schedule('frame', callback); },
    cancelAnimationFrame(id) { const record = timerRecords.get(id); return record ? record.cancel() : native.cancelFrame?.(id); },
    activate({ initial = false } = {}) {
      if (disposed || active) return; active = true;
      for (const observer of observers) observer.resume();
      for (const timer of timers) timer.resume();
      const pending = waiters; waiters = []; for (const waiter of pending) if (waiter.generation === generation) waiter.resolve();
      for (const subscription of subscriptions) if (subscription.hasLatest) { subscription.hasLatest = false; scope.run(subscription.listener, subscription.latest); }
      if (!initial) queueMicrotask(() => { if (active && !disposed) lifecycle('zanotto:resume', { initial: false, navigation: true }); });
    },
    deactivate() {
      if (disposed || !active) return; active = false;
      for (const timer of timers) timer.pause(); for (const observer of observers) observer.disconnect();
      for (const node of portals) if (node instanceof HTMLDialogElement && node.open) node.close();
    },
    invalidate() { if (disposed) return; generation++; waiters = []; lifecycle('zanotto:suspend', {}, true); },
    dispose() {
      if (disposed) return; scope.deactivate(); generation++; waiters = [];
      for (const cleanup of [...destroyers]) { try { scope.run(cleanup.run); } catch { /* Release the remaining resources even if one controller fails. */ } } destroyers.clear();
      disposed = true;
      for (const record of [...listeners]) record.remove(); for (const record of [...timers]) record.cancel();
      for (const observer of observers) observer.dispose(); observers.clear();
      for (const record of subscriptions) runGlobal(record.unsubscribe); subscriptions.clear();
      for (const node of portals) node.remove(); portals.clear();
    },
    bind(name, value) {
      if (name === 'api' && value && typeof value === 'object') return bindApi(value);
      if (typeof value !== 'function') return value;
      if (bindings.has(value)) return bindings.get(value);
      let bound;
      if (name === 'onReady') bound = callback => { const version = generation; return runGlobal(value, state => gated(version, () => scope.run(callback, state))); };
      else if (name === 'getRoomServiceFeed') bound = (...args) => { const version = generation; return Promise.resolve(runGlobal(value, ...args)).then(feed => gated(version, () => bindFeed(feed)), error => gated(version, () => { throw error; })); };
      else if (name === 'applyBrand' || name === 'toast') bound = function(...args) { if (active && !disposed) return runGlobal(() => Reflect.apply(value, this, args)); };
      else bound = function(...args) {
        const version = generation, result = scope.run(() => Reflect.apply(value, this, args));
        return result && typeof result.then === 'function' ? Promise.resolve(result).then(value => gated(version, () => wrapReturn(value)), error => gated(version, () => { throw error; })) : wrapReturn(result);
      };
      bindings.set(value, bound); return bound;
    },
    importModule(url) {
      const version = generation;
      return gated(version, () => import(new URL(url, location.href).href)).then(namespace => gated(version, () => new Proxy(namespace, {
        get(target, property) { const value = Reflect.get(target, property); return typeof value === 'function' ? scope.bind(String(property), value) : value; },
      })), error => gated(version, () => { throw error; }));
    },
  };
  function wrapReturn(value) {
    if (!value || typeof value !== 'object') return value;
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) return value;
    if (returnedObjects.has(value)) return returnedObjects.get(value);
    const destroy = scope.run(() => Reflect.get(value, 'destroy'));
    const cleanup = typeof destroy === 'function' ? { done: false, run: null } : null;
    const destroyBound = cleanup ? scope.bind('destroy', function(...args) {
      if (cleanup.done) return; cleanup.done = true; destroyers.delete(cleanup); return Reflect.apply(destroy, this, args);
    }) : null;
    const proxy = new Proxy(value, { get(target, property, receiver) {
      if (property === 'destroy' && destroyBound) return destroyBound;
      const result = scope.run(() => Reflect.get(target, property, receiver));
      return typeof result === 'function' ? scope.bind(String(property), result) : result;
    } });
    if (cleanup) { cleanup.run = () => destroyBound.call(proxy); destroyers.add(cleanup); }
    returnedObjects.set(value, proxy); returnedObjects.set(proxy, proxy); return proxy;
  }
  function gate(version = generation) {
    if (disposed || version !== generation) return never();
    if (active) return Promise.resolve();
    return new Promise(resolve => waiters.push({ generation: version, resolve }));
  }
  function gated(version, callback) {
    return gate(version).then(() => {
      // A page can leave between requesting the gate and its next microtask.
      if (disposed || version !== generation) return never();
      return active ? callback() : gated(version, callback);
    });
  }
  function lifecycle(type, detail, force = false) {
    const event = new CustomEvent(type, { detail });
    for (const record of [...listeners]) if (record.type === type && (record.target === window || record.target === document)) record.invoke(event, force);
  }
  function bindApi(api) {
    if (bindings.has(api)) return bindings.get(api);
    const proxy = new Proxy(api, { get(target, property) {
      const method = Reflect.get(target, property); if (typeof method !== 'function') return method;
      return (...args) => {
        const version = generation;
        return gated(version, () => runGlobal(() => method.apply(target, args)))
          .then(value => gated(version, () => value), error => gated(version, () => { throw error; }));
      };
    } }); bindings.set(api, proxy); return proxy;
  }
  function bindFeed(feed) {
    if (!feed) return feed;
    return new Proxy(feed, { get(target, property) {
      if (property !== 'subscribe') { const value = Reflect.get(target, property); return typeof value === 'function' ? (...args) => runGlobal(() => value.apply(target, args)) : value; }
      return listener => {
        const record = { listener, latest: null, hasLatest: false, unsubscribe: () => {} };
        record.unsubscribe = runGlobal(() => target.subscribe(value => {
          if (disposed) return; if (active) scope.run(listener, value); else { record.latest = value; record.hasLatest = true; }
        })); subscriptions.add(record);
        return () => { subscriptions.delete(record); runGlobal(record.unsubscribe); };
      };
    } });
  }
  const roots = () => [root, ...portals];
  function query(selector, all = false) {
    if (all) return roots().flatMap(node => [node.matches?.(selector) ? node : null, ...node.querySelectorAll(selector)].filter(Boolean));
    for (const node of roots()) { if (node.matches?.(selector)) return node; const match = node.querySelector(selector); if (match) return match; }
    // Only stable shell elements may be read outside the owned page/portals.
    return ['#toast', '#conteudo', '[data-brand-logo]'].includes(selector) ? native.documentQuery.call(document, selector) : null;
  }
  const bodyProxy = new Proxy(document.body, { get(target, property) {
    const value = Reflect.get(target, property, target);
    if (['appendChild', 'append', 'prepend'].includes(property)) return (...args) => scope.run(() => value.apply(target, args));
    return typeof value === 'function' ? value.bind(target) : value;
  } });
  scope.document = new Proxy(document, { get(target, property) {
    if (property === 'hidden') return !active || target.hidden;
    if (property === 'body') return bodyProxy;
    if (property === 'querySelector') return selector => query(selector);
    if (property === 'querySelectorAll') return selector => query(selector, true);
    if (property === 'getElementById') return id => query(`#${CSS.escape(String(id))}`);
    if (property === 'getElementsByClassName') return names => { const classes = String(names).trim().split(/\s+/).filter(Boolean); return classes.length ? query(classes.map(name => '.' + CSS.escape(name)).join(''), true) : []; };
    if (property === 'getElementsByTagName') return name => query(String(name), true);
    if (property === 'getElementsByName') return name => query(`[name="${CSS.escape(String(name))}"]`, true);
    if (property === 'addEventListener') return (...args) => scope.listen(target, ...args);
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? (...args) => scope.run(() => value.apply(target, args)) : value;
  } });
  scope.window = new Proxy(window, { get(target, property) {
    if (property === 'APP_CONFIG') return config;
    if (property === 'document') return scope.document;
    if (['setTimeout','clearTimeout','setInterval','clearInterval','requestAnimationFrame','cancelAnimationFrame'].includes(property)) return scope[property].bind(scope);
    if (property === 'addEventListener') return (...args) => scope.listen(target, ...args);
    const value = Reflect.get(target, property, target); return typeof value === 'function' ? value.bind(target) : value;
  } });
  return scope;
}
