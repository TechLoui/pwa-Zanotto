// Native radio cards: presentation only, with the browser's form and keyboard behavior.
export function createServicePicker(fieldset) {
  if (!(fieldset instanceof HTMLFieldSetElement)) throw new TypeError('O seletor de serviço precisa de um fieldset.');
  const options = fieldset.querySelector('[data-service-options]');
  if (!options) throw new TypeError('Área de serviços não encontrada.');
  const empty = fieldset.querySelector('[data-service-empty]');
  fieldset.classList.add('service-picker');
  options.classList.add('service-picker-options');
  const inputs = () => [...options.querySelectorAll('input[type=radio][name=servicoId]')];
  const picker = {
    get value() { return inputs().find(input => input.checked)?.value || ''; },
    set value(value) { const id = String(value ?? ''); inputs().forEach(input => { input.checked = input.value === id; }); },
    get disabled() { return fieldset.disabled; },
    set disabled(value) {
      fieldset.disabled = Boolean(value);
      inputs().forEach(input => { input.disabled = fieldset.disabled; });
    },
    setServices(services, settings = {}) {
      const selected = Object.hasOwn(settings, 'selectedId') ? String(settings.selectedId ?? '') : picker.value;
      const fragment = document.createDocumentFragment(), ids = new Set();
      for (const service of Array.isArray(services) ? services : []) {
        if (!service || service.id == null) continue;
        const id = String(service.id);
        if (!id || ids.has(id)) continue;
        ids.add(id);
        const label = document.createElement('label'); label.className = 'service-option';
        const input = document.createElement('input');
        input.type = 'radio'; input.name = 'servicoId'; input.value = id; input.required = true;
        input.className = 'service-option-input'; input.disabled = fieldset.disabled;
        input.checked = id === selected;
        const card = document.createElement('span'); card.className = 'service-option-card';
        const icon = document.createElement('img'); icon.className = 'service-option-icon';
        const semantic = `${id} ${service.nome || ''}`.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
        icon.src = `/assets/img/icons-modern/${/\blimpeza\b/.test(semantic) ? 'housekeeping' : /\barrumacao\b/.test(semantic) ? 'arrumacao' : 'services'}.webp`;
        icon.alt = ''; icon.setAttribute('aria-hidden', 'true'); icon.width = 38; icon.height = 38; icon.decoding = 'async';
        const name = document.createElement('span'); name.className = 'service-option-name'; name.textContent = String(service.nome || 'Serviço');
        const mark = document.createElement('span'); mark.className = 'service-option-mark'; mark.setAttribute('aria-hidden', 'true');
        card.append(icon, name, mark); label.append(input, card); fragment.appendChild(label);
      }
      options.replaceChildren(fragment);
      if (empty) { empty.hidden = ids.size > 0; if (!empty.textContent.trim()) empty.textContent = 'Nenhum serviço disponível.'; }
    },
    focus() { const available = inputs().filter(input => !input.matches(':disabled')); (available.find(input => input.checked) || available[0])?.focus(); },
    clear() { picker.value = ''; },
  };
  return picker;
}
