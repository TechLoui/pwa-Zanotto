// Navegação móvel independente dos dados da operação.
// Keep native navigation, downloads, history and modified clicks intact.
document.addEventListener('click', event => {
  const link = event.target.closest?.('.desktop-nav a,.bottom-nav a,.more-links a');
  if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
  const target = new URL(link.href, location.href);
  if (target.origin !== location.origin) return;
  if (target.pathname === location.pathname && target.search === location.search) {
    if (!target.hash || target.hash === location.hash) event.preventDefault();
    return;
  }
  queueMicrotask(() => { if (!event.defaultPrevented) document.body.classList.add('is-navigating'); });
});
window.addEventListener('pageshow', () => document.body.classList.remove('is-navigating'));

const panel = document.getElementById('more-panel');
const trigger = document.querySelector('[data-toggle-more]');
const backdrop = document.querySelector('.more-backdrop');
const mobile = window.matchMedia('(max-width: 960px)');

if (panel && trigger && backdrop) {
  const updateCurrentAccess = () => {
    const primaryCurrent = document.querySelector('.bottom-nav a[aria-current="page"]:not([hidden])');
    const secondaryCurrent = panel.querySelector('a[aria-current="page"]:not([hidden])');
    trigger.classList.toggle('is-current', !primaryCurrent && Boolean(secondaryCurrent));
  };
  window.addEventListener('zanotto:resume', updateCurrentAccess);
  updateCurrentAccess();
  const close = (restoreFocus = false) => {
    panel.hidden = true;
    backdrop.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('more-is-open');
    if (restoreFocus) trigger.focus();
  };
  trigger.addEventListener('click', () => {
    if (!panel.hidden) return close(true);
    panel.hidden = false;
    backdrop.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    document.body.classList.add('more-is-open');
    panel.focus({ preventScroll: true });
  });
  document.querySelectorAll('[data-close-more]').forEach(button => button.addEventListener('click', () => close(true)));
  panel.querySelectorAll('a').forEach(link => link.addEventListener('click', () => close()));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) {
      event.preventDefault();
      close(true);
    }
  });
  document.addEventListener('focusin', event => {
    if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close();
  });
  mobile.addEventListener('change', () => close());
}
