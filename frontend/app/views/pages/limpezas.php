<section class="casa-page housekeeping-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">O CUIDADO, EM CADA ETAPA</span><h1>Limpezas</h1><p class="muted">Acompanhe o trabalho e os registros da equipe.</p></div></div>

    <details class="settings-disclosure filter-disclosure"><summary>Período e filtros</summary>
    <form id="filtros" class="form-inline filter-form">
        <label>De <input type="date" name="de"></label>
        <label>Até <input type="date" name="ate"></label>
        <label>Status
            <select name="status">
                <option value="">Todos</option>
                <option value="pendente">Pendente</option>
                <option value="em_andamento">Em andamento</option>
                <option value="concluida">Concluída</option>
                <option value="cancelada">Cancelada</option>
            </select>
        </label>
        <label data-gestao>Camareira <select name="camareiraId"><option value="">Todas</option></select></label>
        <button class="btn btn-primary">Filtrar</button>
    </form>
    </details>

    <p class="list-caption" id="historico-resumo" role="status">Carregando histórico…</p>
    <div class="barra-acoes payment-toolbar" data-gestao>
        <span id="selecionadas" class="muted">0 selecionadas</span>
        <label class="select-all-control"><input type="checkbox" id="sel-todas">Selecionar concluídas</label>
        <button class="btn btn-link" data-pagar="true">Marcar como pago</button>
        <button class="btn btn-link" data-pagar="false">Marcar como não pago</button>
    </div>

    <div class="cleaning-table-wrap" role="region" aria-label="Histórico de limpezas" tabindex="0">
    <table class="table responsive-table cleaning-table">
        <thead><tr>
            <th scope="col" data-gestao><span class="sr-only">Selecionar</span></th>
            <th scope="col">Quarto</th><th scope="col">Origem</th><th scope="col">Status</th><th scope="col">Camareira</th>
            <th scope="col">Solicitada</th><th scope="col">Concluída</th><th scope="col">Valor</th><th scope="col">Pago</th><th scope="col">Fotos</th><th scope="col" data-gestao><span class="sr-only">Ações</span></th>
        </tr></thead>
        <tbody id="lista"><tr><td colspan="11">Carregando…</td></tr></tbody>
    </table>
    </div>
</section>

<dialog id="dlg-fotos" class="dialog dialog-largo">
    <h2 data-titulo>Fotos</h2>
    <div class="galeria" data-galeria></div>
    <div class="dialog-acoes"><button class="btn btn-link" data-fechar>Fechar</button></div>
</dialog>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, badge, moeda, dataHora, STATUS_LIMPEZA, ORIGEM, hojeISO } from '<?= asset('js/app.js') ?>';

    const form = document.getElementById('filtros');
    const tbody = document.getElementById('lista');
    let gestor = false;
    let camareiras = [];
    const opcoesCamareira = (sel) => `<option value="" ${sel ? '' : 'selected'}>Na fila (sem camareira)</option>` + camareiras
        .map(c => `<option value="${esc(c.uid)}" ${c.uid === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');

    form.de.value = hojeISO(-7);
    form.ate.value = hojeISO();

    async function carregar() {
        const qs = new URLSearchParams([...new FormData(form)].filter(([, v]) => v)).toString();
        const lista = await api.get('/limpezas?' + qs);
        document.getElementById('historico-resumo').textContent = `${lista.length} limpeza(s) no período selecionado`;
        tbody.innerHTML = lista.length ? lista.map(l => `
            <tr>
                ${gestor ? `<td class="cell-selection" data-label="Selecionar"><input type="checkbox" data-sel="${esc(l.id)}" aria-label="Selecionar limpeza do quarto ${esc(l.quartoNumero)}" ${l.status !== 'concluida' ? 'disabled' : ''}></td>` : ''}
                <td class="cell-title" data-label="Quarto"><strong>${esc(l.quartoNumero)}</strong></td>
                <td data-label="Origem">${esc(ORIGEM[l.origem] || l.origem)}</td>
                <td data-label="Situação">${badge(STATUS_LIMPEZA, l.status)}</td>
                <td class="cell-wide" data-label="Responsável">${gestor && l.status === 'pendente'
                    ? `<select data-trocar="${esc(l.id)}" aria-label="Camareira responsável pelo quarto ${esc(l.quartoNumero)}">${opcoesCamareira(l.camareiraId)}</select>`
                    : esc(l.camareiraNome || (l.status === 'pendente' ? 'Na fila' : '-'))}</td>
                <td data-label="Solicitada em">${dataHora(l.solicitadoEm)}</td>
                <td data-label="Concluída em">${dataHora(l.concluidoEm)}</td>
                <td data-label="Valor">${l.valor != null ? moeda(l.valor) : '-'}</td>
                <td data-label="Pagamento">${l.status === 'concluida' ? (l.pago ? 'Pago' : 'A pagar') : '-'}</td>
                <td data-label="Registro">${(l.fotos || []).length ? `<button class="btn btn-link" data-ver-fotos="${esc(l.id)}">${(l.fotos || []).length} foto(s)</button>` : 'Sem fotos'}</td>
                ${gestor ? `<td class="cell-actions">${['pendente', 'em_andamento'].includes(l.status)
                    ? `<button class="btn btn-link" data-cancelar="${esc(l.id)}">Cancelar</button>` : ''}</td>` : ''}
            </tr>`).join('')
            : '<tr><td colspan="11">Nenhuma limpeza no período</td></tr>';
        atualizarSelecao();
    }

    const selecionadas = () => [...tbody.querySelectorAll('[data-sel]:checked:not(:disabled)')].map(c => c.dataset.sel);
    function atualizarSelecao() {
        const aptas = [...tbody.querySelectorAll('[data-sel]:not(:disabled)')];
        const quantidade = selecionadas().length;
        const todas = document.getElementById('sel-todas');
        todas.checked = aptas.length > 0 && quantidade === aptas.length;
        todas.indeterminate = quantidade > 0 && quantidade < aptas.length;
        todas.disabled = aptas.length === 0;
        document.getElementById('selecionadas').textContent = `${quantidade} selecionadas`;
    }

    form.addEventListener('submit', (ev) => { ev.preventDefault(); carregar().catch(e => toast(e.message, true)); });
    tbody.addEventListener('change', async (ev) => {
        const id = ev.target.dataset?.trocar;
        if (!id) return atualizarSelecao();
        try {
            await api.post(`/limpezas/${id}/atribuir`, { camareiraId: ev.target.value || null });
            toast('Camareira trocada');
            carregar();
        } catch (e) { toast(e.message, true); carregar(); }
    });
    document.getElementById('sel-todas').addEventListener('change', (ev) => {
        tbody.querySelectorAll('[data-sel]:not(:disabled)').forEach(c => (c.checked = ev.target.checked));
        atualizarSelecao();
    });

    document.querySelectorAll('[data-pagar]').forEach(b => b.addEventListener('click', async () => {
        const ids = selecionadas();
        if (!ids.length) return toast('Selecione limpezas concluídas', true);
        try {
            await api.post('/limpezas/pagamento', { ids, pago: b.dataset.pagar === 'true' });
            toast('Pagamento atualizado');
            carregar();
        } catch (e) { toast(e.message, true); }
    }));

    const dlgFotos = document.getElementById('dlg-fotos');
    dlgFotos.querySelector('[data-fechar]').addEventListener('click', () => dlgFotos.close());
    tbody.addEventListener('click', async (ev) => {
        const ver = ev.target.closest('[data-ver-fotos]');
        if (!ver) return;
        try {
            const fotos = await api.get(`/limpezas/${ver.dataset.verFotos}/fotos`);
            dlgFotos.querySelector('[data-galeria]').innerHTML = fotos.map(f => `
                <a href="${esc(f.url)}" target="_blank" rel="noopener"><img src="${esc(f.url)}" alt="Foto da limpeza" loading="lazy">
                <small>${dataHora(f.enviadoEm)}</small></a>`).join('');
            dlgFotos.showModal();
        } catch (e) { toast(e.message, true); }
    });

    tbody.addEventListener('click', async (ev) => {
        const id = ev.target.dataset?.cancelar;
        if (!id || !confirm('Cancelar esta limpeza?')) return;
        try { await api.post(`/limpezas/${id}/cancelar`, {}); toast('Cancelada'); carregar(); }
        catch (e) { toast(e.message, true); }
    });

    onReady(async ({ usuario }) => {
        gestor = usuario.role !== 'camareira';
        document.querySelectorAll('[data-gestao]').forEach(el => (el.hidden = !gestor));
        if (gestor) {
            const usuarios = await api.get('/usuarios');
            camareiras = usuarios.filter(u => u.role === 'camareira' && u.ativo);
            form.camareiraId.innerHTML += usuarios.filter(u => u.role === 'camareira')
                .map(u => `<option value="${esc(u.uid)}">${esc(u.nome)}</option>`).join('');
        }
        carregar().catch(e => toast(e.message, true));
    });
</script>
