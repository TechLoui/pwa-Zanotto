<section class="casa-page finance-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">O VALOR DE CADA CUIDADO</span><h1>Financeiro</h1><p class="muted">Acompanhe as limpezas e os valores da equipe.</p></div></div>

    <form id="form-periodo" class="period-form form-inline">
        <label>De <input type="date" name="de" required></label>
        <label>Até <input type="date" name="ate" required></label>
        <button class="btn btn-primary">Ver resumo</button>
    </form>
    <div class="financial-overview" aria-label="Resumo do período">
        <span>A pagar no período</span><strong id="finance-apagar">—</strong>
        <p class="muted"><span id="finance-quantidade">—</span> limpeza(s) concluída(s) <span aria-hidden="true">·</span> <span id="finance-pago">—</span> já pagos</p>
    </div>
    <h2>Valores por camareira</h2>
    <table class="table responsive-table finance-table">
        <thead><tr><th scope="col">Camareira</th><th scope="col">Limpezas</th><th scope="col">Total</th><th scope="col">Pago</th><th scope="col">A pagar</th></tr></thead>
        <tbody id="resumo"></tbody>
        <tfoot id="resumo-total"></tfoot>
    </table>
    <p class="page-note">Registre ou revise os pagamentos na tela <a href="/limpezas">Limpezas</a>.</p>

    <details class="settings-disclosure"><summary>Configurar valores por limpeza</summary>
    <form id="form-config" class="settings-form">
        <label>Valor padrão (R$)<input type="number" name="valorPadrao" min="0" step="0.01" required></label>
        <p class="muted">Se uma categoria tiver um valor próprio, ele será usado no lugar do padrão.</p>
        <div id="por-tipo"></div>
        <button type="button" class="btn btn-link" id="add-tipo">Adicionar categoria</button>
        <div><button class="btn btn-primary">Salvar valores</button></div>
    </form>
    </details>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, moeda, inicioDoMesISO, hojeISO } from '<?= asset('js/app.js') ?>';

    const formCfg = document.getElementById('form-config');
    const porTipo = document.getElementById('por-tipo');
    const formPer = document.getElementById('form-periodo');

    function linhaTipo(tipo = '', valor = '') {
        const div = document.createElement('div');
        div.className = 'form-inline linha-tipo';
        div.innerHTML = `<label>Categoria<input placeholder="Categoria do quarto" data-tipo value="${esc(tipo)}"></label>
            <label>Valor (R$)<input type="number" min="0" step="0.01" placeholder="Valor" data-valor value="${esc(valor)}"></label>
            <button type="button" class="btn btn-link" data-remover>Remover</button>`;
        porTipo.appendChild(div);
    }
    porTipo.addEventListener('click', (ev) => ev.target.dataset.remover !== undefined && ev.target.closest('.linha-tipo').remove());
    document.getElementById('add-tipo').addEventListener('click', () => linhaTipo());

    async function carregarConfig() {
        const c = await api.get('/financeiro/config');
        formCfg.valorPadrao.value = c.valorPadrao;
        porTipo.innerHTML = '';
        Object.entries(c.valoresPorTipo).forEach(([t, v]) => linhaTipo(t, v));
    }

    formCfg.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const valoresPorTipo = {};
        porTipo.querySelectorAll('.linha-tipo').forEach(l => {
            const t = l.querySelector('[data-tipo]').value.trim();
            const v = l.querySelector('[data-valor]').value;
            if (t && v !== '') valoresPorTipo[t] = Number(v);
        });
        try {
            await api.put('/financeiro/config', { valorPadrao: Number(formCfg.valorPadrao.value), valoresPorTipo });
            toast('Valores salvos');
        } catch (e) { toast(e.message, true); }
    });

    async function carregarResumo() {
        const r = await api.get(`/financeiro/resumo?de=${formPer.de.value}&ate=${formPer.ate.value}`);
        document.getElementById('finance-apagar').textContent = moeda(r.totais.aPagar);
        document.getElementById('finance-quantidade').textContent = r.totais.quantidade;
        document.getElementById('finance-pago').textContent = moeda(r.totais.pago);
        document.getElementById('resumo').innerHTML = r.itens.length ? r.itens.map(i => `
            <tr><td class="cell-title" data-label="Camareira">${esc(i.camareiraNome)}</td><td data-label="Limpezas">${i.quantidade}</td><td data-label="Total">${moeda(i.total)}</td>
            <td data-label="Pago">${moeda(i.pago)}</td><td data-label="A pagar"><strong>${moeda(i.aPagar)}</strong></td></tr>`).join('')
            : '<tr><td colspan="5">Nenhuma limpeza concluída no período</td></tr>';
        document.getElementById('resumo-total').innerHTML = `<tr><th class="cell-title" scope="row">Total do período</th><td data-label="Limpezas">${r.totais.quantidade}</td>
            <td data-label="Total">${moeda(r.totais.total)}</td><td data-label="Pago">${moeda(r.totais.pago)}</td><td data-label="A pagar">${moeda(r.totais.aPagar)}</td></tr>`;
    }
    formPer.addEventListener('submit', (ev) => { ev.preventDefault(); carregarResumo().catch(e => toast(e.message, true)); });

    formPer.de.value = inicioDoMesISO();
    formPer.ate.value = hojeISO();
    onReady(() => Promise.all([carregarConfig(), carregarResumo()]).catch(e => toast(e.message, true)));
</script>
