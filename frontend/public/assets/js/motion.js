// Progressive enhancement: motion never requests data or retains discarded pages.
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const counters = new Map();
const entrances = new Set();
let counterBatchAt = 0, counterBatchIndex = 0;

/** Clear a value during a fresh query without leaving an old animation alive. */
export function resetAnimatedNumber(elementOrId, placeholder = '—') {
  const element = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (!element) return;
  counters.get(element)?.finish(false);
  counters.delete(element);
  delete element.dataset.motionNumber;
  element.textContent = placeholder;
}

/** First render counts from zero; subsequent changes start at the current value. */
export function animateNumber(elementOrId, value, options = {}) {
  const element = typeof elementOrId === 'string' ? document.getElementById(elementOrId) : elementOrId;
  if (!element) return;
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const previous = counters.get(element);
  const decimals = Math.max(0, Math.min(4, options.decimals ?? (options.format === 'currency' ? 2 : 0)));
  const numberFormat = new Intl.NumberFormat('pt-BR', {
    ...(options.format === 'currency' ? { style: 'currency', currency: 'BRL' } : {}),
    minimumFractionDigits: decimals, maximumFractionDigits: decimals,
  });
  const format = n => numberFormat.format(n) + (options.suffix ?? (options.format === 'percent' ? '%' : ''));
  const finalText = format(target);
  if (previous?.target === target && previous.finalText === finalText) return;
  const from = previous?.current ?? 0;
  previous?.finish(false);
  element.dataset.motionNumber = String(target);
  const record = { target, current: from, finalText, frame: 0, finish: null };
  record.finish = (complete = true) => {
    cancelAnimationFrame(record.frame);
    if (complete) record.current = target;
    element.textContent = complete ? finalText : format(record.current);
  };
  counters.set(element, record);
  if (reducedMotion.matches || document.hidden || from === target || !window.requestAnimationFrame) {
    record.finish(); return;
  }
  // Assistive technology reads the final value, without announcing each frame.
  const digits = document.createElement('span');
  digits.setAttribute('aria-hidden', 'true'); digits.textContent = format(from);
  const accessible = document.createElement('span');
  accessible.className = 'sr-only'; accessible.textContent = finalText;
  element.replaceChildren(digits, accessible);
  const now = performance.now();
  if (now - counterBatchAt > 40) counterBatchIndex = 0;
  counterBatchAt = now;
  const start = now + Math.min(counterBatchIndex++, 3) * 24;
  const duration = previous ? 260 : 420;
  const tick = time => {
    if (!element.isConnected || reducedMotion.matches || document.hidden) { record.finish(); return; }
    const progress = Math.max(0, Math.min(1, (time - start) / duration));
    record.current = from + (target - from) * (1 - Math.pow(1 - progress, 3));
    digits.textContent = format(record.current);
    if (progress < 1) record.frame = requestAnimationFrame(tick);
    else record.finish();
  };
  record.frame = requestAnimationFrame(tick);
}

const blocks = [
  '.casa-page > .page-heading', '.casa-page > .page-actions', '.casa-page > .section-heading',
  '.casa-page > .settings-disclosure', '.casa-page > .section-links',
  '.casa-page > .filter-form', '.casa-page > .barra-acoes',
  '.casa-page > .financial-overview', '.casa-page > .duty-strip',
  '.casa-page > .table', '.casa-page > .table-scroll', '.casa-page > .cleaning-table-wrap',
  '.casa-page > .card', '.casa-summary > .kpi', '.cards-resumo > .resumo',
  '.dashboard-panel', '.finance-page > #pagamentos',
  '.room-status-cards > .room-status-card', '.settings-layout > .conference-settings', '.settings-links > .settings-link',
  '.report-status-cards > .report-status-card', '.service-report-charts > .report-chart',
  '.finance-total-cards > .finance-total-card', '.finance-team-section',
  '.whatsapp-grid > .card', '.whatsapp-side > .card',
  '.maid-shortcuts > a', '.maid-finance-heading', '.maid-money-cards > button',
  '.maid-finance-detail', '.maid-history-filters', '.staff-queue-filters > button',
  '.login-box', '.login-story-logo', '.login-message', '.hospede > h1', '.hospede > .card',
].join(',');
const items = '#grade-quartos > .quarto, .service-catalog > .service-card, .lista-tarefas > .tarefa, .active-cleanings-list > .active-cleaning, .table tbody > tr, .maid-history-list > .maid-history-record, .maid-room-grid > .maid-room-card, .staff-room-service-list > .room-service-request-card, .maid-money-day > div > .maid-payment-record';
const selector = `${blocks}, ${items}`;
const played = new WeakSet();
const watched = new WeakSet(), watchedElements = new Set(), enteredLists = new WeakSet();
let main, intersection, mutationFrame = 0;
const pendingRoots = new Set();

function reveal(elements) {
  elements.filter(el => el.isConnected && !played.has(el)).forEach((element, index) => {
    played.add(element);
    if (reducedMotion.matches || document.hidden || !element.animate || element.parentElement?.closest('[data-motion-entering]')) return;
    const row = element.matches(items);
    element.setAttribute('data-motion-entering', '');
    const animation = element.animate([
      { opacity: .94, transform: 'translateY(3px)' },
      { opacity: 1, transform: 'translateY(0)' },
    ], { duration: row ? 150 : 180, delay: Math.min(index * 12, 48), easing: 'cubic-bezier(.2,.75,.25,1)', fill: 'backwards' });
    entrances.add(animation);
    animation.finished.catch(() => {}).finally(() => { entrances.delete(animation); element.removeAttribute('data-motion-entering'); });
  });
}

function scan(root) {
  if (document.hidden || document.body.classList.contains('is-loading') || document.body.classList.contains('has-active-work')) return;
  const candidates = [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
  const newLists = new Set();
  const visible = [];
  for (const element of candidates) {
    if (played.has(element) || watched.has(element) || !element.getClientRects().length || element.closest('[hidden], dialog:not([open])')) continue;
    if (element.matches(items)) {
      if (element.tagName === 'TR' && !element.querySelector('td[data-label]')) continue;
      // Polling replaces entire lists. Only the first data batch enters per page.
      if (enteredLists.has(element.parentElement)) { played.add(element); continue; }
      newLists.add(element.parentElement);
    }
    if (reducedMotion.matches) { played.add(element); continue; }
    const rect = element.getBoundingClientRect();
    if (rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth) visible.push(element);
    else if (intersection) { watched.add(element); watchedElements.add(element); intersection.observe(element); }
  }
  newLists.forEach(list => enteredLists.add(list));
  reveal(visible);
}

function schedule(root) {
  if (document.hidden || !root || root.nodeType !== 1 || root.closest('[data-motion-number]')) return;
  pendingRoots.add(root);
  if (mutationFrame) return;
  mutationFrame = requestAnimationFrame(() => {
    mutationFrame = 0;
    // One scan keeps a data batch in document order, with a bounded stagger.
    pendingRoots.clear(); releaseView(); scan(main);
  });
}

function settle() {
  entrances.forEach(animation => animation.cancel()); entrances.clear();
  counters.forEach(record => record.finish());
}

function releaseView(root = null) {
  const released = element => element && (!element.isConnected || root && (element === root || root.contains(element)));
  for (const [element, record] of counters) if (released(element)) { record.finish(); counters.delete(element); }
  for (const animation of entrances) if (released(animation.effect?.target)) { animation.cancel(); entrances.delete(animation); }
  for (const element of watchedElements) if (released(element)) { intersection?.unobserve(element); watchedElements.delete(element); watched.delete(element); }
  for (const element of pendingRoots) if (released(element)) pendingRoots.delete(element);
}

function startMotion() {
  main = document.getElementById('conteudo');
  if (!main) return;
  if ('IntersectionObserver' in window) intersection = new IntersectionObserver(entries => {
    const visible = entries.filter(entry => entry.isIntersecting).map(entry => entry.target);
    visible.forEach(element => { intersection.unobserve(element); watchedElements.delete(element); watched.delete(element); }); reveal(visible);
  }, { threshold: .08 });
  new MutationObserver(records => {
    for (const record of records) {
      if (record.type === 'attributes') schedule(record.target);
      else {
        if (record.removedNodes.length && watchedElements.size) schedule(record.target);
        record.addedNodes.forEach(node => schedule(node));
      }
    }
  }).observe(main, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'open'] });
  new MutationObserver(() => {
    if (!document.body.classList.contains('is-loading')) schedule(main);
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  scan(main);
  // Return from history with native scroll/focus and no extra bootstrap/API calls.
  window.addEventListener('pageshow', event => { if (event.persisted) { settle(); scan(main); } });
}

reducedMotion.addEventListener('change', () => { if (reducedMotion.matches) settle(); });
window.addEventListener('pagehide', settle);
window.addEventListener('beforeprint', settle);
window.addEventListener('zanotto:view-disposed', event => releaseView(event.detail?.root));
window.addEventListener('zanotto:navigated', () => { releaseView(); schedule(main); });
window.addEventListener('zanotto:suspend', () => {
  settle(); counters.clear(); pendingRoots.clear();
  if (mutationFrame) cancelAnimationFrame(mutationFrame); mutationFrame = 0;
  intersection?.disconnect(); for (const element of watchedElements) watched.delete(element); watchedElements.clear();
});
document.addEventListener('visibilitychange', () => { if (document.hidden) settle(); });
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startMotion, { once: true });
else startMotion();
