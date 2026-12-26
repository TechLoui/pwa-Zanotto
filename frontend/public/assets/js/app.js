// Bootstrap de toda página: guarda de login, menu por perfil, PWA.
const [{ currentUser, getToken, logout, getLoginPending }, { api, setTenantContext, setManagementContext, getServerTimeAnchor }, { applyBrand }, { employeePermissions, employeeTypeName, employeeIsAdmin, canSeeEmployeeLink, employeeRouteTarget, employeeManagementTabs, employeeCanManage, employeeIsManagementView, EMPLOYEE_MANAGEMENT_TABS }] = await Promise.all([
  import(window.APP_CONFIG.authModuleUrl),
  import(window.APP_CONFIG.apiModuleUrl),
  import(window.APP_CONFIG.brandModuleUrl),
  import(window.APP_CONFIG.employeePolicyModuleUrl || new URL('./employee-policy.js', import.meta.url).href),
]);
export { employeePermissions, employeeTypeName, employeeIsAdmin, employeeManagementTabs, employeeCanManage, employeeIsManagementView, EMPLOYEE_MANAGEMENT_TABS };
// Cosmetic assets must never delay authentication or prevent reading the data.
export let animateNumber = (elementOrId, value, options = {}) => {
  const element = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (!element) return;
  const decimals = options.decimals ?? (options.format === 'currency' ? 2 : 0);
  element.textContent = new Intl.NumberFormat('pt-BR', {
    ...(options.format === 'currency' ? { style: 'currency', currency: 'BRL' } : {}),
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  }).format(Number(value) || 0) + (options.suffix ?? (options.format === 'percent' ? '%' : ''));
};
export let resetAnimatedNumber = (elementOrId, placeholder = '—') => {
  const element = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (element) element.textContent = placeholder;
};
import(window.APP_CONFIG.motionModuleUrl).then(motion => { animateNumber = motion.animateNumber; resetAnimatedNumber = motion.resetAnimatedNumber; }).catch(() => {});

const page = window.APP_CONFIG.page;

export const state = { usuario: null, empresa: null, atendimentoAtual: null };
let bootAttempt = null, booted = false, hadSession = false, needsResume = document.hidden, lastVerified = 0, tenantWatchAdded = false;
let foregroundResumeRequested = false;
let recovery = null, initializationFailed = false;
let sessionGeneration = 0, resumeStatus = null, resumeStatusTimer = null;
let activeWork = null;
let recoveryRetryTimer = null, recoveryRetryAttempts = 0;
function cancelRecoveryRetry() { if (recoveryRetryTimer !== null) clearTimeout(recoveryRetryTimer); recoveryRetryTimer = null; }
let navigationStarted = false;
let navigationVerification = null;
let roomServiceFeed = null, roomServiceSound = null, roomServiceAlertsPromise = null, alertsVerified = false, soundButton = null;
let operationLive = null, operationLivePromise = null, operationVerified = false;
let pushNotificationsPromise = null;
function initializePushNotifications() {
  if (page.public || !state.usuario?.uid || !state.empresa?.id || pushNotificationsPromise || !window.APP_CONFIG.pushNotificationsModuleUrl) return;
  pushNotificationsPromise = import(window.APP_CONFIG.pushNotificationsModuleUrl).then(module => module.createPushNotifications({
    usuario: state.usuario, empresa: state.empresa, api, toast, version: window.APP_CONFIG.frontendVersion,
  })).catch(() => { pushNotificationsPromise = null; });
}
function initializeOperationLive() {
  const usuarioId = state.usuario?.uid, empresaId = state.empresa?.id || state.usuario?.empresaId;
  if (page.public || !usuarioId || !empresaId || operationLivePromise || !window.APP_CONFIG.operationLiveModuleUrl) return;
  operationLivePromise = import(window.APP_CONFIG.operationLiveModuleUrl).then(({ createOperationLive }) => {
    operationLive = createOperationLive({ apiUrl: window.APP_CONFIG.apiUrl, usuarioId, empresaId,
      async getToken(force) { return (await currentUser())?.uid === usuarioId ? getToken(force) : null; },
      onChange(change) {
        window.dispatchEvent(new CustomEvent('zanotto:operation-change', { detail: change }));
        if (change.collections.includes('pedidos_quarto') && alertsVerified && roomServiceFeed) void roomServiceFeed.refresh({ force: true }).catch(() => {});
      },
    });
    if (operationVerified) operationLive.resume();
  }).catch(() => { operationLive = null; operationLivePromise = null; });
}
window.addEventListener('zanotto:suspend', () => { operationVerified = false; operationLive?.suspend(); });
window.addEventListener('zanotto:resume', () => { operationVerified = true; operationLive?.resume(); });
export async function getRoomServiceFeed() { await roomServiceAlertsPromise; return roomServiceFeed; }
function showSoundActivation(blocked) {
  if (!blocked || !alertsVerified) { if (soundButton) soundButton.hidden = true; return; }
  if (!soundButton) {
    soundButton = document.createElement('button'); soundButton.type = 'button'; soundButton.className = 'room-sound-activate';
    soundButton.setAttribute('aria-label', 'Ativar avisos sonoros dos pedidos de quarto');
    soundButton.innerHTML = '<img src="/assets/img/icons-modern/notifications.webp" width="25" height="25" alt=""><span>Ativar som</span>';
    soundButton.addEventListener('click', async () => {
      if (!alertsVerified || !roomServiceSound) return;
      soundButton.disabled = true;
      try { await roomServiceSound.unlock(); } finally { soundButton.disabled = false; }
    });
    document.body.appendChild(soundButton);
  }
  soundButton.hidden = false;
}
function initializeRoomServiceAlerts() {
  const role = state.usuario?.role, empresaId = state.empresa?.id || state.usuario?.empresaId;
  if (role === 'camareira' && !employeePermissions(state.usuario).servicoQuarto && !employeeCanManage(state.usuario, 'servico_quarto')) return;
  if (!['camareira', 'gestor', 'super_admin'].includes(role) || !empresaId || roomServiceAlertsPromise || !window.APP_CONFIG.roomServiceFeedModuleUrl || !window.APP_CONFIG.roomServiceSoundModuleUrl) return;
  roomServiceAlertsPromise = Promise.all([import(window.APP_CONFIG.roomServiceFeedModuleUrl), import(window.APP_CONFIG.roomServiceSoundModuleUrl)]).then(([feed, sound]) => {
    roomServiceSound = sound.createRoomServiceSound({ usuarioId: state.usuario.uid, empresaId, role, soundUrl: window.APP_CONFIG.roomServiceSoundUrl, onBlocked: showSoundActivation });
    roomServiceFeed = feed.createRoomServiceFeed({ api, usuarioId: state.usuario.uid, empresaId, role: role === 'camareira' && !employeePermissions(state.usuario).servicoQuarto && employeeCanManage(state.usuario, 'servico_quarto') ? 'gestor' : role, onItems: items => roomServiceSound.observe(items) });
    if (alertsVerified) { roomServiceSound.resume(); void roomServiceFeed.resume().catch(() => {}); }
  }).catch(() => { roomServiceFeed = null; });
}
window.addEventListener('zanotto:suspend', () => {
  alertsVerified = false; roomServiceSound?.suspend(); roomServiceFeed?.suspend(); showSoundActivation(false);
});
window.addEventListener('zanotto:resume', () => {
  alertsVerified = state.usuario?.role !== 'camareira' || employeePermissions(state.usuario).servicoQuarto || employeeCanManage(state.usuario, 'servico_quarto');
  if (!alertsVerified) { roomServiceSound?.suspend(); roomServiceFeed?.suspend(); showSoundActivation(false); return; }
  roomServiceSound?.resume(); if (roomServiceFeed) void roomServiceFeed.resume().catch(() => {});
});
const blockedSurfaces = new Map();
function blockSessionSurfaces() {
  document.querySelectorAll('.app-workspace,.app-sidebar,.bottom-nav,.sidebar-toggle,.more-panel,#form-login').forEach(el => {
    if (!blockedSurfaces.has(el)) blockedSurfaces.set(el, el.inert); el.inert = true;
  });
}
function clearResumeStatus() {
  if (resumeStatusTimer !== null) clearTimeout(resumeStatusTimer); resumeStatusTimer = null;
  if (resumeStatus) resumeStatus.hidden = true;
}
function showResumeStatus({ offline = false, error = null } = {}) {
  clearResumeStatus();
  if (recovery && booted) recovery.hidden = true;
  const ticket = sessionGeneration;
  const show = () => {
    resumeStatusTimer = null;
    if (ticket !== sessionGeneration || !needsResume || document.hidden) return;
    if (!resumeStatus) {
      resumeStatus = document.createElement('aside'); resumeStatus.id = 'session-sync-status'; resumeStatus.className = 'session-sync-status';
      resumeStatus.innerHTML = '<span data-sync-message></span><button type="button" data-sync-retry hidden>Reconectar</button>';
      resumeStatus.querySelector('[data-sync-retry]').addEventListener('click', () => { cancelRecoveryRetry(); recoveryRetryAttempts = 0; void startBoot(true); });
      resumeStatus.setAttribute('role', 'status'); resumeStatus.setAttribute('aria-live', 'polite'); document.body.appendChild(resumeStatus);
    }
    resumeStatus.classList.toggle('has-retry', Boolean(error));
    resumeStatus.querySelector('[data-sync-message]').textContent = offline ? 'Sem conexão. Atendimento salvo.' : error ? 'Reconectando. Atendimento salvo.' : 'Atualizando conexão…';
    resumeStatus.querySelector('[data-sync-retry]').hidden = !error;
    resumeStatus.hidden = false;
  };
  if (offline || error) show(); else resumeStatusTimer = setTimeout(show, 650);
}
function suspendSession() {
  cancelRecoveryRetry();
  needsResume = true; sessionGeneration++;
  if (booted) blockSessionSurfaces();
  if (document.hidden) clearResumeStatus();
  window.dispatchEvent(new Event('zanotto:suspend'));
}
function recoverSession(error = null) {
  clearResumeStatus();
  if (booted && activeWork?.selected && !error?.authInitializationFailed) {
    if (recovery) recovery.hidden = true;
    blockSessionSurfaces();
    // Preserve the painted service, clock and photo step. Actions are locked by
    // the suspended coordinator; navigation remains blocked until verification.
    const workspace = document.querySelector('.app-workspace');
    if (workspace && blockedSurfaces.get(workspace) === false) workspace.inert = false;
    showResumeStatus({ offline: navigator.onLine === false, error });
    if (error && navigator.onLine !== false && !document.hidden && recoveryRetryAttempts < 2 && recoveryRetryTimer === null) {
      const delay = [1200, 4000][recoveryRetryAttempts++];
      recoveryRetryTimer = setTimeout(() => { recoveryRetryTimer = null; if (needsResume && !document.hidden) void startBoot(true); }, delay);
    }
    return;
  }
  if (!recovery) {
    recovery = document.createElement('section'); recovery.id = 'session-recovery'; recovery.className = 'session-recovery';
    recovery.setAttribute('aria-label', 'Reconectar acesso'); recovery.setAttribute('role', 'alert');
    recovery.innerHTML = '<div class="session-recovery-card"><h2>Vamos retomar seu acesso</h2><p data-session-message></p><div class="form-actions"><button type="button" class="btn btn-primary" data-session-retry>Tentar novamente</button><button type="button" class="btn btn-secundario" data-session-logout>Trocar de conta</button></div></div>';
    document.body.appendChild(recovery);
    recovery.querySelector('[data-session-retry]').addEventListener('click', () => initializationFailed ? location.reload() : void startBoot(true));
    recovery.querySelector('[data-session-logout]').addEventListener('click', logout);
  }
  initializationFailed = error?.authInitializationFailed === true;
  recovery.querySelector('[data-session-message]').textContent = error ? (navigator.onLine === false ? 'Você está sem conexão. Sua conta continua salva neste aparelho.' : error.message || 'Não foi possível sincronizar agora. Sua conta continua conectada.') : 'Sincronizando sua sessão e seus serviços…';
  recovery.querySelector('[data-session-retry]').disabled = !error;
  recovery.hidden = false;
  window.dispatchEvent(new Event('zanotto:boot-recovery'));
  blockSessionSurfaces();
}
function sessionVerified(initial = false) {
  cancelRecoveryRetry(); recoveryRetryAttempts = 0;
  clearResumeStatus();
  if (recovery) recovery.hidden = true;
  blockedSurfaces.forEach((inert, element) => { if (element.isConnected) element.inert = inert; }); blockedSurfaces.clear();
  needsResume = document.hidden; lastVerified = performance.now();
  initializePushNotifications();
  if (!document.hidden) window.dispatchEvent(new CustomEvent('zanotto:resume', { detail: { initial } }));
}

let readyResolve;
const ready = new Promise((r) => (readyResolve = r));
/** Executa cb depois que o usuário e a empresa foram carregados. */
export const onReady = (cb) => ready.then(() => cb(state));
function profileChanged(user) {
  return user.uid !== state.usuario.uid || user.role !== state.usuario.role || user.empresaId !== state.usuario.empresaId || user.tipoFuncionarioId !== state.usuario.tipoFuncionarioId || user.funcaoOperacional !== state.usuario.funcaoOperacional || JSON.stringify(employeeManagementTabs(user)) !== JSON.stringify(employeeManagementTabs(state.usuario)) || JSON.stringify(employeePermissions(user)) !== JSON.stringify(employeePermissions(state.usuario));
}
function applyRoleVisibility() {
  const role = state.usuario?.role, management = employeeIsManagementView(state.usuario);
  document.querySelectorAll('[data-roles]').forEach(element => {
    const roles = element.dataset.roles.split(','), navigation = element.closest('.desktop-nav,.bottom-nav,.more-panel');
    element.hidden = !(roles.includes(role) && !(management && !navigation && roles.length === 1 && roles[0] === 'camareira') || management && !navigation && roles.includes('gestor'));
  });
  document.querySelectorAll('[data-management-tab]').forEach(element => { element.hidden = !employeeCanManage(state.usuario, element.dataset.managementTab); });
}
async function verifyNavigationSession() {
  if (performance.now() - lastVerified < 30000) return true;
  if (navigationVerification) return navigationVerification;
  navigationVerification = (async () => {
    try {
      const me = await api.get('/auth/me');
      if (needsResume || document.hidden) return false;
      if (profileChanged(me.usuario)) { suspendSession(); document.body.inert = true; location.reload(); return false; }
      state.usuario = me.usuario; state.atendimentoAtual = me.atendimentoAtual;
      if (state.usuario.role !== 'super_admin') state.empresa = me.empresa;
      if (activeWork && !await activeWork.verify(me.atendimentoAtual)) return false;
      lastVerified = performance.now(); return true;
    } catch (error) {
      if (error.code === 'SESSION_READ_ABORTED') return false;
      suspendSession();
      if ([401, 403, 404].includes(error.status)) { await logout(); return false; }
      recoverSession(error); return false;
    }
  })().finally(() => { navigationVerification = null; });
  return navigationVerification;
}
function initializePageNavigation() {
  if (navigationStarted || page.public || !window.APP_CONFIG.pageRuntimeModuleUrl) return;
  navigationStarted = true;
  import(window.APP_CONFIG.pageRuntimeModuleUrl).then(({ startPageNavigation }) => startPageNavigation({
    allowed(config, url) {
      const roles = config.page?.roles || [];
      return Boolean(state.usuario && !config.page?.public && (!roles.length || roles.includes(state.usuario.role) || employeeIsManagementView(state.usuario, url.pathname)) && !employeeRouteTarget(state.usuario, url.pathname));
    },
    blocked() {
      if (activeWork?.selected) { toast('Finalize ou cancele o atendimento atual para continuar.'); return true; }
      return Boolean(document.querySelector('dialog[open],.camera') || needsResume || recovery && !recovery.hidden);
    },
    async before() {
      if (needsResume || recovery && !recovery.hidden) { await startBoot(true); return false; }
      return !document.hidden && Boolean(state.usuario) && await verifyNavigationSession();
    },
    apply(config, url) {
      const role = state.usuario.role;
      setManagementContext(employeeIsManagementView(state.usuario, url.pathname));
      applyRoleVisibility();
      bind('usuario', state.usuario.nome); bind('inicial', state.usuario.nome?.trim().slice(0, 1).toLocaleUpperCase('pt-BR') || 'C');
      bind('empresa', state.empresa?.nome);
      bind('perfil', { super_admin: 'Administrador do grupo', gestor: 'Gestor da propriedade', camareira: employeeTypeName(state.usuario) }[role] || '');
      document.getElementById('conteudo')?.querySelectorAll('[data-action=logout]').forEach(button => button.addEventListener('click', logout));
      applyBrand(state.empresa); applyEmployeeScope();
      if (role === 'camareira') {
        const label = { '/demandas': employeeIsAdmin(state.usuario) && employeePermissions(state.usuario).quartos ? 'Governança' : 'Demandas', '/historico': 'Histórico', '/admin-operacional': 'Admin' }[url.pathname];
        if (label) document.title = `${label} · ${state.empresa?.nome || 'Casa Zanotto'}`;
      }
    },
    report(error) { toast(error?.message || 'Não foi possível abrir esta tela. Tente novamente.', true); },
  })).catch(error => { navigationStarted = false; recoverSession(Object.assign(error, { authInitializationFailed: true })); });
}
function applyEmployeeScope() {
  if (state.usuario?.role !== 'camareira') return true;
  const policy = employeePermissions(state.usuario);
  document.body.dataset.employeeType = state.usuario.tipoFuncionarioId || 'camareira';
  document.body.dataset.employeeRooms = String(policy.quartos);
  document.body.dataset.employeeAdmin = String(employeeIsAdmin(state.usuario));
  document.body.dataset.employeeManagement = String(employeeIsManagementView(state.usuario));
  document.querySelectorAll('.desktop-nav a,.bottom-nav a,.more-links a').forEach(link => {
    link.hidden = !canSeeEmployeeLink(state.usuario, link.getAttribute('href'), link.dataset.roles || '');
    if (link.closest('.bottom-nav') && link.dataset.roles !== 'camareira') link.hidden = true;
    if (link.getAttribute('href') === '/demandas' && link.dataset.roles === 'camareira') {
      const label = employeeIsAdmin(state.usuario) && policy.quartos ? 'Governança' : 'Demandas';
      const text = link.querySelector('span'); if (text) text.textContent = label;
      link.setAttribute('aria-label', label);
    }
  });
  document.querySelectorAll('[data-requires-rooms]').forEach(element => element.hidden = !policy.quartos);
  document.querySelectorAll('[data-requires-room-service]').forEach(element => element.hidden = !policy.servicoQuarto);
  bind('perfil', employeeTypeName(state.usuario));
  document.querySelector('[data-toggle-more]')?.setAttribute('hidden', '');
  if (employeeIsManagementView(state.usuario)) {
    document.querySelector('.bottom-nav a[aria-current]')?.removeAttribute('aria-current');
    document.querySelector('.bottom-nav a[href="/admin-operacional"]')?.setAttribute('aria-current', 'page');
  }
  const target = employeeRouteTarget(state.usuario, location.pathname);
  if (target) { location.replace(target); return false; }
  return true;
}

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function toast(msg, erro = false) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.toggle('toast-erro', erro);
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 3500);
}

export const STATUS_QUARTO = {
  sujo: { label: 'Sujo', classe: 'st-sujo' },
  em_limpeza: { label: 'Limpando', classe: 'st-andamento' },
  limpo: { label: 'Limpo', classe: 'st-limpo' },
};
export const STATUS_LIMPEZA = {
  pendente: { label: 'Pendente', classe: 'st-sujo' },
  em_andamento: { label: 'Em andamento', classe: 'st-andamento' },
  concluida: { label: 'Concluída', classe: 'st-limpo' },
  cancelada: { label: 'Cancelada', classe: 'st-neutro' },
};
export const ORIGEM = { checkout: 'Check-out', hospede: 'Hóspede (QR)', manual: 'Governança', artax: 'Sujo no Artax' };

export function badge(mapa, valor) {
  const s = mapa[valor] || { label: valor || '-', classe: 'st-neutro' };
  return `<span class="badge ${s.classe}">${esc(s.label)}</span>`;
}
export const moeda = (v) => Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const dataHora = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '-');
export function hojeISO(offsetDias = 0) {
  const d = new Date(Date.now() + offsetDias * 864e5);
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
}
export function inicioDoMesISO() {
  return hojeISO().slice(0, 8) + '01';
}

function bind(name, value) {
  document.querySelectorAll(`[data-bind="${name}"]`).forEach((el) => (el.textContent = value || ''));
}

function renderBrandProperty(empresa, empresas = null, activeId = null) {
  const triggers = [...document.querySelectorAll('[data-property-trigger]')];
  if (!triggers.length) return;
  const staff = state.usuario?.role === 'camareira';
  const fallback = () => location.assign(empresas ? '/empresas' : staff ? '/demandas' : '/');
  triggers.forEach(trigger => {
    trigger.disabled = false;
    trigger.setAttribute('aria-label', empresas ? 'Escolher propriedade' : `${staff ? 'Demandas' : 'Início'}. ${empresa?.nome || 'Sua propriedade'}`);
    trigger.title = empresas ? 'Trocar propriedade' : staff ? 'Demandas' : 'Início';
    trigger.addEventListener('click', fallback);
  });
  if (!empresas || !window.APP_CONFIG.propertySwitcherModuleUrl) return;
  import(window.APP_CONFIG.propertySwitcherModuleUrl).then(module => {
    if (!triggers.every(trigger => trigger.isConnected)) return;
    module.mountPropertySwitcher(triggers, {
      properties: empresas, activeId,
      onSelect(id) {
        if (id === activeId || !empresas.some(property => property.ativo === true && property.id === id)) return;
        try { localStorage.setItem('empresaAtiva', id); document.body.inert = true; location.reload(); }
        catch { toast('Não foi possível trocar a propriedade. Tente novamente.', true); }
      },
      onCreate() {
        if (location.pathname === '/empresas') document.getElementById('cadastrar-propriedade')?.click();
        else location.assign('/empresas?cadastrar=1');
      },
    });
    triggers.forEach(trigger => trigger.removeEventListener('click', fallback));
  }).catch(() => {});
}

/**
 * Super admin trabalha "dentro" de um hotel por vez (enviado como X-Empresa-Id).
 * A logo abre a troca de propriedade; escolhe sozinha se só houver uma.
 * Retorna false se precisou redirecionar.
 */
async function escolherEmpresaSuperAdmin() {
  const empresas = (await api.get('/empresas')).filter(e => e.ativo === true);
  let ativa = localStorage.getItem('empresaAtiva');
  if (!empresas.some((e) => e.id === ativa)) {
    ativa = empresas.length === 1 ? empresas[0].id : null;
    if (ativa) localStorage.setItem('empresaAtiva', ativa);
    else localStorage.removeItem('empresaAtiva');
  }
  state.empresa = empresas.find((e) => e.id === ativa) || null;
  setTenantContext(ativa);
  renderBrandProperty(state.empresa, empresas, ativa);
  if (!tenantWatchAdded) {
    tenantWatchAdded = true;
    window.addEventListener('storage', event => {
      if (event.key !== 'empresaAtiva' && event.key !== null) return;
      if (localStorage.getItem('empresaAtiva') !== ativa) { document.body.inert = true; location.reload(); }
    });
  }

  applyBrand(state.empresa);
  if (!ativa && location.pathname !== '/empresas') {
    location.href = '/empresas';
    return false;
  }
  return true;
}

async function boot(resuming = false) {
  if (getLoginPending?.()) {
    if (!page.public) { location.replace('/login'); return; }
    return readyResolve();
  }
  // Installed windows can begin life hidden behind their native launch screen.
  // Wait for foreground rather than leaving work verification unresumed.
  if (document.hidden) { needsResume = true; return; }
  const startup = globalThis.window?.__zanottoStartup;
  const bootstrap = globalThis.window?.__zanottoBootstrap;
  async function observeStartup(component, operation) {
    // Diagnostics must never change authentication or expose profile contents.
    try { startup?.mark?.(component, 'pending'); } catch {}
    try {
      const value = await operation();
      try { startup?.mark?.(component, 'ready'); } catch {}
      return value;
    } catch (error) {
      try { startup?.fail?.(component, error); } catch {}
      throw error;
    }
  }
  const ticket = sessionGeneration, current = () => ticket === sessionGeneration && !document.hidden;
  const user = await observeStartup('session', currentUser);
  if (!current()) return;
  hadSession = Boolean(user);
  if (resuming && user) await observeStartup('token', () => getToken()); // Firebase renews an expired token; no forced refresh per focus.
  if (!current()) return;

  if (page.public) {
    if (getLoginPending?.()) return readyResolve();
    if (user && location.pathname === '/login') {
      try {
        const me = await observeStartup('profile', () => api.get('/auth/me'));
        if (!current()) return;
        if (getLoginPending?.()) return readyResolve();
        location.replace(me.usuario.role === 'super_admin' ? '/empresas' : me.usuario.role === 'camareira' ? '/demandas' : '/');
      } catch (error) { if (error.sessionCleared) return; if ([401, 403, 404].includes(error.status)) return logout(); throw error; }
    }
    if (!user) sessionVerified(!booted);
    return readyResolve();
  }
  if (!user) return (location.href = '/login');

  let verifiedWork;
  try {
    const me = await observeStartup('profile', () => api.get('/auth/me'));
    if (!current()) return;
    if (booted && profileChanged(me.usuario)) {
      document.body.inert = true; location.reload(); return;
    }
    state.usuario = me.usuario;
    setManagementContext(employeeIsManagementView(state.usuario));
    if (!booted || me.usuario.role !== 'super_admin') state.empresa = me.empresa;
    state.atendimentoAtual = me.atendimentoAtual;
    verifiedWork = me.atendimentoAtual;
  } catch (e) {
    if (e.sessionCleared) return;
    if ([401, 403, 404].includes(e.status)) return logout();
    throw e;
  }

  // Old links are redirected before a page engine loads. An active service is
  // restored on Demandas from the same server pointer, without a job mutation.
  const employeeTarget = employeeRouteTarget(state.usuario, location.pathname);
  if (employeeTarget) { location.replace(employeeTarget); return; }

  async function verifyCurrentWork() {
    if (!current()) return false;
    if (state.usuario.role !== 'camareira') return true;
    if (!activeWork) {
      const module = typeof bootstrap?.loadModule === 'function'
        ? await bootstrap.loadModule('work-module', window.APP_CONFIG.activeWorkModuleUrl)
        : await observeStartup('work-module', () => import(window.APP_CONFIG.activeWorkModuleUrl));
      if (!current()) return false;
      activeWork = module.createActiveWorkCoordinator({ api, usuarioId: state.usuario.uid, empresaId: state.usuario.empresaId, getServerTimeAnchor, toast });
    }
    if (!current()) return false;
    // The workflow may load its screen and dependencies. A stalled import must
    // reach session recovery while preserving the server's existing work.
    return typeof bootstrap?.run === 'function'
      ? bootstrap.run('work', () => activeWork.verify(verifiedWork))
      : observeStartup('work', () => activeWork.verify(verifiedWork));
  }
  if (booted) { if (!await verifyCurrentWork() || !current() || !applyEmployeeScope()) return; initializeRoomServiceAlerts(); initializeOperationLive(); sessionVerified(false); return; }

  const role = state.usuario.role;
  if (page.roles.length && !page.roles.includes(role) && !employeeIsManagementView(state.usuario)) return (location.href = '/');
  document.body.dataset.role = role;

  applyRoleVisibility();
  if (role === 'camareira') {
    const titles = { '/demandas': employeeIsAdmin(state.usuario) && employeePermissions(state.usuario).quartos ? 'Governança' : 'Demandas', '/admin-operacional': 'Admin', '/historico': 'Histórico' };
    const title = titles[location.pathname.replace(/\/$/, '') || '/'];
    if (title) document.title = `${title} · ${state.empresa?.nome || 'Casa Zanotto'}`;
    if (document.querySelector('.bottom-nav a[aria-current="page"]:not([hidden])')) document.querySelector('.more-trigger')?.classList.remove('is-current');
  }
  bind('usuario', state.usuario.nome);
  bind('inicial', state.usuario.nome?.trim().slice(0, 1).toLocaleUpperCase('pt-BR') || 'C');
  bind('perfil', { super_admin: 'Administrador do grupo', gestor: 'Gestor da propriedade', camareira: employeeTypeName(state.usuario) }[role] || '');
  document.querySelectorAll('[data-action="logout"]').forEach((b) => b.addEventListener('click', logout));

  if (role === 'super_admin') {
    if (!(await escolherEmpresaSuperAdmin())) return;
  } else {
    setTenantContext(null);
    bind('empresa', state.empresa?.nome);
    renderBrandProperty(state.empresa);
    applyBrand(state.empresa);
  }

  if (!await verifyCurrentWork() || !current() || !applyEmployeeScope()) return;

  document.getElementById('conteudo')?.removeAttribute('inert');
  document.getElementById('conteudo')?.setAttribute('aria-busy', 'false');
  document.body.classList.remove('is-loading');
  booted = true;
  initializeRoomServiceAlerts();
  initializeOperationLive();
  readyResolve();
  sessionVerified(true);
  initializePageNavigation();
}

function shouldResumeBoot() { return needsResume || !page.public && !booted; }
function startBoot(resuming = false) {
  if (page.public && getLoginPending?.()) return Promise.resolve();
  if (bootAttempt) {
    if (resuming) foregroundResumeRequested = true;
    return bootAttempt;
  }
  if (resuming) {
    suspendSession();
    if (booted) showResumeStatus();
    else if (hadSession || !page.public) recoverSession();
  }
  bootAttempt = boot(resuming).catch(error => {
    if (error.code === 'SESSION_READ_ABORTED') return;
    suspendSession();
    if (error.status !== 401) recoverSession(error);
  }).finally(() => {
    bootAttempt = null;
    const retry = foregroundResumeRequested; foregroundResumeRequested = false;
    // A visibility/focus event may have arrived before the suspended attempt
    // settled. Retry that explicit request once, never loop on a network error.
    if (retry && !document.hidden && shouldResumeBoot()) queueMicrotask(() => { void startBoot(true); });
  });
  return bootAttempt;
}

window.addEventListener('zanotto:login-restored', () => {
  if (!page.public || location.pathname !== '/login') return;
  queueMicrotask(() => { if (bootAttempt) bootAttempt.finally(() => startBoot()); else void startBoot(); });
});
window.addEventListener('zanotto:auth-restored', () => {
  if (document.hidden || booted && !needsResume) return;
  void startBoot(true);
});
window.addEventListener('zanotto:work-verification-failed', event => {
  suspendSession(); recoverSession(new Error(event.detail?.message || 'Não foi possível conferir seu atendimento. Tente novamente.'));
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) suspendSession();
  else if (shouldResumeBoot()) void startBoot(true);
});
window.addEventListener('pagehide', suspendSession);
window.addEventListener('pageshow', event => {
  if (event.persisted) { suspendSession(); void startBoot(true); }
  else if (needsResume && !document.hidden) void startBoot(true);
});
window.addEventListener('online', () => { if (needsResume || recovery && !recovery.hidden) void startBoot(true); });
window.addEventListener('offline', () => {
  suspendSession();
  if (booted) showResumeStatus({ offline: true });
  else if (hadSession || !page.public) recoverSession(new Error('Você está sem conexão. Sua conta continua salva neste aparelho.'));
});
window.addEventListener('focus', () => { if (needsResume && !document.hidden && performance.now() - lastVerified > 1000) void startBoot(true); });

onReady(() => {
  if (page.public || !window.APP_CONFIG.cancellationNoticesModuleUrl
    || !['solicitacoes','quartos','servicos','demandas'].some(tab => employeeCanManage(state.usuario, tab))) return;
  import(window.APP_CONFIG.cancellationNoticesModuleUrl).then(({ createCancellationNotices }) => {
    createCancellationNotices({ api, toast });
  }).catch(() => {});
});

void startBoot();
