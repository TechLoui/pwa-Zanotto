// Navegação móvel independente dos dados da operação.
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
