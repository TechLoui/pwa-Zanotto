<section>
    <h1>Financeiro</h1>

    <h2>Valor por limpeza</h2>
    <form id="form-config" class="card">
        <label>Valor padrão (R$)
            <input type="number" name="valorPadrao" min="0" step="0.01" required>
        </label>
        <p class="muted">Valores específicos por tipo de quarto (opcional — sobrepõem o padrão):</p>
        <div id="por-tipo"></div>
        <button type="button" class="btn btn-link" id="add-tipo">+ Adicionar tipo</button>
        <div><button class="btn btn-primary">Salvar valores</button></div>
    </form>

    <h2>A pagar por camareira</h2>
    <form id="form-periodo" class="card form-inline">
        <label>De <input type="date" name="de" required></label>
        <label>Até <input type="date" name="ate" required></label>
        <button class="btn btn-primary">Ver resumo</button>
    </form>
    <table class="table">
        <thead><tr><th>Camareira</th><th>Limpezas</th><th>Total</th><th>Pago</th><th>A pagar</th></tr></thead>
        <tbody id="resumo"></tbody>
        <tfoot id="resumo-total"></tfoot>
    </table>
    <p class="muted">Para marcar limpezas como pagas, use a tela <a href="/limpezas">Limpezas</a>.</p>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, moeda, inicioDoMesISO, hojeISO } from '/assets/js/app.js';

    const formCfg = document.getElementById('form-config');
    const porTipo = document.getElementById('por-tipo');
    const formPer = document.getElementById('form-periodo');

    function linhaTipo(tipo = '', valor = '') {
        const div = document.createElement('div');
        div.className = 'form-inline linha-tipo';
        div.innerHTML = `<input placeholder="Tipo do quarto" data-tipo value="${esc(tipo)}">
            <input type="number" min="0" step="0.01" placeholder="Valor" data-valor value="${esc(valor)}">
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
        document.getElementById('resumo').innerHTML = r.itens.length ? r.itens.map(i => `
            <tr><td>${esc(i.camareiraNome)}</td><td>${i.quantidade}</td><td>${moeda(i.total)}</td>
            <td>${moeda(i.pago)}</td><td><strong>${moeda(i.aPagar)}</strong></td></tr>`).join('')
            : '<tr><td colspan="5">Nenhuma limpeza concluída no período</td></tr>';
        document.getElementById('resumo-total').innerHTML = `<tr><th>Total</th><th>${r.totais.quantidade}</th>
            <th>${moeda(r.totais.total)}</th><th>${moeda(r.totais.pago)}</th><th>${moeda(r.totais.aPagar)}</th></tr>`;
    }
    formPer.addEventListener('submit', (ev) => { ev.preventDefault(); carregarResumo().catch(e => toast(e.message, true)); });

    formPer.de.value = inicioDoMesISO();
    formPer.ate.value = hojeISO();
    onReady(() => Promise.all([carregarConfig(), carregarResumo()]).catch(e => toast(e.message, true)));
</script>
