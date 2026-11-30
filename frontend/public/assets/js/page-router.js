// PHP supplies the templates; the verified session and application shell stay alive.
const { createPageScope, runGlobal } = await import(window.APP_CONFIG.pageScopeModuleUrl);
window.__zanottoRunGlobal = runGlobal;
const routes = new Set(['/', '/quartos', '/usuarios', '/financeiro', '/servicos', '/relatorios', '/demandas', '/historico', '/admin-operacional', '/gestao/demandas', '/servico-de-quarto', '/configuracoes', '/configuracoes/servicos', '/whatsapp', '/empresas', '/propriedade', '/integracao']);
const keyFor = url => `${url.pathname.replace(/\/$/, '') || '/'}${url.search}`;
const initialKey = keyFor(new URL(location.href));
const factories = new Map(), scopes = new Map(), views = new Map(), templates = new Map();
let kernel, main, current, sequence = 0, intent = 0, pending, suspended = false;
const absoluteConfig = config => Object.fromEntries(Object.entries(config).map(([key, value]) => [key, /(?:ModuleUrl|LibraryUrl)$/.test(key) && typeof value === 'string' ? new URL(value, location.href).href : value]));

export function registerPageModule(route, factory, id) {
  if (id === '__PAGE_SCOPE_ID__') {
    if (!factories.has(initialKey)) factories.set(initialKey, []);
    factories.get(initialKey).push(factory);
    const view = views.get(initialKey);
    if (kernel && view && !view.scope.disposed) mountFactory(view, factory);
    return;
  }
  const view = scopes.get(id);
  if (!view || view.scope.disposed) return;
  view.factories.push(factory);
  mountFactory(view, factory);
}

function mountFactory(view, factory) {
  if (view.scope.disposed) return;
  Promise.resolve(view.scope.run(factory, view.scope)).catch(error => {
    if (view.scope.active) kernel?.report(error);
  });
}
function templateFrom(doc, url) {
  const content = doc.getElementById('conteudo');
  const script = [...doc.scripts].find(script => /^\s*window\.APP_CONFIG\s*=/.test(script.textContent));
  const match = script?.textContent.match(/^\s*window\.APP_CONFIG\s*=\s*([\s\S]+);\s*$/);
  if (!content || !match) throw new Error('Não foi possível preparar esta tela.');
  const config = JSON.parse(match[1]);
  if (config.page?.public) throw new Error('A sessão precisa ser conferida novamente.');
  return { key: keyFor(url), url: url.href, html: content.innerHTML, title: doc.title, config,
    styles: [...doc.querySelectorAll('link[rel=stylesheet]')].map(link => new URL(link.getAttribute('href'), url).href) };
}
function rememberTemplate(template) {
  templates.delete(template.key); templates.set(template.key, template);
  while (templates.size > 8) { const first = templates.keys().next().value; if (first === current?.key) { templates.delete(first); templates.set(first, current.template); } else templates.delete(first); }
}
function createView(template, root = null) {
  const node = root || document.createElement('div'); node.className = 'page-view'; node.style.display = 'contents';
  if (!root) node.innerHTML = template.html;
  const id = `view-${++sequence}`;
  const scope = createPageScope({ id, config: absoluteConfig(template.config), root: node });
  const view = { key: template.key, template, root: node, scope, factories: [], scroll: [0, 0] };
  scopes.set(id, view); views.set(view.key, view); return view;
}
function moveDialogs(view) {
  view.root.querySelectorAll('#demand-photos-dialog,#demand-confirm-dialog').forEach(node => view.scope.run(() => document.body.appendChild(node)));
}
function deactivate(view) {
  if (!view) return;
  const workspace = document.querySelector('.app-workspace'); view.scroll = [workspace?.scrollTop || 0, window.scrollY];
  view.scope.deactivate(); view.root.remove();
  for (const portal of view.scope.portals) if (portal.isConnected) view.scope.portalHost.appendChild(portal);
}
function dispose(view) {
  window.dispatchEvent(new CustomEvent('zanotto:view-disposed', { detail: { root: view.root } }));
  view.scope.invalidate(); view.scope.dispose(); view.root.remove(); scopes.delete(view.scope.id); views.delete(view.key);
}
function trimViews() {
  while (views.size > 3) { const candidate = [...views.values()].find(view => view !== current); if (!candidate) break; dispose(candidate); }
}
async function loadStyles(template) {
  const present = new Set([...document.querySelectorAll('link[rel=stylesheet]')].map(link => link.href));
  await Promise.all(template.styles.filter(href => !present.has(href)).map(href => new Promise((resolve, reject) => {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = href;
    link.onload = resolve; link.onerror = () => { link.remove(); reject(new Error('Não foi possível carregar o visual desta tela.')); };
    // Keep the common layout overrides after page-specific styles.
    const layout = [...document.querySelectorAll('link[rel=stylesheet]')].find(item => /\/css\/layout\.css/.test(item.href));
    document.head.insertBefore(link, layout || null);
  })));
}
async function loadModules(view) {
  const scripts = [...view.root.querySelectorAll('script[data-page-module]')];
  for (const source of scripts) {
    if (view.scope.disposed) return;
    const code = source.textContent.replace(/'__PAGE_SCOPE_ID__'/g, JSON.stringify(view.scope.id))
      .replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\/assets\/[^"']+)\2/g, (_, before, quote, path) => before + quote + new URL(path, location.href).href + quote);
    source.remove();
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    try { await new Promise((resolve, reject) => { const script = document.createElement('script'); script.type = 'module'; script.src = url;
      script.onload = () => { script.remove(); resolve(); }; script.onerror = () => { script.remove(); reject(new Error('Não foi possível abrir esta tela.')); }; document.head.appendChild(script);
    }); } finally { URL.revokeObjectURL(url); }
  }
}
function reflect(view, url) {
  window.APP_CONFIG = absoluteConfig(view.template.config); document.title = view.template.title;
  document.querySelectorAll('.desktop-nav a,.bottom-nav a,.more-links a').forEach(link => {
    const path = new URL(link.href).pathname; const selected = path === url.pathname || path === '/configuracoes' && url.pathname.startsWith('/configuracoes/');
    if (selected) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
  });
  kernel.apply(view.template.config, url);
  const primary = document.querySelector('.bottom-nav a[aria-current=page]:not([hidden])');
  document.querySelector('.more-trigger')?.classList.toggle('is-current', !primary && Boolean(document.querySelector('.more-links a[aria-current=page]:not([hidden])')));
  main.removeAttribute('inert'); main.setAttribute('aria-busy', 'false');
  const workspace = document.querySelector('.app-workspace'); if (workspace) workspace.scrollTop = view.scroll[0]; window.scrollTo(0, view.scroll[1]);
}
async function show(template, url, ticket, { pop = false, replace = false, recovering = false } = {}) {
  if (ticket !== intent || suspended || !kernel.allowed(template.config, url)) return false;
  let view = views.get(template.key), fresh = !view;
  if (!view) view = createView(template);
  if (!recovering && kernel.blocked(url)) { if (fresh) dispose(view); return false; }
  deactivate(current); current = view;
  views.delete(view.key); views.set(view.key, view);
  main.replaceChildren(view.root);
  for (const portal of view.scope.portals) document.body.appendChild(portal);
  if (!pop) history[replace ? 'replaceState' : 'pushState']({ zanotto: true }, '', url);
  reflect(view, url); moveDialogs(view);
  view.scope.activate({ initial: fresh });
  if (fresh) {
    try { await loadModules(view); }
    catch (error) {
      if (view === current && ticket === intent && !suspended) { dispose(view); location.assign(url); }
      throw error;
    }
  }
  if (ticket !== intent || view !== current || suspended) return false;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) main.animate?.([{ opacity: .97, transform: 'translateY(2px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 130, easing: 'ease-out' });
  trimViews(); document.body.classList.remove('is-navigating');
  window.dispatchEvent(new CustomEvent('zanotto:navigated', { detail: { path: url.pathname, cached: !fresh } }));
  return true;
}
async function navigate(url, options = {}) {
  const ticket = ++intent; pending?.abort(); pending = null;
  if (keyFor(url) === current?.key && !suspended) { document.body.classList.remove('is-navigating'); return; }
  if (suspended || kernel.blocked(url)) { if (options.pop && current) history.replaceState({ zanotto: true }, '', current.template.url); return; }
  document.body.classList.add('is-navigating');
  try {
    if (!await kernel.before(url) || ticket !== intent || suspended) return;
    let template = templates.get(keyFor(url));
    if (!template) {
      const controller = new AbortController(); pending = controller;
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal, headers: { 'X-Zanotto-Navigation': '1' } });
      if (!response.ok) throw new Error('Não foi possível carregar esta tela. Tente novamente.');
      const final = new URL(response.url);
      if (!routes.has(final.pathname)) { location.assign(final); return; }
      template = templateFrom(new DOMParser().parseFromString(await response.text(), 'text/html'), final); url = final;
      const coreModules = ['appModuleUrl', 'apiModuleUrl', 'authModuleUrl', 'employeePolicyModuleUrl', 'pageRuntimeModuleUrl', 'pageScopeModuleUrl'];
      if (coreModules.some(key => template.config[key] !== current.template.config[key])) { location.assign(url); return; }
      if (ticket !== intent) return;
      await loadStyles(template); if (ticket !== intent) return;
      rememberTemplate(template);
    }
    const shown = await show(template, url, ticket, options);
    if (!shown && options.pop && ticket === intent && current) history.replaceState({ zanotto: true }, '', current.template.url);
  } catch (error) {
    if (ticket === intent && error.name !== 'AbortError') { kernel.report(error); if (options.pop && current) history.replaceState({ zanotto: true }, '', current.template.url); }
  } finally { if (ticket === intent) { pending = null; document.body.classList.remove('is-navigating'); } }
}

export function startPageNavigation(options) {
  if (kernel || window.APP_CONFIG.page.public) return;
  kernel = options; main = document.getElementById('conteudo'); if (!main) return;
  const template = templateFrom(document, new URL(location.href)); rememberTemplate(template);
  const root = document.createElement('div'); while (main.firstChild) root.appendChild(main.firstChild); main.appendChild(root);
  current = createView(template, root);
  // The active-work coordinator moves these initial dialogs before controllers mount.
  document.querySelectorAll('body > #demand-photos-dialog,body > #demand-confirm-dialog').forEach(dialog => current.scope.portals.add(dialog));
  current.scope.activate({ initial: true });
  for (const factory of factories.get(initialKey) || []) mountFactory(current, factory);
  moveDialogs(current);
  history.replaceState({ zanotto: true }, '', location.href);
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !routes.has(url.pathname) || url.hash) return;
    // A click on the current tab also cancels any slower pending destination.
    if (keyFor(url) === current?.key) { ++intent; pending?.abort(); pending = null; document.body.classList.remove('is-navigating'); event.preventDefault(); return; }
    if (event.defaultPrevented) return;
    event.preventDefault(); void navigate(url);
  });
  window.addEventListener('popstate', () => {
    const url = new URL(location.href); if (routes.has(url.pathname)) void navigate(url, { pop: true });
  });
  window.addEventListener('zanotto:suspend', () => {
    if (suspended) return; suspended = true; ++intent; pending?.abort(); pending = null;
    const template = current?.template;
    for (const view of [...views.values()]) dispose(view);
    // Only empty PHP templates survive a session check; operational data does not.
    templates.clear(); if (template) rememberTemplate(template);
    current = template ? { key: template.key, template } : null;
    main.replaceChildren(); main.inert = true; document.body.classList.remove('is-navigating');
  });
  window.addEventListener('zanotto:resume', () => {
    if (!suspended || !current) return; suspended = false;
    const template = current.template, url = new URL(location.href), ticket = ++intent;
    if (!kernel.allowed(template.config, url)) { location.replace('/'); return; }
    current = null; void show(template, url, ticket, { pop: true, recovering: true }).catch(kernel.report);
  });
}
