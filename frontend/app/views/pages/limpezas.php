<section class="casa-page housekeeping-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">O CUIDADO, EM CADA ETAPA</span><h1>Limpezas e arrumações</h1><p class="muted">Acompanhe os serviços e os registros da equipe.</p></div><a class="btn btn-secundario" href="/financeiro" data-gestao>Gerenciar pagamentos</a></div>

    <div class="barra-acoes" id="contexto-filtro-quarto" hidden><span class="muted" id="descricao-filtro-quarto" role="status"></span><button type="button" class="btn btn-link" id="limpar-filtro-quarto">Limpar filtro de quarto</button></div>
    <details class="settings-disclosure filter-disclosure"><summary>Período e filtros</summary>
    <form id="filtros" class="form-inline filter-form">
        <input type="hidden" name="quartoId">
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
        <button type="button" class="btn btn-link" id="limpar-selecao">Limpar seleção</button>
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
<dialog id="dlg-pagamentos-limpeza" class="dialog payment-history-dialog" aria-labelledby="titulo-pagamentos-limpeza"><h2 id="titulo-pagamentos-limpeza">Histórico do pagamento</h2><p class="muted" id="contexto-pagamentos-limpeza"></p><div id="eventos-pagamentos-limpeza" role="status"></div><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="fechar-pagamentos-limpeza">Fechar</button></div></dialog>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, badge, moeda, dataHora, STATUS_LIMPEZA, ORIGEM, hojeISO } from '<?= asset('js/app.js') ?>';

    const form = document.getElementById('filtros');
    const tbody = document.getElementById('lista');
    let gestor = false;
    let camareiras = [];
    let registros = [], pagando = false, historicoVersao = 0;
    const nomesAutores = new Map();
    const opcoesCamareira = (sel) => `<option value="" ${sel ? '' : 'selected'}>Na fila (sem camareira)</option>` + camareiras
        .map(c => `<option value="${esc(c.uid)}" ${c.uid === sel ? 'selected' : ''}>${esc(c.nome)}</option>`).join('');

    const contextoQuarto = document.getElementById('contexto-filtro-quarto');
    const descricaoQuarto = document.getElementById('descricao-filtro-quarto');
    const quartoSolicitado = new URLSearchParams(location.search).get('quartoId');
    let filtroQuartoInvalido = quartoSolicitado !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(quartoSolicitado);
    form.quartoId.value = quartoSolicitado && !filtroQuartoInvalido ? quartoSolicitado : '';
    // O contexto do card também deve encontrar serviços antigos ainda abertos.
    form.de.value = form.quartoId.value ? '' : hojeISO(-7);
    form.ate.value = form.quartoId.value ? '' : hojeISO();
    function mostrarContextoQuarto(lista = []) {
        contextoQuarto.hidden = !form.quartoId.value && !filtroQuartoInvalido;
        const numero = lista.find(l => l.quartoId === form.quartoId.value)?.quartoNumero;
        descricaoQuarto.textContent = filtroQuartoInvalido ? 'O filtro de quarto deste link é inválido. Remova-o para consultar o histórico.'
            : numero ? `Quarto ${numero} · exibindo somente os serviços deste quarto.` : 'Exibindo somente os serviços do quarto selecionado.';
    }
    mostrarContextoQuarto();
    document.getElementById('limpar-filtro-quarto').addEventListener('click', () => {
        form.quartoId.value = ''; filtroQuartoInvalido = false; mostrarContextoQuarto();
        const url = new URL(location.href); url.searchParams.delete('quartoId'); history.replaceState(null, '', url);
        carregar().catch(e => toast(e.message, true));
    });

    async function carregar() {
        if (filtroQuartoInvalido) {
            registros = []; tbody.innerHTML = '<tr><td colspan="11">Remova o filtro de quarto inválido para continuar.</td></tr>';
            document.getElementById('historico-resumo').textContent = 'Nenhuma consulta executada com este filtro inválido.';
            atualizarSelecao(); return;
        }
        const qs = new URLSearchParams([...new FormData(form)].filter(([, v]) => v)).toString();
        const lista = await api.get('/limpezas?' + qs);
        registros = lista;
        mostrarContextoQuarto(lista);
        document.getElementById('historico-resumo').textContent = `${lista.length} serviço(s) solicitado(s) no período selecionado`;
        tbody.innerHTML = lista.length ? lista.map(l => `
            <tr>
                ${gestor ? `<td class="cell-selection" data-label="Selecionar"><input type="checkbox" data-sel="${esc(l.id)}" aria-label="Selecionar limpeza do quarto ${esc(l.quartoNumero)}" ${l.status !== 'concluida' ? 'disabled' : ''}></td>` : ''}
                <td class="cell-title" data-label="Quarto e serviço"><strong>${esc(l.quartoNumero)}</strong><small class="service-label">${esc(l.servicoNome || 'Limpeza')}</small></td>
                <td data-label="Origem">${esc(ORIGEM[l.origem] || l.origem)}</td>
                <td data-label="Situação">${badge(STATUS_LIMPEZA, l.status)}</td>
                <td class="cell-wide" data-label="Responsável">${gestor && l.status === 'pendente'
                    ? `<select data-trocar="${esc(l.id)}" aria-label="Camareira responsável pelo quarto ${esc(l.quartoNumero)}">${opcoesCamareira(l.camareiraId)}</select>`
                    : esc(l.camareiraNome || (l.status === 'pendente' ? 'Na fila' : '-'))}</td>
                <td data-label="Solicitada em">${dataHora(l.solicitadoEm)}</td>
                <td data-label="Concluída em">${dataHora(l.concluidoEm)}</td>
                <td data-label="Valor">${l.valor != null || l.valorAplicado != null ? moeda(l.valor ?? l.valorAplicado) : '-'}</td>
                <td data-label="Pagamento">${l.status === 'concluida' ? (l.pago ? 'Pago' : 'A pagar') : '-'}</td>
                <td data-label="Registro">${(l.fotos || []).length ? `<button class="btn btn-link" data-ver-fotos="${esc(l.id)}">${(l.fotos || []).length} foto(s)</button>` : 'Sem fotos'}</td>
                ${gestor ? `<td class="cell-actions">${['pendente', 'em_andamento'].includes(l.status)
                    ? `<button class="btn btn-link" data-cancelar="${esc(l.id)}">Cancelar</button>` : ''}${l.status === 'concluida' ? `<button type="button" class="btn btn-link" data-pagamentos="${esc(l.id)}">Ver pagamentos</button>` : ''}</td>` : ''}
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
        todas.disabled = pagando || aptas.length === 0;
        document.getElementById('selecionadas').textContent = `${quantidade} selecionadas`;
        document.querySelectorAll('[data-pagar]').forEach(button => button.disabled = pagando || quantidade === 0);
    }

    form.addEventListener('submit', (ev) => { ev.preventDefault(); carregar().catch(e => toast(e.message, true)); });
    tbody.addEventListener('change', async (ev) => {
        const id = ev.target.dataset?.trocar;
        if (!id) { if (selecionadas().length > 200) { ev.target.checked = false; toast('Selecione até 200 serviços por vez.', true); } return atualizarSelecao(); }
        try {
            await api.post(`/limpezas/${id}/atribuir`, { camareiraId: ev.target.value || null });
            toast('Camareira trocada');
            carregar();
        } catch (e) { toast(e.message, true); carregar(); }
    });
    document.getElementById('sel-todas').addEventListener('change', (ev) => {
        const aptas = [...tbody.querySelectorAll('[data-sel]:not(:disabled)')];
        aptas.forEach((c, index) => (c.checked = ev.target.checked && index < 200));
        if (ev.target.checked && aptas.length > 200) toast('Selecionados os primeiros 200 serviços.');
        atualizarSelecao();
    });
    document.getElementById('limpar-selecao').addEventListener('click', () => { tbody.querySelectorAll('[data-sel]').forEach(c => c.checked = false); atualizarSelecao(); });

    document.querySelectorAll('[data-pagar]').forEach(b => b.addEventListener('click', async () => {
        if (pagando) return; const ids = selecionadas();
        if (!ids.length) return toast('Selecione limpezas concluídas', true);
        if (!confirm(`${b.dataset.pagar === 'true' ? 'Registrar' : 'Reverter'} o pagamento de ${ids.length} serviço(s)?`)) return;
        pagando = true; atualizarSelecao();
        try {
            await api.post('/limpezas/pagamento', { ids, pago: b.dataset.pagar === 'true' });
            toast('Pagamento atualizado');
            await carregar();
        } catch (e) { toast(e.message, true); }
        finally { pagando = false; atualizarSelecao(); }
    }));
    const pagamentosDialog = document.getElementById('dlg-pagamentos-limpeza');
    document.getElementById('fechar-pagamentos-limpeza').addEventListener('click', () => { historicoVersao++; pagamentosDialog.close(); });
    tbody.addEventListener('click', async ev => {
        const button = ev.target.closest('[data-pagamentos]'); if (!button || !gestor) return;
        const registro = registros.find(l => l.id === button.dataset.pagamentos); if (!registro) return;
        const versao = ++historicoVersao, target = document.getElementById('eventos-pagamentos-limpeza');
        document.getElementById('contexto-pagamentos-limpeza').textContent = `${registro.servicoNome || 'Limpeza'} · Quarto ${registro.quartoNumero}`;
        target.textContent = 'Carregando histórico…'; pagamentosDialog.showModal();
        try { const eventos = await api.get(`/limpezas/${encodeURIComponent(registro.id)}/pagamentos`); if (versao !== historicoVersao) return; target.innerHTML = eventos.length ? `<ol class="payment-timeline">${eventos.map(e => `<li><strong>${e.pagoNovo ? 'Pagamento registrado' : 'Pagamento revertido'}</strong><span>${dataHora(e.registradoEm)}</span><small title="${esc(e.autorId || '')}">Responsável: ${esc(nomesAutores.get(e.autorId) || 'Conta anterior')}</small></li>`).join('')}</ol>` : '<p class="muted">Nenhuma alteração de pagamento registrada.</p>'; }
        catch (e) { if (versao === historicoVersao) target.textContent = e.message; }
    });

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
        if (usuario.uid && usuario.nome) nomesAutores.set(usuario.uid, usuario.nome);
        gestor = usuario.role !== 'camareira';
        document.querySelectorAll('[data-gestao]').forEach(el => (el.hidden = !gestor));
        if (gestor) {
            const usuarios = await api.get('/usuarios');
            usuarios.forEach(u => { if (u.uid && u.nome) nomesAutores.set(u.uid, u.nome); });
            camareiras = usuarios.filter(u => u.role === 'camareira' && u.ativo);
            form.camareiraId.innerHTML += usuarios.filter(u => u.role === 'camareira')
                .map(u => `<option value="${esc(u.uid)}">${esc(u.nome)}</option>`).join('');
        }
        carregar().catch(e => toast(e.message, true));
    });
</script>
