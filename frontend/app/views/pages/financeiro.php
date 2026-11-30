<div id="finance-management" hidden>
<section class="casa-page finance-page finance-overview-page">
    <h1 class="sr-only">Financeiro</h1>
    <form id="form-periodo" class="finance-filters filter-form" method="get">
        <label>Concluídos de<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label>
        <button type="submit" class="btn btn-primary" id="filtrar-financeiro">Aplicar período</button>
        <details class="filter-more"><summary>Mais filtros <span class="filter-more-count" hidden></span></summary><div class="filter-more-fields"><label>Funcionário<select name="camareiraId"><option value="">Todos</option></select></label><label>Serviço<select name="servicoId"><option value="">Todos</option></select></label></div></details>
    </form>
    <p id="finance-aviso" class="finance-notice" role="status" hidden></p>
    <div class="finance-total-cards" aria-label="Visão geral do período">
        <button type="button" class="finance-total-card finance-total-pending" data-finance-view="apagar" aria-pressed="true" aria-controls="finance-lancamentos"><?= icon('finance', 'context-filter-art') ?><span>A pagar</span><strong id="finance-apagar">—</strong><small><span id="finance-count-apagar">—</span> serviço(s) pendente(s) de pagamento</small></button>
        <button type="button" class="finance-total-card finance-total-paid" data-finance-view="pagos" aria-pressed="false" aria-controls="finance-lancamentos"><?= icon('payment-received', 'context-filter-art') ?><span>Pagos</span><strong id="finance-pago">—</strong><small><span id="finance-count-pagos">—</span> serviço(s) com pagamento registrado</small></button>
        <button type="button" class="finance-total-card finance-total-all" data-finance-view="todos" aria-pressed="false" aria-controls="finance-lancamentos"><?= icon('history', 'context-filter-art') ?><span>Todos · Total</span><strong id="finance-total">—</strong><small><span id="finance-quantidade">—</span> serviço(s) concluído(s) no período</small></button>
    </div>
    <section class="finance-team-section" aria-labelledby="titulo-resumo-camareiras">
        <div class="section-heading"><div><h2 id="titulo-resumo-camareiras">Visão por funcionário</h2></div></div>
        <div class="table-scroll finance-team-wrap" role="region" aria-label="Valores por funcionário" tabindex="0"><table class="table responsive-table finance-team-table"><thead><tr><th scope="col">Funcionário</th><th scope="col">Serviços</th><th scope="col">Pago</th><th scope="col">A pagar</th><th scope="col">Total</th></tr></thead><tbody id="resumo"><tr><td colspan="5">Carregando…</td></tr></tbody><tfoot id="resumo-total"></tfoot></table></div>
    </section>
    <section id="pagamentos" class="finance-records-section" aria-labelledby="titulo-pagamentos">
        <div class="section-heading"><div><h2 id="titulo-pagamentos">Detalhes dos pagamentos</h2></div></div>
        <div class="finance-list-views" role="group" aria-label="Exibir registros"><button type="button" data-finance-view="apagar" aria-pressed="true" aria-controls="finance-lancamentos">A pagar</button><button type="button" data-finance-view="pagos" aria-pressed="false" aria-controls="finance-lancamentos">Pagos · Histórico</button><button type="button" data-finance-view="todos" aria-pressed="false" aria-controls="finance-lancamentos">Todos</button></div>
        <p class="list-caption" id="finance-lancamentos-status" role="status">Carregando registros…</p>
        <div class="barra-acoes payment-toolbar">
            <label class="select-all-control"><input type="checkbox" id="finance-selecionar-todas" disabled>Selecionar registros</label><span id="finance-selecionadas" class="muted" aria-live="polite">0 selecionados</span>
            <button type="button" class="btn btn-primary" data-finance-pago="true" disabled>Registrar pagamento</button><button type="button" class="btn btn-secundario" data-finance-pago="false" disabled>Reverter pagamento</button><button type="button" class="btn btn-link" id="finance-limpar-selecao" disabled>Limpar seleção</button>
        </div>
        <p class="muted payment-explainer">Selecione até 200 serviços. Pagamentos e reversões ficam registrados no histórico.</p>
        <div class="table-scroll finance-payments-wrap" role="region" aria-label="Serviços concluídos e pagamentos" tabindex="0"><table class="table responsive-table finance-payments-table">
            <thead><tr><th scope="col"><span class="sr-only">Selecionar</span></th><th scope="col">Atendimento</th><th scope="col">Funcionário</th><th scope="col">Conclusão</th><th scope="col">Valor</th><th scope="col">Pagamento</th><th scope="col"><span class="sr-only">Histórico</span></th></tr></thead><tbody id="finance-lancamentos"><tr><td colspan="7">Carregando…</td></tr></tbody>
        </table></div>
    </section>
</section>
<dialog id="dlg-pagamentos" class="dialog payment-history-dialog" aria-labelledby="titulo-historico-pagamentos"><h2 id="titulo-historico-pagamentos">Histórico do pagamento</h2><p class="muted" id="pagamentos-contexto"></p><div id="eventos-pagamentos" role="status"></div><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="fechar-pagamentos">Fechar</button></div></dialog>
</div>
<section id="maid-finance" class="casa-page maid-finance-page" hidden aria-labelledby="maid-finance-title">
    <h1 class="sr-only" id="maid-finance-title">Meus recebimentos</h1>
    <div class="maid-money-cards" role="group" aria-label="Filtrar seus recebimentos">
        <button type="button" class="maid-money-card maid-money-due" data-maid-payment="unpaid" aria-pressed="true" aria-controls="maid-finance-records"><span class="maid-money-label">A receber<?= icon('finance') ?></span><strong id="maid-due">—</strong><small id="maid-due-count">Carregando seus serviços</small><span class="maid-money-link">Ver pendentes <span aria-hidden="true">↗</span></span></button>
        <button type="button" class="maid-money-card maid-money-paid" data-maid-payment="paid" aria-pressed="false" aria-controls="maid-finance-records"><span class="maid-money-label">Recebido<?= icon('payment-received') ?></span><strong id="maid-paid">—</strong><small id="maid-paid-count">Pagamentos registrados</small><span class="maid-money-link">Ver recebidos <span aria-hidden="true">↗</span></span></button>
    </div>
    <section class="maid-finance-detail" aria-labelledby="maid-finance-list-title">
        <div class="maid-finance-list-heading"><div><h2 id="maid-finance-list-title">Valores a receber</h2></div><button type="button" class="maid-all-payments" data-maid-payment="all" aria-pressed="false" aria-controls="maid-finance-records">Ver todos</button></div>
        <div class="maid-period-cards" role="group" aria-label="Período de conclusão dos serviços"><button type="button" data-maid-finance-period="all" aria-pressed="true">Todo o período</button><button type="button" data-maid-finance-period="month" aria-pressed="false">Este mês</button><button type="button" data-maid-finance-period="7" aria-pressed="false">7 dias</button><button type="button" data-maid-finance-period="custom" aria-pressed="false" aria-haspopup="dialog" aria-controls="maid-period-dialog">Escolher datas</button></div>
        <p class="maid-finance-period-caption" id="maid-finance-caption">Consultando seus recebimentos…</p>
        <div class="maid-finance-notice" id="maid-finance-notice" role="status" hidden><p></p><button type="button" class="btn btn-secundario" id="maid-finance-retry" hidden>Tentar novamente</button></div>
        <div id="maid-finance-records" class="maid-finance-records" aria-busy="true"><div class="maid-finance-loading">Carregando seus serviços…</div></div>
    </section>
    <p class="maid-finance-footnote">Recebido indica o pagamento registrado pela gestão. Os filtros consideram a data de conclusão do serviço.</p>
</section>
<dialog id="maid-period-dialog" class="dialog maid-period-dialog" aria-labelledby="maid-period-title"><form id="maid-finance-period"><h2 id="maid-period-title">Escolher período</h2><p class="muted">Busque pela data em que você concluiu os serviços.</p><div class="maid-period-fields"><label>De<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label></div><p id="maid-period-error" role="status" hidden></p><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="maid-period-cancel">Voltar</button><button type="submit" class="btn btn-primary">Aplicar período</button></div></form></dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc, moeda, dataHora, inicioDoMesISO, hojeISO, animateNumber, employeeCanManage } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-periodo'), tbody = document.getElementById('finance-lancamentos');
    const moreFilters = form.querySelector('.filter-more'), moreFiltersCount = moreFilters.querySelector('.filter-more-count');
    function updateMoreFilters(reveal = false) {
        const count = [...moreFilters.querySelectorAll('select')].filter(field => field.value).length;
        moreFiltersCount.textContent = count ? String(count) : ''; moreFiltersCount.hidden = !count;
        moreFiltersCount.setAttribute('aria-label', `${count} filtro(s) selecionado(s)`);
        if (reveal && count) moreFilters.open = true;
    }
    const master = document.getElementById('finance-selecionar-todas'), dialog = document.getElementById('dlg-pagamentos');
    const aviso = document.getElementById('finance-aviso'), selected = new Set(), nomesAutores = new Map();
    let lancamentos = [], usuarios = [], servicos = [], visao = 'apagar', ocupado = false, loaded = false;
    let aplicado = null, falha = '', consultaVersao = 0, historicoVersao = 0, historicoOrigem = null;
    const cents = l => ['string','number'].includes(typeof l.valor) && String(l.valor).trim() !== '' && Number.isFinite(Number(l.valor)) && Number(l.valor) >= 0 && Number.isSafeInteger(Math.round(Number(l.valor) * 100)) ? Math.round(Number(l.valor) * 100) : null;
    const valorLabel = l => cents(l) === null ? 'Valor não informado' : moeda(cents(l) / 100);
    const pago = l => l.pago === true;
    const paymentRef = l => ({ tipo: l.tipoRegistro === 'demanda' ? 'demanda' : 'limpeza', id: l.registroId || l.id });
    const localRegistro = l => l.tipoRegistro === 'demanda' ? (l.tituloTarefa || 'Tarefa avulsa') : `Quarto ${l.quartoNumero || 'não informado'}`;
    const datasAlteradas = () => !aplicado || form.de.value !== aplicado.de || form.ate.value !== aplicado.ate;
    const bloqueado = () => ocupado || !loaded || datasAlteradas();
    const base = () => lancamentos.filter(l => (!form.camareiraId.value || l.camareiraId === form.camareiraId.value) && (!form.servicoId.value || (l.servicoId || 'limpeza') === form.servicoId.value));
    const visiveis = () => base().filter(l => visao === 'todos' || (visao === 'pagos' ? pago(l) : !pago(l)));
    const selecionaveis = () => visiveis().filter(l => cents(l) !== null);
    const elegiveis = destino => selecionaveis().filter(l => selected.has(l.id) && pago(l) !== destino).map(l => l.id);
    const nomeCamareira = l => nomesAutores.get(l.camareiraId) || l.camareiraNome || 'Sem responsável';
    const dataCurta = iso => iso ? iso.split('-').reverse().join('/') : '—';
    function controles() {
        const locked = bloqueado(), rows = selecionaveis(), total = rows.filter(l => selected.has(l.id)).length;
        master.checked = rows.length > 0 && total === rows.length; master.indeterminate = total > 0 && total < rows.length; master.disabled = locked || !rows.length;
        document.getElementById('finance-selecionadas').textContent = `${total} selecionado(s)`;
        document.querySelectorAll('[data-finance-pago]').forEach(button => button.disabled = locked || !elegiveis(button.dataset.financePago === 'true').length);
        document.getElementById('finance-limpar-selecao').disabled = locked || !total;
        tbody.querySelectorAll('[data-finance-sel]').forEach(el => { el.checked = selected.has(el.dataset.financeSel); el.disabled = locked || !rows.some(l => l.id === el.dataset.financeSel); });
        tbody.querySelectorAll('[data-historico-pagamento]').forEach(el => el.disabled = locked);
        document.querySelectorAll('[data-finance-view]').forEach(button => { button.disabled = locked; button.setAttribute('aria-pressed', String(button.dataset.financeView === visao)); });
        form.querySelectorAll('input,select,button').forEach(el => el.disabled = ocupado); form.setAttribute('aria-busy', String(ocupado));
        const invalidos = loaded ? base().filter(l => cents(l) === null).length : 0;
        const message = falha || (datasAlteradas() ? (loaded ? 'Período alterado. Aplique o período para atualizar os valores e liberar as ações.' : 'Aplique o período para carregar os registros.') : invalidos ? `${invalidos} registro(s) com valor não informado: não entram nos totais e não podem ser selecionados para pagamento.` : '');
        aviso.textContent = ocupado ? 'Atualizando os registros…' : message; aviso.hidden = !ocupado && !message;
        document.querySelector('.finance-overview-page').classList.toggle('finance-is-stale', !loaded || datasAlteradas());
    }
    function renderResumo(rows) {
        const total = { quantidade: rows.length, total: 0, pago: 0, aPagar: 0, pagos: 0 }, grupos = new Map();
        for (const l of rows) {
            const valor = cents(l), key = l.camareiraId || '__sem_responsavel__';
            if (!grupos.has(key)) grupos.set(key, { nome: nomeCamareira(l), quantidade: 0, total: 0, pago: 0, aPagar: 0 });
            const group = grupos.get(key); group.quantidade++; if (pago(l)) total.pagos++;
            if (valor === null) continue;
            group.total += valor; total.total += valor;
            if (pago(l)) { group.pago += valor; total.pago += valor; } else { group.aPagar += valor; total.aPagar += valor; }
        }
        animateNumber('finance-apagar', total.aPagar / 100, { format: 'currency' }); animateNumber('finance-pago', total.pago / 100, { format: 'currency' }); animateNumber('finance-total', total.total / 100, { format: 'currency' });
        document.querySelector('.finance-total-cards').classList.toggle('finance-large-values', total.total >= 1000000);
        animateNumber('finance-quantidade', total.quantidade, { format: 'integer' }); animateNumber('finance-count-apagar', total.quantidade - total.pagos, { format: 'integer' }); animateNumber('finance-count-pagos', total.pagos, { format: 'integer' });
        document.getElementById('resumo').innerHTML = grupos.size ? [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(i => `<tr><td class="cell-title" data-label="Funcionário"><strong>${esc(i.nome)}</strong></td><td data-label="Serviços">${i.quantidade}</td><td data-label="Pago" class="finance-money-paid">${moeda(i.pago / 100)}</td><td data-label="A pagar" class="finance-money-pending"><strong>${moeda(i.aPagar / 100)}</strong></td><td data-label="Total">${moeda(i.total / 100)}</td></tr>`).join('') : '<tr><td colspan="5">Nenhum serviço concluído para estes filtros.</td></tr>';
        document.getElementById('resumo-total').innerHTML = grupos.size ? `<tr><th scope="row">Total do período</th><td data-label="Serviços">${total.quantidade}</td><td data-label="Pago">${moeda(total.pago / 100)}</td><td data-label="A pagar">${moeda(total.aPagar / 100)}</td><td data-label="Total">${moeda(total.total / 100)}</td></tr>` : '';
    }
    function render() {
        const rows = visiveis(); renderResumo(base()); const label = { apagar: 'a pagar', pagos: 'pagos', todos: 'no total' }[visao];
        document.getElementById('finance-lancamentos-status').textContent = `${rows.length} registro(s) ${label}${aplicado ? ` · Conclusão de ${dataCurta(aplicado.de)} até ${dataCurta(aplicado.ate)}` : ''}.`;
        tbody.innerHTML = rows.length ? rows.map(l => `<tr><td class="cell-selection" data-label="Selecionar"><input type="checkbox" data-finance-sel="${esc(l.id)}" ${selected.has(l.id) ? 'checked' : ''} aria-label="Selecionar ${esc(localRegistro(l))}" ${cents(l) === null ? 'title="Valor não informado" disabled' : ''}></td><td class="cell-title" data-label="Atendimento"><strong>${esc(l.tipoRegistro === 'demanda' ? l.tituloTarefa || 'Tarefa avulsa' : l.quartoNumero)}</strong><small class="service-label">${esc(l.servicoNome || 'Limpeza')}</small></td><td data-label="Funcionário">${esc(nomeCamareira(l))}</td><td data-label="Conclusão">${dataHora(l.concluidoEm)}</td><td data-label="Valor">${valorLabel(l)}</td><td data-label="Pagamento"><span class="badge ${pago(l) ? 'st-limpo' : 'st-neutro'}">${pago(l) ? 'Pago' : 'A pagar'}</span>${pago(l) && l.pagoEm ? `<small class="service-label">${dataHora(l.pagoEm)}</small>` : ''}</td><td class="cell-actions"><button type="button" class="btn btn-link" data-historico-pagamento="${esc(l.id)}">Ver histórico</button></td></tr>`).join('') : '<tr><td colspan="7">Nenhum registro nesta visualização.</td></tr>';
        controles();
    }
    function opcoes() {
        const maidValue = form.camareiraId.value, serviceValue = form.servicoId.value;
        const maidLabel = form.camareiraId.selectedOptions[0]?.textContent || 'Conta anterior', serviceLabel = form.servicoId.selectedOptions[0]?.textContent || 'Serviço anterior';
        const maids = new Map(usuarios.filter(u => u.role === 'camareira').map(u => [u.uid, u.nome])), types = new Map(servicos.map(s => [s.id, `${s.nome}${s.ativo ? '' : ' (inativo)'}`]));
        lancamentos.forEach(l => { if (l.camareiraId && !maids.has(l.camareiraId)) maids.set(l.camareiraId, l.camareiraNome || 'Conta anterior'); if (!types.has(l.servicoId || 'limpeza')) types.set(l.servicoId || 'limpeza', l.servicoNome || 'Limpeza'); });
        if (maidValue && !maids.has(maidValue)) maids.set(maidValue, maidLabel);
        if (serviceValue && !types.has(serviceValue)) types.set(serviceValue, serviceLabel);
        form.camareiraId.innerHTML = '<option value="">Todos</option>' + [...maids].map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('');
        form.servicoId.innerHTML = '<option value="">Todos</option>' + [...types].map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('');
        form.camareiraId.value = maids.has(maidValue) ? maidValue : ''; form.servicoId.value = types.has(serviceValue) ? serviceValue : '';
        updateMoreFilters(true);
    }
    async function carregar(periodo) {
        const versao = ++consultaVersao; selected.clear(); loaded = false; falha = ''; controles();
        try {
            const registros = await api.get('/financeiro/lancamentos?' + new URLSearchParams(periodo)); if (versao !== consultaVersao) return;
            lancamentos = registros; aplicado = { ...periodo }; loaded = true; opcoes(); render();
        } catch (e) { if (versao === consultaVersao) { falha = 'Não foi possível atualizar os registros. Aplique o período para tentar novamente.'; controles(); } throw e; }
    }
    document.querySelectorAll('[data-finance-view]').forEach(button => button.addEventListener('click', () => { if (bloqueado()) return; visao = button.dataset.financeView; selected.clear(); render(); }));
    for (const nome of ['camareiraId', 'servicoId']) form.elements.namedItem(nome).addEventListener('change', () => { updateMoreFilters(true); if (ocupado) return; selected.clear(); render(); });
    for (const nome of ['de', 'ate']) form.elements.namedItem(nome).addEventListener('input', () => { selected.clear(); falha = ''; controles(); });
    master.addEventListener('change', () => {
        if (bloqueado()) return controles(); selected.clear(); if (master.checked) selecionaveis().slice(0, 200).forEach(l => selected.add(l.id));
        if (master.checked && selecionaveis().length > 200) toast('Selecionados os primeiros 200 registros.');
        tbody.querySelectorAll('[data-finance-sel]').forEach(el => el.checked = selected.has(el.dataset.financeSel)); controles();
    });
    tbody.addEventListener('change', ev => {
        const box = ev.target.closest('[data-finance-sel]'); if (!box) return;
        if (bloqueado() || !selecionaveis().some(l => l.id === box.dataset.financeSel)) { box.checked = selected.has(box.dataset.financeSel); return; }
        if (box.checked && selected.size >= 200) { box.checked = false; toast('Selecione até 200 serviços por vez.', true); }
        else if (box.checked) selected.add(box.dataset.financeSel); else selected.delete(box.dataset.financeSel); controles();
    });
    document.getElementById('finance-limpar-selecao').addEventListener('click', () => { if (!bloqueado()) { selected.clear(); render(); } });
    document.querySelectorAll('[data-finance-pago]').forEach(button => button.addEventListener('click', async () => {
        if (bloqueado()) return; const destino = button.dataset.financePago === 'true', ids = elegiveis(destino); if (!ids.length) return;
        if (!confirm(`${destino ? 'Registrar' : 'Reverter'} o pagamento de ${ids.length} serviço(s)?`)) return;
        ocupado = true; controles();
        try { const itens = ids.map(id => paymentRef(lancamentos.find(l => l.id === id))); const r = await api.post('/financeiro/pagamentos', { itens, pago: destino }); await carregar(aplicado); toast(`${r.atualizadas} registro(s) atualizado(s).`); }
        catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    }));
    tbody.addEventListener('click', async ev => {
        const button = ev.target.closest('[data-historico-pagamento]'); if (!button || bloqueado() || dialog.open) return;
        const l = lancamentos.find(l => l.id === button.dataset.historicoPagamento); if (!l) return;
        const versao = ++historicoVersao; historicoOrigem = button;
        document.getElementById('pagamentos-contexto').textContent = `${localRegistro(l)} · ${l.servicoNome || 'Limpeza'} · ${valorLabel(l)}`;
        const target = document.getElementById('eventos-pagamentos'); target.textContent = 'Carregando histórico…'; dialog.showModal();
        try { const ref = paymentRef(l); const eventos = await api.get(`/financeiro/registros/${ref.tipo}/${encodeURIComponent(ref.id)}/pagamentos`); if (versao !== historicoVersao || !dialog.open) return; target.innerHTML = eventos.length ? `<ol class="payment-timeline">${eventos.map(e => `<li><strong>${e.pagoNovo ? 'Pagamento registrado' : 'Pagamento revertido'}</strong><span>${dataHora(e.registradoEm)}</span><small title="${esc(e.autorId || '')}">Responsável: ${esc(nomesAutores.get(e.autorId) || 'Conta anterior')}</small></li>`).join('')}</ol>` : '<p class="muted">Nenhuma alteração de pagamento registrada para este serviço.</p>'; }
        catch (e) { if (versao === historicoVersao && dialog.open) target.textContent = e.message; }
    });
    document.getElementById('fechar-pagamentos').addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', () => historicoVersao++);
    dialog.addEventListener('close', () => { historicoVersao++; if (historicoOrigem?.isConnected) historicoOrigem.focus(); });
    form.de.value = inicioDoMesISO(); form.ate.value = hojeISO(); updateMoreFilters(true);
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (ocupado || !form.reportValidity()) return;
        if (form.de.value > form.ate.value) { toast('A data inicial deve ser anterior ou igual à data final.', true); form.de.focus(); return; }
        ocupado = true; controles(); try { await carregar({ de: form.de.value, ate: form.ate.value }); } catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    });
    onReady(async ({ usuario }) => {
        if (!employeeCanManage(usuario, 'financeiro')) return;
        document.getElementById('finance-management').hidden = false;
        document.getElementById('maid-finance').hidden = true;
        if (usuario.uid && usuario.nome) nomesAutores.set(usuario.uid, usuario.nome); ocupado = true; controles();
        const [catalogo, equipe] = await Promise.allSettled([api.get('/servicos'), api.get('/usuarios')]);
        if (catalogo.status === 'fulfilled') servicos = catalogo.value;
        if (equipe.status === 'fulfilled') { usuarios = equipe.value; usuarios.forEach(u => { if (u.uid && u.nome) nomesAutores.set(u.uid, u.nome); }); }
        if (catalogo.status === 'rejected' || equipe.status === 'rejected') toast('Alguns nomes dos filtros não puderam ser carregados.', true);
        try { await carregar({ de: form.de.value, ate: form.ate.value }); } catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    });
</script>

<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, esc, moeda, animateNumber, resetAnimatedNumber, employeeIsManagementView } from '<?= asset('js/app.js') ?>';
    const root = document.getElementById('maid-finance'), list = document.getElementById('maid-finance-records');
    const rangeDialog = document.getElementById('maid-period-dialog'), rangeForm = document.getElementById('maid-finance-period');
    const notice = document.getElementById('maid-finance-notice'), retry = document.getElementById('maid-finance-retry');
    const dateFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'long' });
    const dateTime = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
    const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
    const isoDay = date => { const parts = Object.fromEntries(dayFormat.formatToParts(date).map(part => [part.type, part.value])); return parts.year + '-' + parts.month + '-' + parts.day; };
    const showDate = value => value && Number.isFinite(Date.parse(value)) ? dateTime.format(new Date(value)) : 'Data não informada';
    const shortDate = value => value.slice(8, 10) + '/' + value.slice(5, 7) + '/' + value.slice(0, 4);
    const money = record => ['string','number'].includes(typeof record.valor) && String(record.valor).trim() !== '' && Number.isFinite(Number(record.valor)) && Number(record.valor) >= 0 && Number.isSafeInteger(Math.round(Number(record.valor) * 100)) ? Math.round(Number(record.valor) * 100) : null;
    let ownUid = null, records = [], totals = null, busy = false, loaded = false, inflight = null, currentPeriod = 'all', applied = {}, periodTrigger = null;
    let view = new URLSearchParams(location.search).get('pago') === 'true' ? 'paid' : 'unpaid';
    function setNotice(message = '', canRetry = false) { notice.hidden = !message; notice.querySelector('p').textContent = message; retry.hidden = !canRetry; }
    function controls() {
        root.querySelectorAll('[data-maid-payment]').forEach(button => { button.disabled = !loaded || busy; button.setAttribute('aria-pressed', String(button.dataset.maidPayment === view)); });
        root.querySelectorAll('[data-maid-finance-period]').forEach(button => { button.disabled = busy; button.setAttribute('aria-pressed', String(button.dataset.maidFinancePeriod === currentPeriod)); });
        root.setAttribute('aria-busy', String(busy)); list.setAttribute('aria-busy', String(busy));
        retry.disabled = busy;
    }
    function clearAmounts() { for (const id of ['maid-due', 'maid-paid']) resetAnimatedNumber(id); for (const id of ['maid-due-count', 'maid-paid-count']) document.getElementById(id).textContent = 'Aguardando consulta'; }
    function render() {
        if (!loaded) return controls();
        const pending = records.filter(record => !record.pago), paid = records.filter(record => record.pago);
        const amounts = totals || { aPagar: pending.reduce((sum, record) => sum + (money(record) ?? 0), 0) / 100, pago: paid.reduce((sum, record) => sum + (money(record) ?? 0), 0) / 100, quantidadePendentes: pending.length, quantidadePagos: paid.length };
        animateNumber('maid-due', amounts.aPagar, { format: 'currency' }); animateNumber('maid-paid', amounts.pago, { format: 'currency' });
        document.getElementById('maid-due-count').textContent = amounts.quantidadePendentes + (amounts.quantidadePendentes === 1 ? ' serviço aguardando pagamento' : ' serviços aguardando pagamento');
        document.getElementById('maid-paid-count').textContent = amounts.quantidadePagos + (amounts.quantidadePagos === 1 ? ' serviço com pagamento registrado' : ' serviços com pagamento registrado');
        document.getElementById('maid-finance-list-title').textContent = { unpaid: 'Valores a receber', paid: 'Pagamentos recebidos', all: 'Todos os recebimentos' }[view];
        const visible = records.filter(record => view === 'all' || (view === 'paid' ? record.pago : !record.pago));
        const groups = new Map();
        for (const record of visible) {
            const key = record.concluidoEm && Number.isFinite(Date.parse(record.concluidoEm)) ? isoDay(new Date(record.concluidoEm)) : '';
            if (!groups.has(key)) groups.set(key, []); groups.get(key).push(record);
        }
        list.innerHTML = groups.size ? [...groups].map(([day, rows]) => '<section class="maid-money-day"><h3>' + (day ? esc(dateFormat.format(new Date(day + 'T12:00:00-03:00'))) : 'Conclusão sem data') + '</h3><div>' + rows.map(record => '<article class="maid-payment-record" data-maid-payment-record="' + esc(record.id) + '"><div class="maid-payment-record-main"><span class="maid-payment-room">' + (record.tipoRegistro === 'demanda' ? 'Tarefa avulsa' : 'Quarto ' + esc(record.quartoNumero || 'não informado')) + '</span><h4>' + esc(record.tituloTarefa || record.servicoNome || 'Limpeza') + '</h4><span class="maid-payment-done">Concluído em ' + esc(showDate(record.concluidoEm)) + '</span></div><div class="maid-payment-record-value"><strong>' + (money(record) === null ? 'Valor não informado' : moeda(money(record) / 100)) + '</strong><span class="maid-payment-state ' + (record.pago ? 'is-paid' : 'is-unpaid') + '">' + (record.pago ? 'Recebido' : 'A receber') + '</span></div>' + (record.pago ? '<p class="maid-payment-date">' + (record.pagoEm ? 'Pagamento registrado em ' + esc(showDate(record.pagoEm)) : 'Pagamento registrado pela gestão') + '</p>' : '') + '</article>').join('') + '</div></section>').join('') : '<div class="maid-finance-empty"><?= icon('finance') ?><h3>' + ({ unpaid: 'Nenhum valor pendente por aqui', paid: 'Ainda não há pagamentos registrados', all: 'Nenhum serviço concluído neste período' }[view]) + '</h3><p>' + (currentPeriod === 'all' ? 'Seus serviços concluídos e os pagamentos registrados pela gestão aparecem aqui.' : 'Escolha outro período para consultar seus serviços.') + '</p><a href="/">Voltar ao início</a></div>';
        controls();
    }
    function periodCaption() { return currentPeriod === 'all' ? 'Conclusões de todo o período' : 'Concluídos de ' + shortDate(applied.de) + ' a ' + shortDate(applied.ate); }
    function load() {
        if (!ownUid || document.hidden) return Promise.resolve();
        if (inflight) return inflight;
        busy = true; loaded = false; records = []; totals = null; clearAmounts(); setNotice(); controls();
        list.innerHTML = '<div class="maid-finance-loading">Consultando seus recebimentos…</div>';
        const query = new URLSearchParams({ ...applied, meta: '1' });
        inflight = (async () => {
            try {
                const response = await api.get('/financeiro/lancamentos?' + query);
                if (!response || !Array.isArray(response.itens) || typeof response.truncado !== 'boolean' || response.itens.some(record => record.camareiraId !== ownUid || record.status !== 'concluida')) throw new Error('Não foi possível confirmar seus recebimentos. Tente novamente.');
                records = response.itens;
                if (response.totais && ['aPagar', 'pago', 'quantidadePendentes', 'quantidadePagos'].every(key => Number.isFinite(response.totais[key]) && response.totais[key] >= 0)) totals = response.totais;
                if (response.truncado && !totals) throw new Error('O período tem muitos registros. Escolha um intervalo menor para conferir os valores.');
                loaded = true;
                document.getElementById('maid-finance-caption').textContent = periodCaption() + ' · ' + response.total + (response.total === 1 ? ' serviço concluído' : ' serviços concluídos');
                const notes = [];
                if (response.truncado) notes.push('Os saldos incluem todo o período. A lista mostra os ' + response.limite + ' serviços mais recentes de ' + response.total + '. Escolha um período menor para consultar os demais.');
                const invalid = totals?.quantidadeSemValor ?? records.filter(record => money(record) === null).length;
                if (invalid) notes.push(invalid + ' registro(s) sem valor informado. Peça à gestão para conferir esses serviços.');
                setNotice(notes.join(' ')); render();
            } catch (error) {
                records = []; totals = null; loaded = false; clearAmounts();
                document.getElementById('maid-finance-caption').textContent = 'Seus valores serão exibidos após a consulta.';
                list.innerHTML = '<div class="maid-finance-empty"><h3>Vamos tentar novamente?</h3><p>Não foi possível consultar seus recebimentos agora.</p></div>';
                setNotice(error.message || 'Confira sua conexão e tente novamente.', true);
            } finally { busy = false; inflight = null; controls(); }
        })();
        return inflight;
    }
    function selectPeriod(period, range = null) {
        if (busy) return;
        currentPeriod = period;
        const today = isoDay(new Date());
        applied = period === 'all' ? {} : range || { de: period === 'month' ? today.slice(0, 8) + '01' : isoDay(new Date(Date.now() - 6 * 864e5)), ate: today };
        void load();
    }
    root.querySelectorAll('[data-maid-payment]').forEach(button => button.addEventListener('click', () => { if (!loaded || busy) return; view = button.dataset.maidPayment; render(); }));
    root.querySelectorAll('[data-maid-finance-period]').forEach(button => button.addEventListener('click', () => {
        if (busy) return;
        if (button.dataset.maidFinancePeriod !== 'custom') return selectPeriod(button.dataset.maidFinancePeriod);
        periodTrigger = button; const today = isoDay(new Date()); rangeForm.de.value = applied.de || today.slice(0, 8) + '01'; rangeForm.ate.value = applied.ate || today;
        document.getElementById('maid-period-error').hidden = true; rangeDialog.showModal();
    }));
    rangeForm.addEventListener('submit', event => { event.preventDefault(); if (!rangeForm.reportValidity() || busy) return; if (rangeForm.de.value > rangeForm.ate.value) { const error = document.getElementById('maid-period-error'); error.textContent = 'A data inicial deve vir antes ou ser igual à data final.'; error.hidden = false; rangeForm.de.focus(); return; } const dates = { de: rangeForm.de.value, ate: rangeForm.ate.value }; rangeDialog.close(); selectPeriod('custom', dates); });
    document.getElementById('maid-period-cancel').addEventListener('click', () => rangeDialog.close());
    rangeDialog.addEventListener('close', () => periodTrigger?.focus());
    retry.addEventListener('click', () => void load());
    window.addEventListener('zanotto:resume', event => { if (!event.detail?.initial && ownUid) void load(); });
    onReady(({ usuario }) => { if (usuario.role !== 'camareira' || employeeIsManagementView(usuario)) return; root.hidden = false; ownUid = usuario.uid; return load(); });
</script>
