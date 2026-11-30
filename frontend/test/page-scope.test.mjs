// Run: node --experimental-vm-modules --test frontend/test/page-scope.test.mjs
// Isolated DOM, clocks and modules; never opens a browser or accesses the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';

const source = await fs.readFile(new URL('../public/assets/js/page-scope.js', import.meta.url), 'utf8');
const serviceTimerSource = await fs.readFile(new URL('../public/assets/js/service-timer.js', import.meta.url), 'utf8');
const manualRefreshSource = await fs.readFile(new URL('../public/assets/js/refresh-cooldown.js', import.meta.url), 'utf8');
const flush = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

const browser = `
class Event { constructor(type, options={}) { this.type=type; this.detail=options.detail; } }
class CustomEvent extends Event {}
class EventTarget {
  constructor() { this.listeners=new Map(); }
  addEventListener(type, callback, options) {
    const items=this.listeners.get(type)||[]; const capture=typeof options==='boolean'?options:!!options?.capture;
    if(!items.some(item=>item.callback===callback&&item.capture===capture)) items.push({callback,capture,once:!!options?.once});
    this.listeners.set(type,items);
  }
  removeEventListener(type,callback,options) { const capture=typeof options==='boolean'?options:!!options?.capture;this.listeners.set(type,(this.listeners.get(type)||[]).filter(item=>item.callback!==callback||item.capture!==capture)); }
  dispatchEvent(event) { event.target=this;for(const item of [...(this.listeners.get(event.type)||[])]) { if(item.once)this.removeEventListener(event.type,item.callback,item.capture);typeof item.callback==='function'?item.callback.call(this,event):item.callback.handleEvent(event); }return true; }
}
class Node extends EventTarget {
  constructor(){super();this.children=[];this.parentNode=null;this.nodeType=1;}
  appendChild(node){ if(node instanceof DocumentFragment){for(const child of [...node.children])this.appendChild(child);return node;}node.remove();this.children.push(node);node.parentNode=this;return node; }
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}
  contains(node){return this===node||this.children.some(child=>child.contains(node));}
  get isConnected(){return this instanceof Document||!!this.parentNode?.isConnected;}
}
class Element extends Node {
  constructor(tag='div'){super();this.tagName=tag.toUpperCase();this.id='';this.className='';this.name='';this.dataset={};this.textContent='';}
  append(...nodes){for(const node of nodes)this.appendChild(node);}
  prepend(...nodes){for(const node of nodes.reverse()){this.appendChild(node);this.children.unshift(this.children.pop());}}
  matches(selector){if(selector[0]==='#')return this.id===selector.slice(1);if(selector[0]==='.')return selector.slice(1).split('.').every(name=>this.className.split(' ').includes(name));if(selector.startsWith('[name='))return this.name===selector.slice(7,-2);if(selector==='[data-brand-logo]')return this.dataset.brandLogo!==undefined;return selector==='*'||this.tagName.toLowerCase()===selector.toLowerCase();}
  querySelectorAll(selector){const result=[];for(const child of this.children){if(child.matches?.(selector))result.push(child);result.push(...child.querySelectorAll(selector));}return result;}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  setAttribute(name,value){this[name]=String(value);}
}
class DocumentFragment extends Element { constructor(){super();this.nodeType=11;} }
class HTMLDialogElement extends Element { constructor(){super('dialog');this.open=false;}close(){this.open=false;this.dispatchEvent(new Event('close'));} }
class Document extends Element {
  constructor(){super();this.body=new Element('body');this.appendChild(this.body);this.hidden=false;}
  createElement(tag){return tag==='dialog'?new HTMLDialogElement():new Element(tag);}
  createDocumentFragment(){return new DocumentFragment();}
  getElementById(id){return this.querySelector('#'+id);}
  getElementsByClassName(name){return this.querySelectorAll('.'+name);}
  getElementsByTagName(name){return this.querySelectorAll(name);}
  getElementsByName(name){return this.querySelectorAll('[name="'+name+'"]');}
}
var MutationObserver = class { constructor(callback){this.callback=callback;this.targets=new Set();}observe(target){this.targets.add(target);}disconnect(){this.targets.clear();}fire(){if(this.targets.size)this.callback([],this);} };
var ResizeObserver = class extends MutationObserver { unobserve(target){this.targets.delete(target);} };
var IntersectionObserver = class extends ResizeObserver {};
const document=new Document(),window=new EventTarget();
const location={href:'https://local.test/demandas'};window.document=document;window.APP_CONFIG={original:true};
const CSS={escape:value=>String(value)};
`;

async function harness() {
  let clock = 0, sequence = 0;
  const tasks = new Map(), imports = [];
  const context = vm.createContext({ URL, queueMicrotask, performance: { now: () => clock },
    setTimeout(callback, delay = 0, ...args) { const id = ++sequence; tasks.set(id, { callback, args, due: clock + Number(delay) }); return id; },
    clearTimeout(id) { tasks.delete(id); },
    setInterval() { throw new Error('Scoped intervals should use pausable timeouts'); },
    clearInterval(id) { tasks.delete(id); },
    requestAnimationFrame(callback) { const id = ++sequence; tasks.set(id, { callback, args: [clock + 16], due: clock + 16 }); return id; },
    cancelAnimationFrame(id) { tasks.delete(id); },
    fetch() { throw new Error('No network in page scope tests'); },
  });
  vm.runInContext(browser, context);
  const module = new vm.SourceTextModule(source, { context, identifier: 'page-scope.js',
    async importModuleDynamically(url) {
      imports.push(url);
      const helper = new vm.SourceTextModule('export function mount(){window.addEventListener("dynamic",()=>document.getElementById("shared").textContent="dynamic");}', { context });
      await helper.link(() => { throw new Error('Unexpected import'); }); await helper.evaluate(); return helper;
    },
  });
  await module.link(() => { throw new Error('Unexpected dependency'); }); await module.evaluate();
  const document = vm.runInContext('document', context), window = vm.runInContext('window', context);
  function makeRoot(id, sharedText) {
    const root = document.createElement('section'); root.id = id;
    const child = document.createElement('span'); child.id = 'shared'; child.className = 'item'; child.name = 'item'; child.textContent = sharedText; root.appendChild(child);
    return { root, child };
  }
  const a = makeRoot('a', 'A'), b = makeRoot('b', 'B'); document.body.appendChild(a.root);
  const create = ({ root = a.root, id = 'scope-a' } = {}) => module.namespace.createPageScope({ root, id, config: { name: id } });
  return { context, document, window, a, b, create, tasks, imports,
    async load(code, identifier) { const helper = new vm.SourceTextModule(code, { context, identifier }); await helper.link(() => { throw new Error('Unexpected dependency'); }); await helper.evaluate(); return helper.namespace; },
    event: type => vm.runInContext(`new Event(${JSON.stringify(type)})`, context),
    helper: code => vm.runInContext(code, context),
    async advance(ms) { clock += ms; for (const [id, task] of [...tasks]) if (task.due <= clock) { tasks.delete(id); task.callback(...task.args); } await flush(); },
  };
}

await test('imported helpers resolve detached IDs during forced suspend without reading another page', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const helper = h.helper('()=>window.addEventListener("zanotto:suspend",()=>{document.getElementById("shared").textContent="suspended";globalThis.counts=[document.querySelectorAll(".item").length,document.getElementsByClassName("item").length,document.getElementsByName("item").length];})');
  scope.bind('helper', helper)(); scope.deactivate(); h.a.root.remove(); h.document.body.appendChild(h.b.root);
  scope.invalidate();
  assert.equal(h.a.child.textContent, 'suspended'); assert.equal(h.b.child.textContent, 'B');
  assert.deepEqual(Array.from(h.context.counts), [1, 1, 1]);
  assert.equal(h.document.getElementById('shared'), h.b.child);
  const onlyB = h.document.createElement('span'); onlyB.id = 'only-b'; h.b.root.appendChild(onlyB);
  assert.equal(scope.run(h.helper('()=>document.getElementById("only-b")')), null);
  scope.dispose();
});

await test('API delivery and dispatch wait for activation; dispose silently abandons old success/catch/finally', async () => {
  const h = await harness(), scope = h.create(), requests = [];
  const api = scope.bind('api', { get() { const request = deferred(); requests.push(request); return request.promise; } });
  scope.activate({ initial: true }); let settled = false;
  const read = api.get('/one').then(value => { settled = true; return value; }); await flush();
  assert.equal(requests.length, 1); scope.deactivate(); requests[0].resolve('one'); await flush(); assert.equal(settled, false);
  scope.activate(); assert.equal(await read, 'one');
  scope.deactivate(); const waiting = api.get('/two'); await flush(); assert.equal(requests.length, 1);
  scope.activate(); await flush(); assert.equal(requests.length, 2); requests[1].resolve('two'); assert.equal(await waiting, 'two');
  let oldSuccess = 0, oldCatch = 0, oldFinally = 0;
  api.get('/old').then(() => oldSuccess++).catch(() => oldCatch++).finally(() => oldFinally++); await flush();
  scope.dispose(); requests[2].reject(new Error('late failure')); await flush();
  assert.deepEqual([oldSuccess, oldCatch, oldFinally], [0, 0, 0]); assert.equal(scope.stats.waiters, 0);
});

await test('invalidation drops pending continuation and same-turn dispose prevents queued dispatch', async () => {
  const h = await harness(), scope = h.create(), request = deferred(); let dispatches = 0, oldSettled = false;
  const api = scope.bind('api', { get() { dispatches++; return request.promise; } }); scope.activate({ initial: true });
  api.get('/old').then(() => { oldSettled = true; }); await flush(); scope.deactivate(); scope.invalidate(); scope.activate(); request.resolve('stale'); await flush();
  assert.equal(oldSettled, false); assert.equal(dispatches, 1); scope.dispose();
  const other = h.create({ id: 'other' }); other.activate({ initial: true }); other.bind('api', { get() { dispatches++; } }).get('/never'); other.dispose(); await flush();
  assert.equal(dispatches, 1);
});

await test('timers pause, continue remaining delay, and are removed with scoped listeners on disposal', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true }); let timeouts = 0, intervals = 0, events = 0;
  scope.setTimeout(() => timeouts++, 100); scope.setInterval(() => intervals++, 20);
  scope.window.addEventListener('once', () => events++, { once: true });
  await h.advance(10); scope.deactivate(); h.window.dispatchEvent(h.event('once')); await h.advance(200);
  assert.deepEqual([timeouts, intervals, events, h.tasks.size], [0, 0, 0, 0]);
  scope.activate(); h.window.dispatchEvent(h.event('once')); h.window.dispatchEvent(h.event('once')); await h.advance(89);
  assert.deepEqual([timeouts, intervals, events], [0, 1, 1]); await h.advance(1); assert.equal(timeouts, 1);
  const cancelled = scope.setTimeout(() => { throw new Error('cancelled'); }, 1); scope.clearTimeout(cancelled);
  scope.dispose(); await h.advance(1000); assert.equal(h.tasks.size, 0); assert.equal(scope.stats.timers, 0); assert.equal(scope.stats.listeners, 0);
});

await test('imported observers disconnect while inactive and release targets on disposal', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const observer = scope.run(h.helper('()=>{const observer=new MutationObserver(()=>globalThis.observerCalls=(globalThis.observerCalls||0)+1);observer.observe(document.getElementById("shared"));return observer;}'));
  observer.fire(); assert.equal(h.context.observerCalls, 1); scope.deactivate(); observer.fire(); assert.equal(h.context.observerCalls, 1); assert.equal(observer.targets.size, 0);
  scope.activate(); assert.equal(observer.targets.size, 1); observer.fire(); assert.equal(h.context.observerCalls, 2);
  scope.dispose(); observer.fire(); assert.equal(observer.targets.size, 0); assert.equal(h.context.observerCalls, 2); assert.equal(scope.stats.observers, 0);
});

await test('shared feed stays alive, replays only latest inactive snapshot, and unsubscribes once', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true }); let publish, unsubscribes = 0, suspends = 0;
  const feed = await scope.bind('getRoomServiceFeed', async () => ({ subscribe(listener) { publish = listener; return () => unsubscribes++; }, suspend() { suspends++; } }))();
  const seen = []; feed.subscribe(value => seen.push(value)); publish('active'); scope.deactivate(); publish('old'); publish('latest');
  assert.deepEqual(seen, ['active']); scope.activate(); await flush(); assert.deepEqual(seen, ['active', 'latest']);
  scope.dispose(); scope.dispose(); publish('disposed'); assert.deepEqual(seen, ['active', 'latest']); assert.equal(unsubscribes, 1); assert.equal(suspends, 0);
});

await test('dynamic module functions enter the owner scope and imports use absolute URLs', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const dynamic = await scope.importModule('/assets/helper.js'); dynamic.mount();
  assert.deepEqual(h.imports, ['https://local.test/assets/helper.js']); h.window.dispatchEvent(h.event('dynamic')); assert.equal(h.a.child.textContent, 'dynamic');
  scope.deactivate(); h.a.child.textContent = 'paused'; h.a.root.remove(); h.document.body.appendChild(h.b.root); h.window.dispatchEvent(h.event('dynamic'));
  assert.equal(h.a.child.textContent, 'paused'); assert.equal(h.b.child.textContent, 'B'); scope.dispose();
});

await test('generic async imports wait for the owner and abandon late resolution or rejection after invalidation', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const photo = deferred(); let delivered = false;
  const capture = scope.bind('tirarFoto', () => photo.promise);
  const first = capture().then(value => { delivered = true; return value; });
  scope.deactivate(); photo.resolve('photo'); await flush(); assert.equal(delivered, false);
  scope.activate(); assert.equal(await first, 'photo');
  assert.equal(scope.bind('synchronous', value => value)(h.a.root), h.a.root);
  const cancelled = deferred(), failed = deferred(); let succeeded = 0, caught = 0, finalized = 0;
  scope.bind('cancelledCapture', () => cancelled.promise)().then(() => succeeded++).catch(() => caught++).finally(() => finalized++);
  scope.bind('failedCapture', () => failed.promise)().then(() => succeeded++).catch(() => caught++).finally(() => finalized++);
  scope.invalidate(); cancelled.resolve(null); failed.reject(new Error('late helper failure')); await flush();
  assert.deepEqual([succeeded, caught, finalized], [0, 0, 0]);
  const disposed = deferred(); scope.bind('disposedCapture', () => disposed.promise)().finally(() => finalized++); scope.dispose(); disposed.resolve(null); await flush();
  assert.equal(finalized, 0);
});

await test('factory controller methods and getters retain owner context after await and pause their timers', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const factory = scope.bind('createController', h.helper('(()=>{const controller={get owner(){return document.getElementById("shared").textContent;},sync(){setInterval(()=>document.getElementById("shared").textContent="tick",20);return this;}};return()=>controller;})()'));
  const controller = factory(); assert.equal(controller, factory());
  await flush(); assert.equal(controller.sync(), controller); assert.equal(scope.stats.timers, 1);
  scope.deactivate(); h.a.root.remove(); h.document.body.appendChild(h.b.root); await h.advance(100);
  assert.equal(h.a.child.textContent, 'A'); assert.equal(h.b.child.textContent, 'B'); assert.equal(h.tasks.size, 0);
  assert.equal(controller.owner, 'A');
  scope.activate(); await h.advance(20); assert.equal(h.a.child.textContent, 'tick'); assert.equal(h.b.child.textContent, 'B');
  scope.dispose(); await h.advance(100); assert.equal(h.tasks.size, 0); assert.equal(scope.stats.timers, 0);
});

await test('nested raw service timer constructor captures its owner for sync after await', async () => {
  const h = await harness(), scope = h.create(), timerModule = await h.load(serviceTimerSource, 'service-timer.js'); scope.activate({ initial: true });
  const onChange = h.helper('()=>{globalThis.timerChanges=(globalThis.timerChanges||0)+1;document.getElementById("shared").textContent="timer";}');
  const controller = scope.run(() => timerModule.createServiceTimerController({ root: h.a.root, onChange }));
  await flush();
  controller.sync([{ id: 'job', status: 'em_andamento' }], { anchor: { serverEpochMs: Date.parse('2026-11-30T12:00:00Z'), performanceMs: 0 } });
  assert.equal(scope.stats.timers, 1); assert.equal(h.context.timerChanges, 1);
  scope.deactivate(); h.a.root.remove(); h.document.body.appendChild(h.b.root); await h.advance(1000);
  assert.equal(h.context.timerChanges, 1); assert.equal(h.b.child.textContent, 'B'); assert.equal(h.tasks.size, 0);
  scope.activate(); await h.advance(1000); assert.equal(h.context.timerChanges, 2); assert.equal(h.a.child.textContent, 'timer'); assert.equal(h.b.child.textContent, 'B');
  scope.dispose(); await h.advance(1000); assert.equal(h.tasks.size, 0); assert.equal(scope.stats.listeners, 0);
});

await test('nested manual refresh controller owns timers first created by a method after await', async () => {
  const h = await harness(), scope = h.create(), refreshModule = await h.load(manualRefreshSource, 'refresh-cooldown.js'); scope.activate({ initial: true });
  const button = h.document.createElement('button'); h.a.root.appendChild(button);
  const controller = scope.run(() => refreshModule.createManualRefresh(button, async () => {}));
  h.document.hidden = true; button.dispatchEvent(h.event('click')); await flush(); assert.equal(h.tasks.size, 0);
  h.document.hidden = false; controller.setBusy(false); assert.equal(scope.stats.timers, 1);
  scope.deactivate(); await h.advance(1000); assert.equal(h.tasks.size, 0);
  scope.dispose(); await h.advance(1000); assert.equal(scope.stats.timers, 0); assert.equal(h.tasks.size, 0);
});

await test('owned controller destroy runs once in its detached DOM context and cleanup survives failures', async () => {
  const h = await harness(), scope = h.create(); scope.activate({ initial: true });
  const controller = scope.bind('createController', h.helper('()=>({destroy(){globalThis.destroyed=(globalThis.destroyed||0)+1;document.getElementById("shared").textContent="destroyed";}})'))();
  const manual = scope.bind('createManualController', h.helper('()=>({destroy(){globalThis.manuallyDestroyed=(globalThis.manuallyDestroyed||0)+1;}})'))();
  scope.bind('brokenController', h.helper('()=>({destroy(){throw new Error("cleanup failure");}})'))();
  manual.destroy(); manual.destroy(); scope.deactivate(); h.a.root.remove(); h.document.body.appendChild(h.b.root);
  scope.dispose(); scope.dispose(); controller.destroy();
  assert.equal(h.context.destroyed, 1); assert.equal(h.context.manuallyDestroyed, 1); assert.equal(h.a.child.textContent, 'destroyed'); assert.equal(h.b.child.textContent, 'B'); assert.equal(scope.stats.listeners, 0); assert.equal(h.tasks.size, 0);
});
