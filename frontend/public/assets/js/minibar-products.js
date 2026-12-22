const { minibarPhoto } = await import(window.APP_CONFIG.workMinibarModuleUrl);

export function mountMinibarProducts({ button, dialog, api, esc, toast }) {
  const list = dialog.querySelector('[data-frigobar-products]'), form = dialog.querySelector('form');
  const heading = dialog.querySelector('[data-frigobar-editor-title]'), feedback = dialog.querySelector('[data-frigobar-products-feedback]');
  const add = dialog.querySelector('[data-frigobar-add]'), photoPreview = form.querySelector('[data-frigobar-photo]');
  let catalog = null, editing = null, saving = false, ticket = 0;
  const setFeedback = message => { feedback.textContent = message; feedback.hidden = !message; };
  const options = (items, empty) => (empty ? `<option value="">${esc(empty)}</option>` : '')
    + items.map(item => `<option value="${esc(item.id)}">${esc(item.nome)}</option>`).join('');

  function render() {
    list.innerHTML = catalog.categorias.map(categoria => {
      const products = catalog.produtos.filter(produto => produto.categoriaId === categoria.id);
      if (!products.length) return '';
      return `<section><h3>${esc(categoria.nome)}</h3><div class="minibar-product-grid">${products.map(produto =>
        `<button type="button" class="minibar-product-card" data-frigobar-edit="${esc(produto.id)}">
          ${minibarPhoto(produto.fotoId, esc, 112) || '<span class="minibar-products-no-photo" aria-hidden="true"></span>'}
          <strong>${esc(produto.nome)}</strong><small class="${produto.ativo ? 'is-active' : ''}">${produto.ativo ? 'Ativo' : 'Inativo'}</small>
        </button>`).join('')}</div></section>`;
    }).join('');
  }
  function closeEditor() {
    form.hidden = true;
    list.hidden = false;
    add.hidden = false;
    editing = null;
  }
  function selectProduct(produto = null) {
    editing = produto;
    heading.textContent = produto ? 'Editar produto' : 'Novo produto';
    form.elements.nome.value = produto?.nome || '';
    form.elements.categoriaId.innerHTML = options(catalog.categorias);
    if (produto) form.elements.categoriaId.value = produto.categoriaId;
    form.elements.fotoId.innerHTML = options(catalog.fotos, 'Sem foto');
    form.elements.fotoId.value = produto?.fotoId || '';
    form.elements.ativo.checked = produto?.ativo !== false;
    photoPreview.innerHTML = minibarPhoto(form.elements.fotoId.value, esc, 112);
    add.hidden = true;
    list.hidden = true;
    form.hidden = false;
    form.elements.nome.focus();
  }
  async function load() {
    const request = ++ticket;
    add.disabled = true;
    setFeedback('Carregando produtos…');
    try {
      const next = await api.get('/limpezas/frigobar/produtos');
      if (request !== ticket || !dialog.open) return;
      catalog = next;
      render();
      setFeedback('');
      add.disabled = false;
    } catch (error) {
      if (request === ticket && dialog.open) setFeedback(error.message);
    }
  }
  button.addEventListener('click', () => {
    closeEditor();
    list.replaceChildren();
    dialog.showModal();
    void load();
  });
  dialog.querySelector('[data-frigobar-products-close]').addEventListener('click', () => { if (!saving) dialog.close(); });
  dialog.querySelector('[data-frigobar-editor-back]').addEventListener('click', () => { closeEditor(); setFeedback(''); add.focus(); });
  dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
  dialog.addEventListener('close', () => { ticket++; if (button.isConnected) button.focus(); });
  add.addEventListener('click', () => selectProduct());
  list.addEventListener('click', event => {
    const edit = event.target.closest('[data-frigobar-edit]');
    const produto = edit && catalog.produtos.find(item => item.id === edit.dataset.frigobarEdit);
    if (produto) selectProduct(produto);
  });
  form.elements.fotoId.addEventListener('change', () => { photoPreview.innerHTML = minibarPhoto(form.elements.fotoId.value, esc, 112); });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (saving) return;
    saving = true;
    form.querySelectorAll('button').forEach(control => { control.disabled = true; });
    setFeedback('');
    const { nome, categoriaId, fotoId, ativo } = form.elements;
    const payload = { nome: nome.value.trim(), categoriaId: categoriaId.value, fotoId: fotoId.value || null, ativo: ativo.checked };
    try {
      const path = '/limpezas/frigobar/produtos';
      const updated = editing ? await api.put(`${path}/${encodeURIComponent(editing.id)}`, { ...payload, versao: editing.versao }) : await api.post(path, payload);
      const previous = catalog.produtos.findIndex(produto => produto.id === updated.id);
      if (previous < 0) catalog.produtos.push(updated); else catalog.produtos[previous] = updated;
      closeEditor();
      render();
      toast('Produto salvo');
      (list.querySelector(`[data-frigobar-edit="${CSS.escape(updated.id)}"]`) || add).focus();
    } catch (error) {
      if (error.status === 409) {
        closeEditor();
        await load();
      }
      setFeedback(error.message);
    } finally {
      saving = false;
      form.querySelectorAll('button').forEach(control => { control.disabled = false; });
    }
  });
}
