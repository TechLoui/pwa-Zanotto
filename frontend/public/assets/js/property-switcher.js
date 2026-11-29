// Logo enhancement only. Property permissions and the full reload stay in app.js.
const nameOf = property => String(property?.nome || '').trim() || 'Propriedade';
const normalized = value => String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR');

function logoOf(property) {
  if (/^(?:pousada\s+)?casa\s+zanotto$/i.test(nameOf(property))) return '/assets/img/logo-horizontal.webp';
  const logo = property?.branding?.logoDataUrl;
  if (typeof logo === 'string' && logo.length <= 260000 && /^data:image\/(?:png|jpeg|webp);base64,[a-z\d+/]+={0,2}$/i.test(logo)) return logo;
  return null;
}

export function mountPropertySwitcher(triggers, { properties = [], activeId = null, onSelect, onCreate } = {}) {
  const brandTriggers = [...new Set(Array.from(triggers || []))].filter(trigger => trigger?.matches?.('button[data-property-trigger]'));
  if (!brandTriggers.length) return { close() {} };

  const seen = new Set();
  const available = (Array.isArray(properties) ? properties : []).filter(property => property?.ativo === true && typeof property.id === 'string' && property.id && !seen.has(property.id) && seen.add(property.id));
  const active = available.find(property => property.id === activeId);
  for (const trigger of brandTriggers) {
    trigger.classList.add('property-switcher-trigger');
    trigger.setAttribute('aria-haspopup', 'dialog'); trigger.setAttribute('aria-controls', 'property-switcher-panel'); trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-label', active ? `Trocar propriedade. Atual: ${nameOf(active)}` : 'Escolher uma propriedade');
    trigger.title = active ? `Trocar propriedade: ${nameOf(active)}` : 'Suas propriedades';
  }

  const panel = document.createElement('section');
  panel.id = 'property-switcher-panel'; panel.className = 'property-switcher-panel'; panel.hidden = true; panel.tabIndex = -1;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'false'); panel.setAttribute('aria-labelledby', 'property-switcher-title');
  const heading = document.createElement('div'); heading.className = 'property-switcher-heading';
  const copy = document.createElement('div'), title = document.createElement('h2'), summary = document.createElement('p');
  title.id = 'property-switcher-title'; title.textContent = 'Suas propriedades';
  summary.id = 'property-switcher-count'; summary.setAttribute('aria-live', 'polite'); copy.append(title, summary);
  const closeButton = document.createElement('button');
  closeButton.type = 'button'; closeButton.className = 'property-switcher-close'; closeButton.textContent = 'Fechar';
  heading.append(copy, closeButton); panel.appendChild(heading);
  let search = null;
  if (available.length > 5) {
    const label = document.createElement('label'); label.className = 'property-switcher-search-label'; label.textContent = 'Buscar propriedade';
    search = document.createElement('input'); search.id = 'property-switcher-search'; search.type = 'search'; search.placeholder = 'Nome da propriedade'; search.autocomplete = 'off';
    search.setAttribute('aria-controls', 'property-switcher-list'); label.appendChild(search); panel.appendChild(label);
  }
  const list = document.createElement('ul'); list.id = 'property-switcher-list'; list.className = 'property-switcher-list'; panel.appendChild(list);
  const empty = document.createElement('p'); empty.className = 'property-switcher-empty'; empty.id = 'property-switcher-empty'; empty.hidden = true; panel.appendChild(empty);
  const footer = document.createElement('div'); footer.className = 'property-switcher-footer';
  const create = document.createElement('button');
  create.type = 'button'; create.id = 'property-switcher-create'; create.className = 'property-switcher-create'; create.textContent = 'Cadastrar propriedade';
  footer.appendChild(create); panel.appendChild(footer); document.body.appendChild(panel);

  let animation = null, frame = 0, anchorTrigger = brandTriggers[0], returnFocus = anchorTrigger;
  const options = () => [...list.querySelectorAll('[data-property-option]')];
  const isTrigger = target => brandTriggers.some(trigger => target instanceof Node && trigger.contains(target));
  const visibleTrigger = preferred => [preferred, ...brandTriggers].find(trigger => trigger?.isConnected && !trigger.disabled && trigger.getClientRects().length);

  function renderList() {
    const query = normalized(search?.value || '').trim(), filtered = available.filter(property => normalized(nameOf(property)).includes(query));
    list.replaceChildren();
    summary.textContent = query ? `${filtered.length} de ${available.length} propriedades` : `${available.length} propriedade${available.length === 1 ? '' : 's'} disponíve${available.length === 1 ? 'l' : 'is'}`;
    for (const property of filtered) {
      const row = document.createElement('li'), button = document.createElement('button');
      button.type = 'button'; button.className = 'property-switcher-option'; button.dataset.propertyOption = property.id; button.id = `property-switcher-option-${available.indexOf(property)}`;
      const text = document.createElement('span'); text.className = 'property-switcher-option-name'; text.textContent = nameOf(property); button.title = nameOf(property);
      const logo = logoOf(property);
      if (logo) {
        const frame = document.createElement('span'); frame.className = 'property-switcher-option-logo'; frame.setAttribute('aria-hidden', 'true');
        const image = document.createElement('img'); image.alt = ''; image.decoding = 'async'; image.draggable = false;
        image.addEventListener('error', () => { frame.remove(); text.classList.remove('property-switcher-sr-only'); if (!panel.hidden) queuePosition(); }, { once: true });
        text.classList.add('property-switcher-sr-only'); image.src = logo; frame.appendChild(image); button.appendChild(frame);
      }
      button.appendChild(text);
      if (property.id === activeId) {
        button.classList.add('is-active'); button.setAttribute('aria-current', 'true');
        const current = document.createElement('span'); current.className = 'property-switcher-active'; current.textContent = 'Ativa'; button.appendChild(current);
      }
      button.addEventListener('click', () => { close(true); if (property.id !== activeId) onSelect?.(property.id); });
      row.appendChild(button); list.appendChild(row);
    }
    empty.hidden = filtered.length > 0;
    empty.textContent = available.length ? 'Nenhuma propriedade encontrada com esse nome.' : 'Nenhuma propriedade ativa disponível.';
    if (!panel.hidden) position();
  }

  function position() {
    if (panel.hidden) return;
    anchorTrigger = visibleTrigger(anchorTrigger);
    if (!anchorTrigger) { close(); return; }
    const rect = anchorTrigger.getBoundingClientRect(), viewport = window.visualViewport;
    const leftEdge = viewport?.offsetLeft || 0, topEdge = viewport?.offsetTop || 0;
    const width = viewport?.width || innerWidth, height = viewport?.height || innerHeight, gap = 12;
    const below = topEdge + height - rect.bottom - 10 - gap, above = rect.top - topEdge - 10 - gap, useBelow = below >= 220 || below >= above;
    panel.style.width = `${Math.max(0, Math.min(380, width - gap * 2))}px`;
    panel.style.maxHeight = `${Math.max(0, Math.min(520, useBelow ? below : above))}px`;
    const bounds = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(leftEdge + gap, Math.min(rect.left, leftEdge + width - bounds.width - gap))}px`;
    panel.style.top = `${Math.max(topEdge + gap, Math.min(useBelow ? rect.bottom + 10 : rect.top - 10 - bounds.height, topEdge + height - bounds.height - gap))}px`;
  }

  function open(trigger, direction = null) {
    const wasHidden = panel.hidden;
    anchorTrigger = trigger; returnFocus = trigger; panel.hidden = false;
    for (const brandTrigger of brandTriggers) brandTrigger.setAttribute('aria-expanded', 'true');
    position(); if (panel.hidden) return;
    if (wasHidden && !matchMedia('(prefers-reduced-motion: reduce)').matches && panel.animate) {
      animation = panel.animate([{ opacity: 0, transform: 'translateY(-5px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: 150, easing: 'ease-out' });
    }
    const buttons = options(), selected = buttons.find(button => button.dataset.propertyOption === activeId);
    const focus = direction === 'first' ? buttons[0] : direction === 'last' ? buttons.at(-1) : search || selected || buttons[0];
    (focus || create).focus(); if (focus?.hasAttribute('data-property-option')) focus.scrollIntoView({ block: 'nearest' });
  }

  function close(restoreFocus = false) {
    cancelAnimationFrame(frame); animation?.cancel(); animation = null;
    const wasOpen = !panel.hidden; panel.hidden = true;
    for (const trigger of brandTriggers) trigger.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus) visibleTrigger(returnFocus)?.focus({ preventScroll: true });
  }

  for (const trigger of brandTriggers) {
    trigger.addEventListener('click', () => panel.hidden || anchorTrigger !== trigger ? open(trigger) : close());
    trigger.addEventListener('keydown', event => {
      if (['ArrowDown', 'ArrowUp'].includes(event.key)) { event.preventDefault(); open(trigger, event.key === 'ArrowDown' ? 'first' : 'last'); }
      else if (event.key === 'Tab') close();
    });
  }
  closeButton.addEventListener('click', () => close(true));
  create.addEventListener('click', () => { close(true); onCreate?.(); });
  search?.addEventListener('input', renderList);
  panel.addEventListener('keydown', event => {
    const buttons = options(), index = buttons.indexOf(document.activeElement), fromSearch = document.activeElement === search;
    if ((fromSearch && !['ArrowDown', 'ArrowUp'].includes(event.key)) || (!fromSearch && index < 0)) return;
    let target;
    if (event.key === 'ArrowDown') target = buttons[(index + 1) % buttons.length];
    else if (event.key === 'ArrowUp') target = buttons[index < 0 ? buttons.length - 1 : (index - 1 + buttons.length) % buttons.length];
    else if (event.key === 'Home') target = buttons[0];
    else if (event.key === 'End') target = buttons.at(-1);
    else return;
    event.preventDefault(); target?.focus(); target?.scrollIntoView({ block: 'nearest' });
  });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); close(true); } });
  document.addEventListener('pointerdown', event => { if (!panel.hidden && !panel.contains(event.target) && !isTrigger(event.target)) close(); });
  document.addEventListener('focusin', event => { if (!panel.hidden && !panel.contains(event.target) && !isTrigger(event.target)) close(); });
  function queuePosition(event) {
    if (panel.hidden || (event?.target instanceof Node && panel.contains(event.target))) return;
    cancelAnimationFrame(frame); frame = requestAnimationFrame(position);
  }
  window.addEventListener('resize', queuePosition); window.addEventListener('scroll', queuePosition, true);
  window.visualViewport?.addEventListener('resize', queuePosition); window.visualViewport?.addEventListener('scroll', queuePosition);
  window.addEventListener('zanotto:suspend', () => close()); window.addEventListener('pagehide', () => close());
  document.addEventListener('visibilitychange', () => { if (document.hidden) close(); });
  renderList(); return { close };
}
