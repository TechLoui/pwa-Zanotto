<section>
    <h1>Limpezas</h1>

    <form id="filtros" class="card form-inline">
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

    <div class="barra-acoes" data-gestao>
        <span id="selecionadas" class="muted">0 selecionadas</span>
        <button class="btn btn-link" data-pagar="true">Marcar como pago</button>
        <button class="btn btn-link" data-pagar="false">Marcar como não pago</button>
    </div>

    <table class="table">
        <thead><tr>
            <th data-gestao><input type="checkbox" id="sel-todas"></th>
            <th>Quarto</th><th>Origem</th><th>Status</th><th>Camareira</th>
            <th>Solicitada</th><th>Concluída</th><th>Valor</th><th>Pago</th><th>Fotos</th><th data-gestao></th>
        </tr></thead>
        <tbody id="lista"><tr><td colspan="11">Carregando…</td></tr></tbody>
    </table>
</section>

<dialog id="dlg-fotos" class="dialog dialog-largo">
    <h2 data-titulo>Fotos</h2>
    <div class="galeria" data-galeria></div>
    <div class="dialog-acoes"><button class="btn btn-link" data-fechar>Fechar</button></div>
</dialog>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, badge, moeda, dataHora, STATUS_LIMPEZA, ORIGEM, hojeISO } from '/assets/js/app.js';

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
        tbody.innerHTML = lista.length ? lista.map(l => `
            <tr>
                ${gestor ? `<td><input type="checkbox" data-sel="${esc(l.id)}" ${l.status !== 'concluida' ? 'disabled' : ''}></td>` : ''}
                <td><strong>${esc(l.quartoNumero)}</strong></td>
                <td>${esc(ORIGEM[l.origem] || l.origem)}</td>
                <td>${badge(STATUS_LIMPEZA, l.status)}</td>
                <td>${gestor && l.status === 'pendente'
                    ? `<select data-trocar="${esc(l.id)}">${opcoesCamareira(l.camareiraId)}</select>`
                    : esc(l.camareiraNome || (l.status === 'pendente' ? 'Na fila' : '-'))}</td>
                <td>${dataHora(l.solicitadoEm)}</td>
                <td>${dataHora(l.concluidoEm)}</td>
                <td>${l.valor != null ? moeda(l.valor) : '-'}</td>
                <td>${l.status === 'concluida' ? (l.pago ? 'Sim' : 'Não') : '-'}</td>
                <td>${(l.fotos || []).length ? `<button class="btn btn-link" data-ver-fotos="${esc(l.id)}">📷 ${(l.fotos || []).length}</button>` : '-'}</td>
                ${gestor ? `<td>${['pendente', 'em_andamento'].includes(l.status)
                    ? `<button class="btn btn-link" data-cancelar="${esc(l.id)}">Cancelar</button>` : ''}</td>` : ''}
            </tr>`).join('')
            : '<tr><td colspan="11">Nenhuma limpeza no período</td></tr>';
        atualizarSelecao();
    }

    const selecionadas = () => [...tbody.querySelectorAll('[data-sel]:checked')].map(c => c.dataset.sel);
    function atualizarSelecao() {
        document.getElementById('selecionadas').textContent = `${selecionadas().length} selecionadas`;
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
