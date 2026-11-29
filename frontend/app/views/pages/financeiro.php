<section class="casa-page finance-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">O VALOR DE CADA CUIDADO</span><h1>Financeiro</h1><p class="muted">Gerencie pagamentos e acompanhe os registros da equipe.</p></div><a class="btn btn-secundario" href="/configuracoes/servicos">Serviços e preços</a></div>
    <form id="form-periodo" class="finance-filters filter-form">
        <label>Concluídos de<input type="date" name="de" required></label>
        <label>Até<input type="date" name="ate" required></label>
        <label>Camareira<select name="camareiraId"><option value="">Todas</option></select></label>
        <label>Serviço<select name="servicoId"><option value="">Todos</option></select></label>
        <label>Pagamento<select name="pago"><option value="">Todos</option><option value="false">A pagar</option><option value="true">Pago</option></select></label>
        <button class="btn btn-primary" id="filtrar-financeiro">Aplicar filtros</button>
    </form>
    <div class="financial-overview" aria-label="Resumo do período">
        <span>A pagar no período</span><strong id="finance-apagar">—</strong>
        <p class="muted"><span id="finance-quantidade">—</span> serviço(s) concluído(s) <span aria-hidden="true">·</span> <span id="finance-pago">—</span> já pagos</p>
    </div>
    <section id="pagamentos" aria-labelledby="titulo-pagamentos">
        <div class="section-heading"><h2 id="titulo-pagamentos">Gerenciar pagamentos</h2><a class="text-link" href="/servicos">Histórico dos serviços</a></div>
        <p class="list-caption" id="finance-lancamentos-status" role="status">Carregando registros…</p>
        <div class="barra-acoes payment-toolbar">
            <label class="select-all-control"><input type="checkbox" id="finance-selecionar-todas" disabled>Selecionar registros</label>
            <span id="finance-selecionadas" class="muted" aria-live="polite">0 selecionados</span>
            <button type="button" class="btn btn-primary" data-finance-pago="true" disabled>Registrar pagamento</button>
            <button type="button" class="btn btn-secundario" data-finance-pago="false" disabled>Reverter pagamento</button>
            <button type="button" class="btn btn-link" id="finance-limpar-selecao">Limpar seleção</button>
        </div>
        <p class="muted payment-explainer">Selecione até 200 serviços concluídos. Cada pagamento e reversão fica no histórico.</p>
        <div class="table-scroll finance-payments-wrap" role="region" aria-label="Serviços concluídos e pagamentos" tabindex="0">
            <table class="table responsive-table finance-payments-table">
                <thead><tr><th scope="col"><span class="sr-only">Selecionar</span></th><th scope="col">Quarto e serviço</th><th scope="col">Camareira</th><th scope="col">Conclusão</th><th scope="col">Valor</th><th scope="col">Pagamento</th><th scope="col"><span class="sr-only">Histórico</span></th></tr></thead>
                <tbody id="finance-lancamentos"><tr><td colspan="7">Carregando…</td></tr></tbody>
            </table>
        </div>
    </section>
    <details class="settings-disclosure"><summary>Resumo por camareira</summary>
        <table class="table responsive-table finance-table"><thead><tr><th scope="col">Camareira</th><th scope="col">Serviços</th><th scope="col">Total</th><th scope="col">Pago</th><th scope="col">A pagar</th></tr></thead><tbody id="resumo"></tbody><tfoot id="resumo-total"></tfoot></table>
    </details>
</section>
<dialog id="dlg-pagamentos" class="dialog payment-history-dialog" aria-labelledby="titulo-historico-pagamentos">
    <h2 id="titulo-historico-pagamentos">Histórico do pagamento</h2><p class="muted" id="pagamentos-contexto"></p><div id="eventos-pagamentos" role="status"></div><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="fechar-pagamentos">Fechar</button></div>
</dialog>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, moeda, dataHora, inicioDoMesISO, hojeISO, animateNumber } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-periodo'), tbody = document.getElementById('finance-lancamentos');
    const master = document.getElementById('finance-selecionar-todas'), dialog = document.getElementById('dlg-pagamentos');
    let lancamentos = [], ocupado = false, historicoVersao = 0;
    const nomesAutores = new Map();
    const selecionadas = () => [...tbody.querySelectorAll('[data-finance-sel]:checked')].map(el => el.dataset.financeSel);
    function selecao() {
        const boxes = [...tbody.querySelectorAll('[data-finance-sel]')], total = selecionadas().length;
        master.checked = boxes.length > 0 && total === boxes.length; master.indeterminate = total > 0 && total < boxes.length; master.disabled = ocupado || !boxes.length;
        document.getElementById('finance-selecionadas').textContent = `${total} selecionado(s)`;
        document.querySelectorAll('[data-finance-pago]').forEach(button => button.disabled = ocupado || total === 0);
        boxes.forEach(box => box.disabled = ocupado);
    }
    function ocupadoEm(value) { ocupado = value; form.querySelectorAll('input,select,button').forEach(el => el.disabled = value); selecao(); }
    function renderResumo(r) {
        animateNumber('finance-apagar', r.totais.aPagar, { format: 'currency', decimals: 2 });
        animateNumber('finance-quantidade', r.totais.quantidade, { format: 'integer' });
        animateNumber('finance-pago', r.totais.pago, { format: 'currency', decimals: 2 });
        document.getElementById('resumo').innerHTML = r.itens.length ? r.itens.map(i => `<tr><td class="cell-title" data-label="Camareira">${esc(i.camareiraNome)}</td><td data-label="Serviços">${i.quantidade}</td><td data-label="Total">${moeda(i.total)}</td><td data-label="Pago">${moeda(i.pago)}</td><td data-label="A pagar"><strong>${moeda(i.aPagar)}</strong></td></tr>`).join('') : '<tr><td colspan="5">Nenhum serviço concluído no período</td></tr>';
        document.getElementById('resumo-total').innerHTML = `<tr><th scope="row">Total</th><td data-label="Serviços">${r.totais.quantidade}</td><td data-label="Total">${moeda(r.totais.total)}</td><td data-label="Pago">${moeda(r.totais.pago)}</td><td data-label="A pagar">${moeda(r.totais.aPagar)}</td></tr>`;
    }
    async function carregar() {
        const query = new URLSearchParams(['de', 'ate', 'camareiraId', 'servicoId', 'pago'].map(nome => [nome, form.elements.namedItem(nome).value]).filter(([, valor]) => valor !== '')).toString();
        const [resumo, registros] = await Promise.all([api.get('/financeiro/resumo?' + query), api.get('/financeiro/lancamentos?' + query)]);
        lancamentos = registros; renderResumo(resumo);
        document.getElementById('finance-lancamentos-status').textContent = `${registros.length} serviço(s) concluído(s) no período, pela data de conclusão.`;
        tbody.innerHTML = registros.length ? registros.map(l => `<tr><td class="cell-selection" data-label="Selecionar"><input type="checkbox" data-finance-sel="${esc(l.id)}" aria-label="Selecionar ${esc(l.servicoNome || 'Limpeza')} do quarto ${esc(l.quartoNumero)}"></td><td class="cell-title" data-label="Quarto e serviço"><strong>${esc(l.quartoNumero)}</strong><small class="service-label">${esc(l.servicoNome || 'Limpeza')}</small></td><td data-label="Camareira">${esc(l.camareiraNome || 'Sem responsável')}</td><td data-label="Conclusão">${dataHora(l.concluidoEm)}</td><td data-label="Valor">${moeda(l.valor ?? l.valorAplicado)}</td><td data-label="Pagamento"><span class="badge ${l.pago ? 'st-limpo' : 'st-neutro'}">${l.pago ? 'Pago' : 'A pagar'}</span></td><td class="cell-actions"><button type="button" class="btn btn-link" data-historico-pagamento="${esc(l.id)}">Ver histórico</button></td></tr>`).join('') : '<tr><td colspan="7">Nenhum registro para estes filtros.</td></tr>';
        selecao();
    }
    master.addEventListener('change', () => {
        const boxes = [...tbody.querySelectorAll('[data-finance-sel]')];
        boxes.forEach((el, index) => el.checked = master.checked && index < 200);
        if (master.checked && boxes.length > 200) toast('Selecionados os primeiros 200 registros.');
        selecao();
    });
    tbody.addEventListener('change', ev => { if (selecionadas().length > 200) { ev.target.checked = false; toast('Selecione até 200 serviços por vez.', true); } selecao(); });
    document.getElementById('finance-limpar-selecao').addEventListener('click', () => { if (ocupado) return; tbody.querySelectorAll('[data-finance-sel]').forEach(el => el.checked = false); selecao(); });
    document.querySelectorAll('[data-finance-pago]').forEach(button => button.addEventListener('click', async () => {
        if (ocupado) return; const ids = selecionadas(); if (!ids.length) return;
        const pago = button.dataset.financePago === 'true';
        if (!confirm(`${pago ? 'Registrar' : 'Reverter'} o pagamento de ${ids.length} serviço(s)?`)) return;
        ocupadoEm(true);
        try { const r = await api.post('/limpezas/pagamento', { ids, pago }); await carregar(); toast(`${r.atualizadas} registro(s) atualizado(s).`); }
        catch (e) { toast(e.message, true); }
        finally { ocupadoEm(false); }
    }));
    tbody.addEventListener('click', async ev => {
        const button = ev.target.closest('[data-historico-pagamento]'); if (!button) return;
        const l = lancamentos.find(l => l.id === button.dataset.historicoPagamento); if (!l) return; const versao = ++historicoVersao;
        document.getElementById('pagamentos-contexto').textContent = `${l.servicoNome || 'Limpeza'} · Quarto ${l.quartoNumero} · ${moeda(l.valor ?? l.valorAplicado)}`;
        const target = document.getElementById('eventos-pagamentos'); target.textContent = 'Carregando histórico…'; dialog.showModal();
        try { const eventos = await api.get(`/limpezas/${encodeURIComponent(l.id)}/pagamentos`); if (versao !== historicoVersao) return; target.innerHTML = eventos.length ? `<ol class="payment-timeline">${eventos.map(e => `<li><strong>${e.pagoNovo ? 'Pagamento registrado' : 'Pagamento revertido'}</strong><span>${dataHora(e.registradoEm)}</span><small title="${esc(e.autorId || '')}">Responsável: ${esc(nomesAutores.get(e.autorId) || 'Conta anterior')}</small></li>`).join('')}</ol>` : '<p class="muted">Nenhuma alteração de pagamento registrada para este serviço.</p>'; }
        catch (e) { if (versao === historicoVersao) target.textContent = e.message; }
    });
    document.getElementById('fechar-pagamentos').addEventListener('click', () => { historicoVersao++; dialog.close(); });
    form.de.value = inicioDoMesISO(); form.ate.value = hojeISO();
    form.addEventListener('submit', async ev => { ev.preventDefault(); if (ocupado) return; ocupadoEm(true); try { await carregar(); } catch (e) { toast(e.message, true); } finally { ocupadoEm(false); } });
    onReady(async ({ usuario }) => {
        if (usuario.uid && usuario.nome) nomesAutores.set(usuario.uid, usuario.nome);
        ocupadoEm(true);
        try {
            const [servicos, usuarios] = await Promise.all([api.get('/servicos'), api.get('/usuarios')]);
            usuarios.forEach(u => { if (u.uid && u.nome) nomesAutores.set(u.uid, u.nome); });
            form.servicoId.innerHTML += servicos.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}${s.ativo ? '' : ' (inativo)'}</option>`).join('');
            form.camareiraId.innerHTML += usuarios.filter(u => u.role === 'camareira').map(u => `<option value="${esc(u.uid)}">${esc(u.nome)}</option>`).join('');
            await carregar();
        } catch (e) { document.getElementById('finance-lancamentos-status').textContent = 'Não foi possível carregar os registros.'; toast(e.message, true); }
        finally { ocupadoEm(false); }
    });
</script>
