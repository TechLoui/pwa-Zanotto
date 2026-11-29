// Header enhancement only. Property permissions and the full reload stay in app.js.
const nameOf = property => String(property?.nome || 'Propriedade');
const normalized = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');
function logoOf(property) {
  const logo = property?.branding?.logoDataUrl;
  if (typeof logo === 'string' && logo.length <= 260000 && /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(logo)) return logo;
  return /^casa\s+zanotto$/i.test(nameOf(property).trim()) ? '/assets/img/logo-horizontal.png' : null;
}
function thumbnail(property) {
  const frame = document.createElement('span'); frame.className = 'property-switcher-thumb'; frame.setAttribute('aria-hidden', 'true');
  const initials = document.createElement('span'); initials.className = 'property-switcher-initials';
  const words = nameOf(property).trim().split(/\s+/); initials.textContent = ((words[0]?.[0] || 'P') + (words.length > 1 ? words.at(-1)[0] : '')).toLocaleUpperCase('pt-BR');
  frame.appendChild(initials);
  const logo = logoOf(property);
  if (logo) {
    const image = document.createElement('img'); image.alt = ''; image.decoding = 'async';
    image.addEventListener('error', () => { image.remove(); initials.hidden = false; }, { once: true });
    initials.hidden = true; image.src = logo; frame.appendChild(image);
  }
  return frame;
}
export function renderPropertyIdentity(root, property) {
  const identity = document.createElement('span'); identity.className = 'property-header-identity'; identity.title = nameOf(property);
  const name = document.createElement('span'); name.className = 'property-header-name'; name.textContent = nameOf(property);
  identity.append(thumbnail(property), name); root.replaceChildren(identity);
}
export function mountPropertySwitcher(root, { properties = [], activeId = null, onSelect } = {}) {
  const seen = new Set();
  const available = properties.filter(property => property?.ativo === true && typeof property.id === 'string' && property.id && !seen.has(property.id) && seen.add(property.id));
  const active = available.find(property => property.id === activeId) || null;
  const trigger = document.createElement('button'); trigger.type = 'button'; trigger.id = 'property-switcher-trigger'; trigger.className = 'property-switcher-trigger';
  trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-controls', 'property-switcher-panel'); trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-label', active ? `Trocar propriedade. Atual: ${nameOf(active)}` : 'Escolher uma propriedade'); trigger.title = active ? nameOf(active) : 'Suas propriedades';
  const name = document.createElement('span'); name.className = 'property-header-name'; name.textContent = active ? nameOf(active) : 'Escolher propriedade';
  const caret = document.createElement('span'); caret.className = 'property-switcher-caret'; caret.setAttribute('aria-hidden', 'true');
  trigger.append(thumbnail(active || { nome: 'Propriedades' }), name, caret); root.replaceChildren(trigger);

  const panel = document.createElement('section'); panel.id = 'property-switcher-panel'; panel.className = 'property-switcher-panel'; panel.hidden = true; panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false'); panel.setAttribute('aria-labelledby', 'property-switcher-title');
  const heading = document.createElement('div'); heading.className = 'property-switcher-heading';
  const copy = document.createElement('div'), title = document.createElement('h2'), summary = document.createElement('p');
  title.id = 'property-switcher-title'; title.textContent = 'Suas propriedades'; summary.id = 'property-switcher-count'; summary.setAttribute('aria-live', 'polite'); copy.append(title, summary);
  const closeButton = document.createElement('button'); closeButton.type = 'button'; closeButton.className = 'property-switcher-close'; closeButton.textContent = 'Fechar'; heading.append(copy, closeButton); panel.appendChild(heading);
  let search = null;
  if (available.length > 5) {
    const label = document.createElement('label'); label.className = 'property-switcher-search-label'; label.textContent = 'Buscar propriedade';
    search = document.createElement('input'); search.id = 'property-switcher-search'; search.type = 'search'; search.placeholder = 'Nome da propriedade'; search.autocomplete = 'off';
    search.setAttribute('aria-controls', 'property-switcher-list'); label.appendChild(search); panel.appendChild(label);
  }
  const list = document.createElement('ul'); list.id = 'property-switcher-list'; list.className = 'property-switcher-list'; panel.appendChild(list);
  const empty = document.createElement('p'); empty.className = 'property-switcher-empty'; empty.id = 'property-switcher-empty'; empty.hidden = true; panel.appendChild(empty);
  const footer = document.createElement('div'); footer.className = 'property-switcher-footer';
  const manage = document.createElement('a'); manage.id = 'property-switcher-manage'; manage.href = '/empresas'; manage.textContent = 'Gerenciar propriedades'; footer.appendChild(manage); panel.appendChild(footer); document.body.appendChild(panel);
  let animation = null, frame = 0;
  const options = () => [...list.querySelectorAll('[data-property-option]')];
  function renderList() {
    const query = normalized(search?.value || '').trim(), filtered = available.filter(property => normalized(nameOf(property)).includes(query)); list.replaceChildren();
    summary.textContent = query ? `${filtered.length} de ${available.length} propriedades` : `${available.length} propriedade${available.length === 1 ? '' : 's'} disponível${available.length === 1 ? '' : 'is'}`;
    for (const property of filtered) {
      const row = document.createElement('li'), button = document.createElement('button'); button.type = 'button'; button.className = 'property-switcher-option'; button.dataset.propertyOption = property.id; button.id = `property-switcher-option-${available.indexOf(property)}`;
      const text = document.createElement('span'); text.className = 'property-switcher-option-name'; text.textContent = nameOf(property); button.title = nameOf(property); button.append(thumbnail(property), text);
      if (property.id === activeId) { button.classList.add('is-active'); button.setAttribute('aria-current', 'true'); const current = document.createElement('span'); current.className = 'property-switcher-active'; current.textContent = 'Ativa'; button.appendChild(current); }
      button.addEventListener('click', () => { if (property.id === activeId) close(true); else onSelect?.(property.id); }); row.appendChild(button); list.appendChild(row);
    }
    empty.hidden = filtered.length > 0; empty.textContent = available.length ? 'Nenhuma propriedade encontrada com esse nome.' : 'Nenhuma propriedade ativa disponível.';
    if (!panel.hidden) position();
  }
  function position() {
    if (panel.hidden) return;
    const rect = trigger.getBoundingClientRect(), viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft || 0, topEdge = viewport?.offsetTop || 0, width = viewport?.width || innerWidth, height = viewport?.height || innerHeight, gap = 12;
    const below = topEdge + height - rect.bottom - 10 - gap, above = rect.top - topEdge - 10 - gap, useBelow = below >= 220 || below >= above;
    panel.style.width = `${Math.max(0, Math.min(380, width - gap * 2))}px`; panel.style.maxHeight = `${Math.max(0, Math.min(520, useBelow ? below : above))}px`;
    const bounds = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(leftEdge + gap, Math.min(rect.right - bounds.width, leftEdge + width - bounds.width - gap))}px`;
    panel.style.top = `${Math.max(topEdge + gap, Math.min(useBelow ? rect.bottom + 10 : rect.top - 10 - bounds.height, topEdge + height - bounds.height - gap))}px`;
  }
  function open(direction = null) {
    if (!panel.hidden) return; panel.hidden = false; trigger.setAttribute('aria-expanded', 'true'); position();
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches && panel.animate) animation = panel.animate([{ opacity: 0, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 150, easing: 'ease-out' });
    const buttons = options(), selected = buttons.find(button => button.dataset.propertyOption === activeId);
    const focus = direction === 'first' ? buttons[0] : direction === 'last' ? buttons.at(-1) : search || selected || buttons[0];
    (focus || manage).focus(); if (focus?.hasAttribute('data-property-option')) focus.scrollIntoView({ block: 'nearest' });
  }
  function close(restoreFocus = false) { if (panel.hidden) return; animation?.cancel(); panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); if (restoreFocus) trigger.focus(); }
  trigger.addEventListener('click', () => panel.hidden ? open() : close());
  trigger.addEventListener('keydown', event => { if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); open(event.key === 'ArrowDown' ? 'first' : 'last'); } else if (event.key === 'Tab') close(); });
  closeButton.addEventListener('click', () => close(true)); search?.addEventListener('input', renderList);
  panel.addEventListener('keydown', event => {
    const buttons = options(), index = buttons.indexOf(document.activeElement), fromSearch = document.activeElement === search;
    if ((fromSearch && !['ArrowDown', 'ArrowUp'].includes(event.key)) || (!fromSearch && index < 0)) return;
    let target; if (event.key === 'ArrowDown') target = buttons[(index + 1) % buttons.length]; else if (event.key === 'ArrowUp') target = buttons[index < 0 ? buttons.length - 1 : (index - 1 + buttons.length) % buttons.length]; else if (event.key === 'Home') target = buttons[0]; else if (event.key === 'End') target = buttons.at(-1); else return;
    event.preventDefault(); target?.focus(); target?.scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(true); } });
  document.addEventListener('pointerdown', event => { if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close(); });
  document.addEventListener('focusin', event => { if (!panel.hidden && !panel.contains(event.target) && !trigger.contains(event.target)) close(); });
  function queuePosition(event) { if (panel.hidden || (event?.target instanceof Node && panel.contains(event.target))) return; cancelAnimationFrame(frame); frame = requestAnimationFrame(position); }
  window.addEventListener('resize', queuePosition); window.addEventListener('scroll', queuePosition, true); window.visualViewport?.addEventListener('resize', queuePosition); window.visualViewport?.addEventListener('scroll', queuePosition);
  window.addEventListener('pagehide', () => close()); renderList(); return { close };
}
