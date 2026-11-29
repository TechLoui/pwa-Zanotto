// Browser preference and presentation only: no auth, tenant or API state.
const sidebar = document.getElementById('app-sidebar'), toggle = document.getElementById('sidebar-toggle');
if (sidebar && toggle) {
  const KEY = 'zanotto:sidebar:collapsed', desktop = matchMedia('(min-width: 961px)'), reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const account = sidebar.querySelector('[data-sidebar-account]');
  const flyout = document.createElement('div'); flyout.id = 'sidebar-tooltip'; flyout.className = 'sidebar-flyout'; flyout.setAttribute('role', 'tooltip'); flyout.setAttribute('aria-hidden', 'true'); flyout.hidden = true; document.body.appendChild(flyout);
  let current = null, dismissed = null, timer = 0, animation = null;
  const collapsed = () => desktop.matches && document.documentElement.dataset.sidebarCollapsed === 'true';
  const label = source => source === toggle ? toggle.getAttribute('aria-label') : source === account ? sidebar.querySelector('[data-bind=usuario]')?.textContent || 'Sua conta' : source.querySelector('span:last-child')?.textContent.trim() || source.getAttribute('aria-label') || source.textContent.trim();
  function hide() { clearTimeout(timer); timer = 0; animation?.cancel(); flyout.hidden = true; flyout.replaceChildren(); current = null; }
  function accountLabel() {
    if (!account) return;
    const name = sidebar.querySelector('[data-bind=usuario]')?.textContent || 'Sua conta', role = sidebar.querySelector('[data-bind=perfil]')?.textContent || '';
    account.setAttribute('aria-label', `${name}${role ? ` · ${role}` : ''}`);
  }
  function syncControls() { toggle.setAttribute('aria-expanded', String(!collapsed())); toggle.setAttribute('aria-label', collapsed() ? 'Expandir menu lateral' : 'Recolher menu lateral'); if (account) account.tabIndex = collapsed() ? 0 : -1; }
  function apply(value, persist = false) {
    hide(); document.documentElement.dataset.sidebarCollapsed = String(value); syncControls();
    if (persist) { try { localStorage.setItem(KEY, String(value)); } catch {} }
  }
  function sourceFor(target) {
    if (!(target instanceof Element) || !desktop.matches) return null;
    const source = target.closest('#sidebar-toggle, #app-sidebar .desktop-nav a, #app-sidebar .account-logout, [data-sidebar-account]');
    if (!source || (source !== toggle && !collapsed()) || source.closest('[hidden]') || source.disabled || document.body.classList.contains('is-loading')) return null;
    const rect = source.getBoundingClientRect(); return rect.width && rect.height && getComputedStyle(source).visibility === 'visible' ? source : null;
  }
  function position() {
    if (!current || flyout.hidden) return;
    const rect = current.getBoundingClientRect(), rail = sidebar.getBoundingClientRect();
    flyout.style.maxWidth = `${Math.max(100, Math.min(280, innerWidth - rail.right - 24))}px`;
    const bounds = flyout.getBoundingClientRect();
    flyout.style.left = `${Math.min(rail.right + 12, innerWidth - bounds.width - 12)}px`;
    flyout.style.top = `${Math.max(12, Math.min(rect.top + (rect.height - bounds.height) / 2, innerHeight - bounds.height - 12))}px`;
  }
  function show(source) {
    if (!source || source === dismissed) return; clearTimeout(timer); timer = 0;
    if (current === source && !flyout.hidden) return;
    animation?.cancel(); current = source; flyout.replaceChildren();
    const item = document.createElement(source.matches('a') ? 'a' : source.matches('button') ? 'button' : 'span');
    item.textContent = label(source); item.tabIndex = -1; item.setAttribute('aria-hidden', 'true');
    if (source.matches('a')) { item.href = source.href; if (source.target) item.target = source.target; if (source.rel) item.rel = source.rel; }
    else if (source.matches('button')) { item.type = 'button'; item.addEventListener('click', () => { const original = source; hide(); original.click(); }); }
    if (source === account) { const role = document.createElement('small'); role.textContent = sidebar.querySelector('[data-bind=perfil]')?.textContent || ''; item.appendChild(role); }
    flyout.appendChild(item); flyout.hidden = false; position();
    if (!reduced.matches && flyout.animate) animation = flyout.animate([{ opacity: 0, transform: 'translateX(-6px)' }, { opacity: 1, transform: 'translateX(0)' }], { duration: 140, easing: 'ease-out' });
  }
  function scheduleHide() { clearTimeout(timer); timer = setTimeout(() => { if (document.activeElement !== current) hide(); }, 240); }
  toggle.addEventListener('click', () => { if (!desktop.matches) return; dismissed = null; apply(document.documentElement.dataset.sidebarCollapsed !== 'true', true); });
  sidebar.querySelectorAll('.desktop-nav a').forEach(link => link.setAttribute('aria-label', label(link)));
  document.addEventListener('pointerover', event => {
    const source = sourceFor(event.target);
    if (source) { if (source !== current) dismissed = null; show(source); }
    else if (flyout.contains(event.target)) { clearTimeout(timer); timer = 0; }
  });
  document.addEventListener('pointerout', event => {
    if (!current) return;
    const fromCurrent = current.contains(event.target), fromFlyout = flyout.contains(event.target), next = event.relatedTarget;
    if (!fromCurrent && !fromFlyout) return;
    if (next instanceof Node && (current.contains(next) || flyout.contains(next))) return;
    if (dismissed === current) dismissed = null; scheduleHide();
  });
  document.addEventListener('focusin', event => { const source = sourceFor(event.target); if (source) { if (source !== current) dismissed = null; show(source); } else if (!flyout.contains(event.target)) hide(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !flyout.hidden) { dismissed = current; hide(); } });
  document.addEventListener('pointerdown', event => { if (current && !current.contains(event.target) && !flyout.contains(event.target)) hide(); });
  document.addEventListener('scroll', hide, true); window.addEventListener('blur', hide); window.addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  window.addEventListener('resize', () => { hide(); syncControls(); }); window.visualViewport?.addEventListener('resize', hide); window.visualViewport?.addEventListener('scroll', hide);
  window.addEventListener('storage', event => { if (event.key === KEY || event.key === null) apply(event.key === null ? false : event.newValue === 'true'); });
  desktop.addEventListener('change', () => { hide(); syncControls(); }); reduced.addEventListener('change', hide);
  if (window.ResizeObserver) new ResizeObserver(hide).observe(sidebar);
  const copy = sidebar.querySelector('.account-copy'); if (copy) new MutationObserver(() => { accountLabel(); if (current === account) { const original = current; hide(); show(original); } }).observe(copy, { childList: true, subtree: true, characterData: true });
  accountLabel(); syncControls();
}
