import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const layout = await fs.readFile(new URL('../app/views/layouts/main.php', import.meta.url), 'utf8');
const source = layout.match(/<script data-startup-guard>([\s\S]*?)<\/script>/)?.[1];
assert(source, 'Independent classic startup guard exists');

class Element extends EventTarget {
 constructor(tag = 'div') {
  super(); this.tagName = tag.toLowerCase(); this.children = []; this.attributes = new Map();
  this.hidden = false; this.disabled = false; this.value = ''; this.removed = false;
 }
 setAttribute(name, value) { this.attributes.set(name, String(value)); if (name === 'id') this.id = String(value); if (name === 'hidden') this.hidden = true; }
 removeAttribute(name) { this.attributes.delete(name); if (name === 'hidden') this.hidden = false; }
 appendChild(node) { this.children.push(node); node.parentNode = this; return node; }
 remove() { this.removed = true; if (this.parentNode) this.parentNode.children = this.parentNode.children.filter(node => node !== this); }
 matches(selector) {
  if (selector.endsWith(':not([hidden])')) return !this.hidden && this.matches(selector.slice(0, -':not([hidden])'.length));
  if (selector.startsWith('#')) return this.id === selector.slice(1);
  if (selector.startsWith('.')) return (this.className || '').split(/\s+/).includes(selector.slice(1));
  if (selector.startsWith('[')) return this.attributes.has(selector.slice(1, -1));
  return this.tagName === selector;
 }
 querySelector(selector) { for (const child of this.children) { if (child.matches(selector)) return child; const nested = child.querySelector(selector); if (nested) return nested; } return null; }
 set innerHTML(value) {
  this.children = []; const stack = [this];
  for (const token of value.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>/gi)) {
   if (token[1]) { stack.pop(); continue; }
   const node = new Element(token[2]);
   for (const attr of token[3].matchAll(/([\w-]+)(?:="([^"]*)")?/g)) node.setAttribute(attr[1], attr[2] ?? '');
   if (node.attributes.has('class')) node.className = node.attributes.get('class');
   stack.at(-1).appendChild(node);
   if (!['input', 'img', 'br', 'hr', 'meta', 'link'].includes(node.tagName)) stack.push(node);
  }
 }
 focus() { this.focused = true; }
 select() { this.selected = true; }
 setSelectionRange(start, end) { this.selection = [start, end]; }
 click() { this.dispatchEvent(new Event('click')); }
}

function harness({ privatePage = true, hidden = false, submitEnabled = false, clipboard = 'success', href = 'https://local.test/demandas' } = {}) {
 const classes = new Set(privatePage ? ['page-private', 'is-loading'] : ['page-public']);
 const win = new EventTarget(), doc = new EventTarget(), timers = new Map(), children = [], navigations = [], copied = [], protectedWrites = [], forbiddenCalls = [];
 let sequence = 0, observer, clock = 1000, existingRecovery = null;
 const main = new Element('main'); main.id = 'conteudo'; let inert = true;
 Object.defineProperty(main, 'inert', { get: () => inert, set: value => { protectedWrites.push(['inert', value]); inert = value; } });
 const originalRemoveAttribute = main.removeAttribute.bind(main);
 main.removeAttribute = name => { protectedWrites.push(['removeAttribute', name]); originalRemoveAttribute(name); };
 const submit = new Element('button'); let disabled = !submitEnabled;
 Object.defineProperty(submit, 'disabled', { get: () => disabled, set: value => { protectedWrites.push(['disabled', value]); disabled = value; } });
 doc.hidden = hidden; doc.body = new Element('body');
 doc.body.classList = { contains: value => classes.has(value) };
 doc.body.appendChild(main);
 const append = doc.body.appendChild.bind(doc.body);
 doc.body.appendChild = node => { children.push(node); return append(node); };
 doc.querySelector = selector => selector === '#form-login [type="submit"]' ? submit : doc.body.querySelector(selector);
 doc.createElement = tag => new Element(tag);
 class Observer { constructor(callback) { this.callback = callback; this.disconnected = false; observer = this; } observe() {} disconnect() { this.disconnected = true; } }
 const forbidden = name => () => { forbiddenCalls.push(name); throw Error('Forbidden recovery side effect: ' + name); };
 const storage = { getItem: forbidden('storage read'), setItem: forbidden('storage write'), removeItem: forbidden('storage remove'), clear: forbidden('storage clear') };
 const navigator = { onLine: true, standalone: false, serviceWorker: { controller: {}, getRegistration: forbidden('worker registration'), getRegistrations: forbidden('worker registrations'), unregister: forbidden('worker unregister') } };
 if (clipboard !== 'absent') navigator.clipboard = { writeText(value) {
  copied.push(value);
  if (clipboard === 'failure') return Promise.reject(Error('Clipboard unavailable'));
  if (clipboard === 'throw') throw Error('Clipboard blocked');
  if (clipboard === 'pending') return new Promise(() => {});
  return Promise.resolve();
 } };
 win.APP_CONFIG = { frontendVersion: 'a'.repeat(64) };
 win.matchMedia = () => ({ matches: false });
 const location = { href, replace: value => navigations.push(value), reload: forbidden('reload') };
 const context = vm.createContext({ window: win, document: doc, navigator, MutationObserver: Observer, location, URL, Date: { now: () => clock },
  localStorage: storage, sessionStorage: storage, caches: { delete: forbidden('cache delete') }, fetch: forbidden('network request'),
  setTimeout: (callback, delay) => { const id = ++sequence; timers.set(id, { callback, delay }); return id; }, clearTimeout: id => timers.delete(id) });
 vm.runInContext(source, context);
 const run = () => { const next = timers.entries().next(); assert(!next.done, 'A bounded timeout is scheduled'); const [id, item] = next.value; timers.delete(id); clock += item.delay; item.callback(); };
 const existing = ({ actionable = true } = {}) => {
  existingRecovery?.remove(); existingRecovery = new Element('section'); existingRecovery.id = 'session-recovery';
  existingRecovery.innerHTML = '<div class="session-recovery-card"><button data-session-retry>Retry</button></div>';
  existingRecovery.querySelector('[data-session-retry]').disabled = !actionable;
  doc.body.appendChild(existingRecovery); return existingRecovery;
 };
 return { classes, win, doc, main, submit, timers, children, navigations, copied, protectedWrites, forbiddenCalls, run, existing,
  observer: () => observer, diagnostic: win.__zanottoStartup, report: () => JSON.parse(win.__zanottoStartup.report()),
  fallback: () => doc.querySelector('#startup-recovery'),
  setSubmitEnabled(value) { disabled = !value; }, advanceClock(value) { clock += value; },
 };
}

test('a stalled private boot exposes explicit reopen while preserving real protected DOM and saved state', () => {
 const h = harness(); assert.equal([...h.timers.values()][0].delay, 18000); h.run();
 assert.equal(h.fallback().id, 'startup-recovery'); assert.equal(h.main.inert, true); assert.equal(h.classes.has('is-loading'), true);
 assert.deepEqual(h.protectedWrites, []); assert.deepEqual(h.forbiddenCalls, []); assert.deepEqual(h.navigations, []);
 h.fallback().querySelector('[data-startup-retry]').click();
 const target = new URL(h.navigations[0]); assert.equal(target.origin, 'https://local.test'); assert.equal(target.pathname, '/demandas'); assert.equal(target.searchParams.get('_startup_retry'), '19000');
 assert.deepEqual(h.protectedWrites, []); assert.deepEqual(h.forbiddenCalls, []); assert.equal(h.timers.size, 0);
});

test('verified private boot cancels the independent timeout without a false recovery', () => {
 const h = harness(); h.classes.delete('is-loading'); h.diagnostic.mark('bootstrap', 'ready'); h.observer().callback();
 assert.equal(h.timers.size, 0); assert.equal(h.fallback(), null); assert.equal(h.observer().disconnected, true);
});

test('page-module readiness remains guarded after the app removes its loading state and emits resume', () => {
 const h = harness(); h.diagnostic.mark('page', 'pending'); h.diagnostic.mark('app', 'ready'); h.classes.delete('is-loading');
 h.win.dispatchEvent(new Event('zanotto:resume')); h.run(); const fallback = h.fallback(); assert(fallback);
 assert.equal(h.report().components.page, 'pending'); assert.equal(h.report().components.app, 'ready');
 h.diagnostic.mark('page', 'ready'); assert.equal(fallback.removed, false);
 h.diagnostic.mark('bootstrap', 'ready'); assert.equal(fallback.removed, true); assert.equal(h.observer().disconnected, true);
 assert.deepEqual(h.protectedWrites, []);
});

test('actionable application recovery owns the UI and receives independent copy diagnostics', () => {
 const h = harness(), recovery = h.existing(); h.win.dispatchEvent(new Event('zanotto:boot-recovery'));
 assert.equal(h.fallback(), null); assert(recovery.querySelector('[data-startup-copy]')); assert.equal(h.timers.size, 0);
 recovery.querySelector('[data-startup-copy]').click(); assert.equal(recovery.querySelector('[data-startup-report]').hidden, false);
 assert.equal(h.observer().disconnected, false);
});

test('a pending disabled application recovery cannot permanently cancel the independent deadline', () => {
 const h = harness(), recovery = h.existing({ actionable: false }); h.win.dispatchEvent(new Event('zanotto:boot-recovery'));
 assert.equal(h.timers.size, 1); h.run(); assert.equal(h.fallback(), null);
 assert(recovery.querySelector('[data-startup-retry]')); assert(recovery.querySelector('[data-startup-copy]'));
 assert.equal(recovery.querySelector('[data-session-retry]').disabled, true); assert.deepEqual(h.protectedWrites, []);
});

test('a late application recovery replaces the independent overlay without stacking recovery surfaces', () => {
 const h = harness(); h.run(); const fallback = h.fallback(), recovery = h.existing();
 h.win.dispatchEvent(new Event('zanotto:boot-recovery')); assert.equal(fallback.removed, true); assert.equal(h.fallback(), null);
 assert(recovery.querySelector('[data-startup-copy]'));
});

test('an actionable retry becoming pending starts a new bounded deadline', () => {
 const h = harness(), recovery = h.existing(); h.win.dispatchEvent(new Event('zanotto:boot-recovery')); assert.equal(h.timers.size, 0);
 recovery.querySelector('[data-session-retry]').disabled = true; h.win.dispatchEvent(new Event('zanotto:boot-recovery'));
 assert.equal(h.timers.size, 1); h.run(); assert(recovery.querySelector('[data-startup-retry]'));
});

test('background time never opens recovery and returning to foreground starts a bounded deadline', () => {
 const h = harness({ hidden: true }); assert.equal(h.timers.size, 0);
 h.doc.hidden = false; h.doc.dispatchEvent(new Event('visibilitychange')); assert.equal(h.timers.size, 1);
 h.doc.hidden = true; h.doc.dispatchEvent(new Event('visibilitychange')); assert.equal(h.timers.size, 0);
 h.doc.hidden = false; h.doc.dispatchEvent(new Event('visibilitychange')); h.run(); assert(h.fallback());
});

test('login readiness uses the enabled form and the guard never enables it', () => {
 const h = harness({ privatePage: false }); h.run(); const fallback = h.fallback(); assert.equal(h.submit.disabled, true);
 h.diagnostic.mark('bootstrap', 'ready'); h.setSubmitEnabled(true); h.observer().callback(); assert.equal(fallback.removed, true); assert.deepEqual(h.protectedWrites, []);
 const ready = harness({ privatePage: false, submitEnabled: true }); ready.diagnostic.mark('bootstrap', 'ready'); assert.equal(ready.timers.size, 0); assert.equal(ready.fallback(), null);
});

test('a report identifies each pending component while excluding privacy sentinels and unknown codes', () => {
 const secret = 'PRIVATE_UID_EMAIL_TOKEN_JOB_API_SECRET';
 const h = harness({ href: 'https://local.test/jobs/' + secret + '?token=' + secret + '#' + secret });
 h.win.APP_CONFIG.firebase = { apiKey: secret }; h.win.APP_CONFIG.apiUrl = 'https://api.test/' + secret;
 h.win.APP_CONFIG.user = { uid: secret, email: secret }; h.win.APP_CONFIG.frontendVersion = secret;
 h.diagnostic.mark('page', 'pending'); h.diagnostic.mark('auth', 'ready'); h.diagnostic.mark('work-module', 'pending');
 h.diagnostic.mark(secret, 'pending'); h.diagnostic.mark('token', secret);
 h.diagnostic.fail('runtime', { name: secret, code: '__proto__', message: secret, stack: secret, uid: secret });
 const text = h.diagnostic.report(), report = JSON.parse(text); assert.equal(text.includes(secret), false);
 assert.deepEqual(Object.keys(report).sort(), ['schema', 'frontendVersion', 'page', 'elapsedMs', 'online', 'visible', 'loading', 'contentInert', 'standalone', 'workerControlled', 'components', 'failureKinds'].sort());
 assert.equal(report.frontendVersion, 'unknown'); assert.equal(report.page, 'private'); assert.equal(report.components.auth, 'ready');
 assert.equal(report.components['work-module'], 'pending'); assert.equal(report.components.page, 'pending'); assert.equal(report.failureKinds.runtime, 'error');
 assert.equal(report.contentInert, true); assert.deepEqual(h.forbiddenCalls, []); assert.deepEqual(h.protectedWrites, []);
});

test('known failures reveal recovery immediately and a late completion cannot erase the failure', () => {
 const h = harness(); h.diagnostic.mark('page', 'pending'); h.diagnostic.mark('work-module', 'pending');
 h.diagnostic.fail('work-module', Object.assign(new TypeError('Do not include this detail'), { stack: 'private-stack' }));
 assert(h.fallback()); assert.equal(h.report().failureKinds['work-module'], 'TypeError');
 h.diagnostic.mark('work-module', 'ready'); assert.equal(h.report().components['work-module'], 'failed');
 h.diagnostic.mark('work-module', 'pending'); assert.equal(h.report().components['work-module'], 'pending'); assert.equal(h.report().failureKinds['work-module'], undefined);
});

for (const clipboard of ['success', 'absent', 'failure', 'throw', 'pending']) {
 test('copy provides an immediately selectable textarea with clipboard ' + clipboard, async () => {
  const h = harness({ clipboard }); h.diagnostic.mark('profile', 'pending'); h.run();
  const fallback = h.fallback(), field = fallback.querySelector('[data-startup-report]'); assert.equal(field.hidden, true);
  fallback.querySelector('[data-startup-copy]').click();
  assert.equal(field.hidden, false); assert.equal(field.focused, true); assert.equal(field.selected, true); assert.deepEqual(field.selection, [0, field.value.length]);
  assert.equal(JSON.parse(field.value).components.profile, 'pending'); assert.deepEqual(h.navigations, []); assert.deepEqual(h.forbiddenCalls, []);
  if (clipboard !== 'absent') assert.deepEqual(h.copied, [field.value]);
  await new Promise(resolve => setImmediate(resolve)); assert.equal(field.hidden, false);
 });
}
