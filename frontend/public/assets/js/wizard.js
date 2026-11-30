// The visual viewport shrinks when a mobile keyboard opens; keep the actions in view.
let viewportBound = false;
function bindFlowViewport() {
  const sync = () => {
    const viewport = window.visualViewport, height = viewport?.height || window.innerHeight, top = viewport?.offsetTop || 0;
    const style = document.documentElement.style;
    style.setProperty('--flow-viewport', `${Math.floor(height)}px`);
    style.setProperty('--flow-top', `${Math.floor(top)}px`);
    style.setProperty('--flow-bottom', `${Math.max(0, Math.floor(window.innerHeight - height - top))}px`);
  };
  sync();
  if (viewportBound) return;
  viewportBound = true;
  const bind = () => {
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
  };
  // The viewport belongs to the persistent shell, rather than one cached form.
  if (window.__zanottoRunGlobal) window.__zanottoRunGlobal(bind); else bind();
}

// Guided forms validate one visible step at a time; only the review can submit.
export function createWizard(form, options = {}) {
  bindFlowViewport();
  const dialog = options.dialog || form.closest('dialog');
  const steps = [...form.querySelectorAll('[data-wizard-step]')];
  const labels = [...form.querySelectorAll('[data-wizard-label]')];
  const back = form.querySelector('[data-wizard-back]');
  const next = form.querySelector('[data-wizard-next]');
  const submit = form.querySelector('[data-wizard-submit]');
  const progress = form.querySelector('[data-wizard-progress]');
  const error = options.errorElement;
  let current = 0, busy = false, animation = null;
  if (!steps.length || !back || !next || !submit) throw new Error('Etapas do formulário não configuradas.');
  form.style.setProperty('--wizard-count', String(steps.length));
  form.classList.add('guided-form');
  form.noValidate = true;
  labels.forEach((label, index) => {
    const title = document.createElement('span'); title.className = 'wizard-step-title';
    while (label.firstChild) title.appendChild(label.firstChild);
    label.appendChild(title);
    const number = document.createElement('span'); number.className = 'wizard-step-number'; number.textContent = String(index + 1); number.setAttribute('aria-hidden', 'true');
    label.prepend(number);
  });
  function clearError() { if (error) error.textContent = ''; }
  function showError(message) { if (error) { error.textContent = message; error.hidden = false; } }
  function controls() {
    back.hidden = current === 0; back.disabled = busy;
    next.hidden = current === steps.length - 1; next.disabled = busy;
    submit.hidden = current !== steps.length - 1; submit.disabled = busy;
    if (progress) progress.textContent = `Etapa ${current + 1} de ${steps.length}`;
    labels.forEach((label, index) => {
      label.classList.toggle('is-complete', index < current);
      if (index === current) label.setAttribute('aria-current', 'step'); else label.removeAttribute('aria-current');
    });
  }
  function show(index, focus = true) {
    current = index; animation?.cancel();
    steps.forEach((step, position) => step.hidden = position !== current); controls();
    const visible = dialog ? dialog.open : !form.hidden && form.checkVisibility();
    steps[current].scrollTop = 0;
    if (dialog) dialog.scrollTop = 0;
    if (visible && !window.matchMedia('(prefers-reduced-motion: reduce)').matches && steps[current].animate) {
      animation = steps[current].animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 180, easing: 'ease-out' });
    }
    if (visible && focus) {
      if (!dialog) form.scrollIntoView({ block: 'start', behavior: 'auto' });
      const target = steps[current].querySelector('input:not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),[data-wizard-focus],h3');
      if (target) { if (target.matches('h3')) target.tabIndex = -1; target.focus({ preventScroll: true }); }
    }
    options.onStepChange?.(current);
  }
  function revealField(field, index) {
    show(index, false);
    let parent = field.parentElement;
    while (parent && parent !== steps[index]) { if (parent.tagName === 'DETAILS') parent.open = true; parent = parent.parentElement; }
    field.focus();
  }
  function validate(index) {
    const fields = [...steps[index].querySelectorAll('input,select,textarea')].filter(field => !field.disabled && field.willValidate);
    for (const field of fields) {
      if (!field.checkValidity()) { revealField(field, index); field.reportValidity(); return false; }
      if (field.required && field.type !== 'password' && typeof field.value === 'string' && !field.value.trim()) {
        revealField(field, index); showError('Preencha os campos obrigatórios desta etapa.'); return false;
      }
    }
    const verdict = options.validateStep?.(index);
    if (verdict === false || typeof verdict === 'string') {
      show(index); showError(typeof verdict === 'string' ? verdict : 'Confira os dados desta etapa.'); return false;
    }
    return true;
  }
  function advance() {
    if (busy || current === steps.length - 1) return;
    clearError(); if (!validate(current)) return;
    const target = current + 1;
    if (target === steps.length - 1) {
      for (let index = 0; index < current; index++) if (!validate(index)) return;
      try { options.onReview?.(); } catch (failure) { showError(failure.message); return; }
    }
    show(target);
  }
  next.addEventListener('click', advance);
  back.addEventListener('click', () => { if (!busy && current > 0) { clearError(); show(current - 1); } });
  form.addEventListener('submit', event => {
    if (busy || dialog?.open === false) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (current < steps.length - 1) { event.preventDefault(); event.stopImmediatePropagation(); advance(); return; }
    clearError();
    for (let index = 0; index < steps.length; index++) {
      if (!validate(index)) { event.preventDefault(); event.stopImmediatePropagation(); return; }
    }
  }, true);
  show(0, false);
  return {
    reset({ focus = false } = {}) { busy = false; clearError(); show(0, focus); },
    setBusy(value) { busy = Boolean(value); controls(); },
    isLast() { return current === steps.length - 1; },
  };
}
