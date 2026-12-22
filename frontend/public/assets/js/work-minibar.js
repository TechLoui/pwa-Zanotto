export function minibarPhoto(fotoId, esc, size = 48) {
  if (typeof fotoId !== 'string' || !/^[a-z0-9-]{1,40}$/.test(fotoId)) return '';
  return `<img class="minibar-product-photo" src="/assets/img/frigobar/${esc(fotoId)}.webp" width="${size}" height="${size}" alt="" loading="lazy" decoding="async">`;
}

export function createMinibarDialog({ esc }) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dialog minibar-dialog';
  dialog.setAttribute('aria-labelledby', 'minibar-heading');
  dialog.innerHTML = `<form>
    <header class="work-details-heading"><h2 id="minibar-heading" tabindex="-1">Reposição do frigobar</h2>
    <button type="button" class="work-details-close" data-minibar-close aria-label="Fechar reposição">×</button></header>
    <p class="minibar-room" data-minibar-room hidden></p>
    <div class="minibar-groups" role="group" aria-label="Categorias do frigobar"></div>
    <div class="minibar-items"></div>
    <p class="minibar-error" role="alert" hidden></p>
    <footer><span data-minibar-total role="status"></span><button class="btn work-screen-primary" type="submit">Salvar reposição</button></footer>
  </form>`;
  document.body.appendChild(dialog);
  const form = dialog.querySelector('form'), groups = dialog.querySelector('.minibar-groups');
  const items = dialog.querySelector('.minibar-items'), error = dialog.querySelector('.minibar-error');
  const total = dialog.querySelector('[data-minibar-total]'), submit = form.querySelector('[type=submit]');
  const room = dialog.querySelector('[data-minibar-room]');
  const close = dialog.querySelector('[data-minibar-close]');
  let current = null, category = 0, saving = false;
  const quantities = new Map();

  function setError(message) {
    error.textContent = message;
    error.hidden = !message;
  }
  function render() {
    groups.innerHTML = current.catalog.map((group, index) => `<button type="button" data-minibar-group="${index}" aria-pressed="${index === category}">${esc(group.nome)}</button>`).join('');
    items.innerHTML = current.catalog[category]?.itens.map(({ id, nome, fotoId }) => `<div class="minibar-item">
      <span class="minibar-item-name">${minibarPhoto(fotoId, esc)}<span id="minibar-item-${esc(id)}">${esc(nome)}</span></span>
      <div class="minibar-quantity" role="group" aria-labelledby="minibar-item-${esc(id)}">
        <button type="button" data-minibar-item="${esc(id)}" data-delta="-1" aria-label="Retirar uma unidade de ${esc(nome)}">−</button>
        <output data-minibar-value="${esc(id)}"></output>
        <button type="button" data-minibar-item="${esc(id)}" data-delta="1" aria-label="Adicionar uma unidade de ${esc(nome)}">+</button>
      </div></div>`).join('') || '<p>Não há produtos ativos no frigobar.</p>';
    controls();
  }
  function controls() {
    for (const output of items.querySelectorAll('[data-minibar-value]')) output.value = quantities.get(output.dataset.minibarValue) || 0;
    for (const button of items.querySelectorAll('[data-minibar-item]')) {
      const count = quantities.get(button.dataset.minibarItem) || 0;
      button.disabled = saving || (button.dataset.delta === '1' ? count >= 99 : count <= 0);
    }
    groups.querySelectorAll('button').forEach(button => { button.disabled = saving; });
    const count = [...quantities.values()].reduce((sum, value) => sum + value, 0);
    total.textContent = count === 0 ? 'Nenhum item selecionado' : `${count} ${count === 1 ? 'unidade' : 'unidades'}`;
    close.disabled = saving;
    submit.textContent = current.finish ? (count ? 'Concluir reposição' : 'Concluir sem itens repostos') : 'Salvar reposição';
    submit.disabled = saving || !current.finish && !current.catalog.length;
  }
  dialog.addEventListener('click', event => {
    const group = event.target.closest('[data-minibar-group]'), item = event.target.closest('[data-minibar-item]');
    if (saving || !current) return;
    if (group) {
      category = Number(group.dataset.minibarGroup);
      render();
      groups.querySelector('[aria-pressed=true]')?.focus();
    } else if (item) {
      const id = item.dataset.minibarItem, count = (quantities.get(id) || 0) + Number(item.dataset.delta);
      if (count > 0) quantities.set(id, count); else quantities.delete(id);
      controls();
    }
  });
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    const previous = current;
    current = null;
    previous?.onClose();
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!current || saving) return;
    const entry = current;
    const itens = [...quantities].map(([id, quantidade]) => ({ id, quantidade }));
    saving = true;
    setError('');
    controls();
    try {
      await entry.onSave(itens, entry.versao);
      if (current === entry && dialog.open) dialog.close();
    } catch (failure) {
      if (current === entry && dialog.open) setError(failure.message || 'Não foi possível salvar a reposição. Tente novamente.');
    } finally {
      saving = false;
      if (current === entry && dialog.open) controls();
    }
  });
  return {
    open({ catalog, record, onSave, onClose, finish = false }) {
      const selected = record.reposicaoFrigobar?.itens || [];
      const active = new Set(catalog.flatMap(grupo => grupo.itens.map(item => item.id)));
      const inactive = selected.filter(item => !active.has(item.id));
      if (inactive.length) catalog = [...catalog, { nome: 'Itens já registrados', itens: inactive }];
      current = { catalog, versao: record.reposicaoFrigobar?.versao ?? 0, onSave, onClose, finish };
      room.textContent = finish && record.quartoNumero ? `Quarto ${record.quartoNumero}` : '';
      room.hidden = !room.textContent;
      quantities.clear();
      for (const { id, quantidade } of selected) quantities.set(id, quantidade);
      category = Math.max(0, catalog.findIndex(group => group.itens.some(item => quantities.has(item.id))));
      setError('');
      render();
      dialog.showModal();
      dialog.querySelector('h2').focus({ preventScroll: true });
    },
    close() { if (dialog.open) dialog.close(); },
    destroy() { dialog.remove(); },
  };
}
