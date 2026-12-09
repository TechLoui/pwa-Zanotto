// Start shared async modules once, in dependency order, before page controllers.
// Older WebKit loaders can expose uninitialized exports when several scripts
// import the same top-level-await dependency at the same time.
(() => {
  if (window.__zanottoBootstrap) return;
  const config = window.APP_CONFIG || {}, modules = new Map();
  const schedule = globalThis.setTimeout.bind(globalThis), cancel = globalThis.clearTimeout.bind(globalThis);
  const mark = (component, status) => { try { window.__zanottoStartup?.mark(component, status); } catch {} };
  const fail = (component, error) => { try { window.__zanottoStartup?.fail(component, error); } catch {} };
  function run(component, operation, milliseconds = 20000) {
    mark(component, 'pending');
    return new Promise((resolve, reject) => {
      let settled = false;
      const finish = (failed, result) => {
        if (settled) return;
        settled = true; cancel(timer);
        if (failed) {
          const error = result && typeof result === 'object' ? result : new Error('Não foi possível preparar esta etapa.');
          if (error.code === 'SESSION_READ_ABORTED') mark(component, 'ready');
          else fail(component, error);
          reject(error);
        } else { mark(component, 'ready'); resolve(result); }
      };
      const timer = schedule(() => finish(true, Object.assign(new Error('O aplicativo demorou para preparar esta etapa.'), {
        name: 'TimeoutError', code: 'STARTUP_TIMEOUT',
      })), milliseconds);
      Promise.resolve().then(operation).then(value => finish(false, value), error => finish(true, error));
    });
  }
  function loadModule(component, value) {
    let url;
    try {
      url = new URL(value, location.href);
      if (url.origin !== location.origin || !/^\/assets\/js\/[A-Za-z0-9_-]+\.js$/.test(url.pathname)) throw Error('Invalid module');
    } catch {
      const error = Object.assign(new Error('Não foi possível preparar o aplicativo.'), { name: 'SecurityError' });
      fail(component, error); return Promise.reject(error);
    }
    if (!modules.has(url.href)) {
      const pending = run(component, () => import(url.href));
      modules.set(url.href, pending);
      pending.catch(() => { if (modules.get(url.href) === pending) modules.delete(url.href); });
    }
    return modules.get(url.href);
  }
  function requireExport(component, value, keys) {
    try {
      if (keys.some(key => typeof value[key] !== 'function')) throw new TypeError('A etapa do aplicativo não terminou de carregar.');
    } catch (error) { fail(component, error); throw error; }
    return value;
  }
  window.__zanottoBootstrap = Object.freeze({ run, loadModule });
  mark('bootstrap', 'pending'); mark('page', 'pending');
  async function start() {
    requireExport('auth', await loadModule('auth', config.authModuleUrl), ['currentUser', 'getToken', 'logout']);
    const api = await loadModule('api', config.apiModuleUrl);
    try { if (typeof api.api?.get !== 'function') throw new TypeError('Não foi possível preparar a conexão do aplicativo.'); }
    catch (error) { fail('api', error); throw error; }
    requireExport('policy', await loadModule('policy', config.employeePolicyModuleUrl), ['employeePermissions']);
    requireExport('brand', await loadModule('brand', config.brandModuleUrl), ['applyBrand']);
    if (!config.page?.public && config.pageRuntimeModuleUrl) {
      requireExport('runtime', await loadModule('runtime', config.pageRuntimeModuleUrl), ['registerPageModule', 'startPageNavigation']);
    }
    requireExport('app', await loadModule('app', config.appModuleUrl), ['onReady']);
    for (const source of [...document.querySelectorAll('script[data-startup-module]')]) {
      let objectUrl;
      try { await run('page', () => new Promise((resolve, reject) => {
        const script = document.createElement('script'); script.type = 'module';
        for (const attribute of source.attributes) {
          if (!['type', 'data-startup-module'].includes(attribute.name)) script.setAttribute(attribute.name, attribute.value);
        }
        // Inline module load events differ across engines. Use the same Blob
        // module strategy as the page router, with absolute local imports.
        const code = source.textContent.replace(/(\bfrom\s*|\bimport\s*\(\s*)(["'])(\/assets\/[^"']+)\2/g,
          (_, before, quote, path) => before + quote + new URL(path, location.href).href + quote);
        objectUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
        script.src = objectUrl;
        // The page runtime keeps this template for foreground restoration.
        // Retain its controller text even though the first execution uses src.
        script.textContent = source.textContent;
        script.onload = resolve;
        script.onerror = () => reject(new Error('Não foi possível abrir esta tela.'));
        source.replaceWith(script);
      })); } finally { if (objectUrl) URL.revokeObjectURL(objectUrl); }
    }
    mark('page', 'ready'); mark('bootstrap', 'ready');
    window.dispatchEvent(new Event('zanotto:startup-complete'));
  }
  start().catch(error => {
    fail('bootstrap', error);
    window.dispatchEvent(new Event('zanotto:startup-failed'));
  });
})();
