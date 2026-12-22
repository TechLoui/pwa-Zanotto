const unitsMarkup = (items, esc) => items.map(item => `<li><strong>${esc(item.quantidade)}×</strong> ${esc(item.nome)}</li>`).join('');

export function minibarRecordMarkup(record, esc) {
  const reposicao = record.status === 'concluida' ? record.reposicaoFrigobar : null;
  if (!reposicao?.itens?.length) return '';
  const label = reposicao.status === 'conferida' ? 'Frigobar conferido' : 'Frigobar a conferir';
  return `<details class="minibar-record"><summary>${label}</summary><ul>${unitsMarkup(reposicao.itens, esc)}</ul></details>`;
}

export function mountMinibarManagement({ panel, api, esc, toast, eventTime, onReviewed }) {
  const count = panel.querySelector('[data-minibar-pending-count]'), list = panel.querySelector('[data-minibar-pending-list]');
  let pending = null, refreshAgain = false, reviewing = false;
  panel.hidden = false;
  async function refresh() {
    if (document.hidden || reviewing) return;
    if (pending) { refreshAgain = true; return pending; }
    pending = (async () => {
      try {
        const { itens, parcial } = await api.get('/limpezas/frigobar/pendentes');
        count.textContent = `${itens.length}${parcial ? '+' : ''} ${itens.length === 1 && !parcial ? 'pendente' : 'pendentes'}`;
        list.innerHTML = itens.length ? itens.map(record => `<article class="minibar-review-card">
          <header><strong>Quarto ${esc(record.quartoNumero || '—')}</strong><small>${esc(record.camareiraNome || 'Equipe')} · ${esc(eventTime(record.concluidoEm))}</small></header>
          <ul>${unitsMarkup(record.reposicaoFrigobar.itens, esc)}</ul>
          <button class="btn btn-primary" type="button" data-conferir-reposicao="${esc(record.id)}">Marcar como conferida</button>
        </article>`).join('') : '<p role="status">Nenhuma reposição aguardando conferência.</p>';
      } catch (error) {
        if (error.code === 'SESSION_READ_ABORTED') return;
        count.textContent = 'Indisponível';
        list.innerHTML = '<button class="btn btn-secundario" type="button" data-minibar-retry>Tentar novamente</button>';
      }
    })();
    try { await pending; }
    finally {
      pending = null;
      if (refreshAgain) { refreshAgain = false; void refresh(); }
    }
  }
  panel.addEventListener('click', async event => {
    if (event.target.closest('[data-minibar-retry]')) { void refresh(); return; }
    const button = event.target.closest('[data-conferir-reposicao]');
    if (!button || reviewing || pending) return;
    reviewing = true;
    button.disabled = true;
    try {
      const id = button.dataset.conferirReposicao;
      const reposicao = await api.post(`/limpezas/${encodeURIComponent(id)}/frigobar/conferir`, {});
      onReviewed(id, reposicao);
      toast('Reposição conferida');
      reviewing = false;
      await refresh();
    } catch (error) { toast(error.message, true); }
    finally { reviewing = false; button.disabled = false; }
  });
  window.addEventListener('zanotto:resume', () => void refresh());
  window.addEventListener('zanotto:operation-change', event => {
    if (event.detail?.collections?.includes('limpezas')) void refresh();
  });
  return refresh();
}
