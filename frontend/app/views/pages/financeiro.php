<section class="casa-page finance-page finance-overview-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">O VALOR DE CADA CUIDADO</span><h1>Financeiro</h1><p class="muted">Acompanhe os valores da equipe e gerencie os pagamentos por aqui.</p></div></div>
    <form id="form-periodo" class="finance-filters filter-form" method="get">
        <label>Concluídos de<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label>
        <button type="submit" class="btn btn-primary" id="filtrar-financeiro">Aplicar período</button>
        <label>Camareira<select name="camareiraId"><option value="">Todas</option></select></label><label>Serviço<select name="servicoId"><option value="">Todos</option></select></label>
    </form>
    <p id="finance-aviso" class="finance-notice" role="status" hidden></p>
    <div class="finance-total-cards" aria-label="Visão geral do período">
        <button type="button" class="finance-total-card finance-total-pending" data-finance-view="apagar" aria-pressed="true" aria-controls="finance-lancamentos"><span>A pagar</span><strong id="finance-apagar">—</strong><small><span id="finance-count-apagar">—</span> serviço(s) pendente(s) de pagamento</small></button>
        <button type="button" class="finance-total-card finance-total-paid" data-finance-view="pagos" aria-pressed="false" aria-controls="finance-lancamentos"><span>Pagos</span><strong id="finance-pago">—</strong><small><span id="finance-count-pagos">—</span> serviço(s) com pagamento registrado</small></button>
        <button type="button" class="finance-total-card finance-total-all" data-finance-view="todos" aria-pressed="false" aria-controls="finance-lancamentos"><span>Todos · Total</span><strong id="finance-total">—</strong><small><span id="finance-quantidade">—</span> serviço(s) concluído(s) no período</small></button>
    </div>
    <section class="finance-team-section" aria-labelledby="titulo-resumo-camareiras">
        <div class="section-heading"><div><h2 id="titulo-resumo-camareiras">Visão por camareira</h2><p class="muted">Valores pagos e a pagar, considerando o período e os filtros acima.</p></div></div>
        <div class="table-scroll finance-team-wrap" role="region" aria-label="Valores por camareira" tabindex="0"><table class="table responsive-table finance-team-table"><thead><tr><th scope="col">Camareira</th><th scope="col">Serviços</th><th scope="col">Pago</th><th scope="col">A pagar</th><th scope="col">Total</th></tr></thead><tbody id="resumo"><tr><td colspan="5">Carregando…</td></tr></tbody><tfoot id="resumo-total"></tfoot></table></div>
    </section>
    <section id="pagamentos" class="finance-records-section" aria-labelledby="titulo-pagamentos">
        <div class="section-heading"><div><h2 id="titulo-pagamentos">Detalhes dos pagamentos</h2><p class="muted">Registre, reverta ou consulte o histórico de cada serviço concluído.</p></div></div>
        <div class="finance-list-views" role="group" aria-label="Exibir registros"><button type="button" data-finance-view="apagar" aria-pressed="true" aria-controls="finance-lancamentos">A pagar</button><button type="button" data-finance-view="pagos" aria-pressed="false" aria-controls="finance-lancamentos">Pagos · Histórico</button><button type="button" data-finance-view="todos" aria-pressed="false" aria-controls="finance-lancamentos">Todos</button></div>
        <p class="list-caption" id="finance-lancamentos-status" role="status">Carregando registros…</p>
        <div class="barra-acoes payment-toolbar">
            <label class="select-all-control"><input type="checkbox" id="finance-selecionar-todas" disabled>Selecionar registros</label><span id="finance-selecionadas" class="muted" aria-live="polite">0 selecionados</span>
            <button type="button" class="btn btn-primary" data-finance-pago="true" disabled>Registrar pagamento</button><button type="button" class="btn btn-secundario" data-finance-pago="false" disabled>Reverter pagamento</button><button type="button" class="btn btn-link" id="finance-limpar-selecao" disabled>Limpar seleção</button>
        </div>
        <p class="muted payment-explainer">Selecione até 200 serviços. Pagamentos e reversões ficam registrados no histórico.</p>
        <div class="table-scroll finance-payments-wrap" role="region" aria-label="Serviços concluídos e pagamentos" tabindex="0"><table class="table responsive-table finance-payments-table">
            <thead><tr><th scope="col"><span class="sr-only">Selecionar</span></th><th scope="col">Quarto e serviço</th><th scope="col">Camareira</th><th scope="col">Conclusão</th><th scope="col">Valor</th><th scope="col">Pagamento</th><th scope="col"><span class="sr-only">Histórico</span></th></tr></thead><tbody id="finance-lancamentos"><tr><td colspan="7">Carregando…</td></tr></tbody>
        </table></div>
    </section>
</section>
<dialog id="dlg-pagamentos" class="dialog payment-history-dialog" aria-labelledby="titulo-historico-pagamentos"><h2 id="titulo-historico-pagamentos">Histórico do pagamento</h2><p class="muted" id="pagamentos-contexto"></p><div id="eventos-pagamentos" role="status"></div><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="fechar-pagamentos">Fechar</button></div></dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc, moeda, dataHora, inicioDoMesISO, hojeISO, animateNumber } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-periodo'), tbody = document.getElementById('finance-lancamentos');
    const master = document.getElementById('finance-selecionar-todas'), dialog = document.getElementById('dlg-pagamentos');
    const aviso = document.getElementById('finance-aviso'), selected = new Set(), nomesAutores = new Map();
    let lancamentos = [], usuarios = [], servicos = [], visao = 'apagar', ocupado = false, loaded = false;
    let aplicado = null, falha = '', consultaVersao = 0, historicoVersao = 0, historicoOrigem = null;
    const cents = l => l.valor != null && Number.isFinite(Number(l.valor)) && Number(l.valor) >= 0 ? Math.round(Number(l.valor) * 100) : null;
    const valorLabel = l => cents(l) === null ? 'Valor não informado' : moeda(cents(l) / 100);
    const pago = l => l.pago === true;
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
        document.getElementById('resumo').innerHTML = grupos.size ? [...grupos.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(i => `<tr><td class="cell-title" data-label="Camareira"><strong>${esc(i.nome)}</strong></td><td data-label="Serviços">${i.quantidade}</td><td data-label="Pago" class="finance-money-paid">${moeda(i.pago / 100)}</td><td data-label="A pagar" class="finance-money-pending"><strong>${moeda(i.aPagar / 100)}</strong></td><td data-label="Total">${moeda(i.total / 100)}</td></tr>`).join('') : '<tr><td colspan="5">Nenhum serviço concluído para estes filtros.</td></tr>';
        document.getElementById('resumo-total').innerHTML = grupos.size ? `<tr><th scope="row">Total do período</th><td data-label="Serviços">${total.quantidade}</td><td data-label="Pago">${moeda(total.pago / 100)}</td><td data-label="A pagar">${moeda(total.aPagar / 100)}</td><td data-label="Total">${moeda(total.total / 100)}</td></tr>` : '';
    }
    function render() {
        const rows = visiveis(); renderResumo(base()); const label = { apagar: 'a pagar', pagos: 'pagos', todos: 'no total' }[visao];
        document.getElementById('finance-lancamentos-status').textContent = `${rows.length} registro(s) ${label}${aplicado ? ` · Conclusão de ${dataCurta(aplicado.de)} até ${dataCurta(aplicado.ate)}` : ''}.`;
        tbody.innerHTML = rows.length ? rows.map(l => `<tr><td class="cell-selection" data-label="Selecionar"><input type="checkbox" data-finance-sel="${esc(l.id)}" ${selected.has(l.id) ? 'checked' : ''} aria-label="Selecionar ${esc(l.servicoNome || 'Limpeza')} do quarto ${esc(l.quartoNumero)}" ${cents(l) === null ? 'title="Valor não informado" disabled' : ''}></td><td class="cell-title" data-label="Quarto e serviço"><strong>${esc(l.quartoNumero)}</strong><small class="service-label">${esc(l.servicoNome || 'Limpeza')}</small></td><td data-label="Camareira">${esc(nomeCamareira(l))}</td><td data-label="Conclusão">${dataHora(l.concluidoEm)}</td><td data-label="Valor">${valorLabel(l)}</td><td data-label="Pagamento"><span class="badge ${pago(l) ? 'st-limpo' : 'st-neutro'}">${pago(l) ? 'Pago' : 'A pagar'}</span>${pago(l) && l.pagoEm ? `<small class="service-label">${dataHora(l.pagoEm)}</small>` : ''}</td><td class="cell-actions"><button type="button" class="btn btn-link" data-historico-pagamento="${esc(l.id)}">Ver histórico</button></td></tr>`).join('') : '<tr><td colspan="7">Nenhum registro nesta visualização.</td></tr>';
        controles();
    }
    function opcoes() {
        const maidValue = form.camareiraId.value, serviceValue = form.servicoId.value;
        const maidLabel = form.camareiraId.selectedOptions[0]?.textContent || 'Conta anterior', serviceLabel = form.servicoId.selectedOptions[0]?.textContent || 'Serviço anterior';
        const maids = new Map(usuarios.filter(u => u.role === 'camareira').map(u => [u.uid, u.nome])), types = new Map(servicos.map(s => [s.id, `${s.nome}${s.ativo ? '' : ' (inativo)'}`]));
        lancamentos.forEach(l => { if (l.camareiraId && !maids.has(l.camareiraId)) maids.set(l.camareiraId, l.camareiraNome || 'Conta anterior'); if (!types.has(l.servicoId || 'limpeza')) types.set(l.servicoId || 'limpeza', l.servicoNome || 'Limpeza'); });
        if (maidValue && !maids.has(maidValue)) maids.set(maidValue, maidLabel);
        if (serviceValue && !types.has(serviceValue)) types.set(serviceValue, serviceLabel);
        form.camareiraId.innerHTML = '<option value="">Todas</option>' + [...maids].map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('');
        form.servicoId.innerHTML = '<option value="">Todos</option>' + [...types].map(([id, nome]) => `<option value="${esc(id)}">${esc(nome)}</option>`).join('');
        form.camareiraId.value = maids.has(maidValue) ? maidValue : ''; form.servicoId.value = types.has(serviceValue) ? serviceValue : '';
    }
    async function carregar(periodo) {
        const versao = ++consultaVersao; selected.clear(); loaded = false; falha = ''; controles();
        try {
            const registros = await api.get('/financeiro/lancamentos?' + new URLSearchParams(periodo)); if (versao !== consultaVersao) return;
            lancamentos = registros; aplicado = { ...periodo }; loaded = true; opcoes(); render();
        } catch (e) { if (versao === consultaVersao) { falha = 'Não foi possível atualizar os registros. Aplique o período para tentar novamente.'; controles(); } throw e; }
    }
    document.querySelectorAll('[data-finance-view]').forEach(button => button.addEventListener('click', () => { if (bloqueado()) return; visao = button.dataset.financeView; selected.clear(); render(); }));
    for (const nome of ['camareiraId', 'servicoId']) form.elements.namedItem(nome).addEventListener('change', () => { if (ocupado) return; selected.clear(); render(); });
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
        try { const r = await api.post('/limpezas/pagamento', { ids, pago: destino }); await carregar(aplicado); toast(`${r.atualizadas} registro(s) atualizado(s).`); }
        catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    }));
    tbody.addEventListener('click', async ev => {
        const button = ev.target.closest('[data-historico-pagamento]'); if (!button || bloqueado() || dialog.open) return;
        const l = lancamentos.find(l => l.id === button.dataset.historicoPagamento); if (!l) return;
        const versao = ++historicoVersao; historicoOrigem = button;
        document.getElementById('pagamentos-contexto').textContent = `${l.servicoNome || 'Limpeza'} · Quarto ${l.quartoNumero} · ${valorLabel(l)}`;
        const target = document.getElementById('eventos-pagamentos'); target.textContent = 'Carregando histórico…'; dialog.showModal();
        try { const eventos = await api.get(`/limpezas/${encodeURIComponent(l.id)}/pagamentos`); if (versao !== historicoVersao || !dialog.open) return; target.innerHTML = eventos.length ? `<ol class="payment-timeline">${eventos.map(e => `<li><strong>${e.pagoNovo ? 'Pagamento registrado' : 'Pagamento revertido'}</strong><span>${dataHora(e.registradoEm)}</span><small title="${esc(e.autorId || '')}">Responsável: ${esc(nomesAutores.get(e.autorId) || 'Conta anterior')}</small></li>`).join('')}</ol>` : '<p class="muted">Nenhuma alteração de pagamento registrada para este serviço.</p>'; }
        catch (e) { if (versao === historicoVersao && dialog.open) target.textContent = e.message; }
    });
    document.getElementById('fechar-pagamentos').addEventListener('click', () => dialog.close());
    dialog.addEventListener('cancel', () => historicoVersao++);
    dialog.addEventListener('close', () => { historicoVersao++; if (historicoOrigem?.isConnected) historicoOrigem.focus(); });
    form.de.value = inicioDoMesISO(); form.ate.value = hojeISO();
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (ocupado || !form.reportValidity()) return;
        if (form.de.value > form.ate.value) { toast('A data inicial deve ser anterior ou igual à data final.', true); form.de.focus(); return; }
        ocupado = true; controles(); try { await carregar({ de: form.de.value, ate: form.ate.value }); } catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    });
    onReady(async ({ usuario }) => {
        if (!['gestor', 'super_admin'].includes(usuario.role)) { location.replace('/'); return; }
        if (usuario.uid && usuario.nome) nomesAutores.set(usuario.uid, usuario.nome); ocupado = true; controles();
        const [catalogo, equipe] = await Promise.allSettled([api.get('/servicos'), api.get('/usuarios')]);
        if (catalogo.status === 'fulfilled') servicos = catalogo.value;
        if (equipe.status === 'fulfilled') { usuarios = equipe.value; usuarios.forEach(u => { if (u.uid && u.nome) nomesAutores.set(u.uid, u.nome); }); }
        if (catalogo.status === 'rejected' || equipe.status === 'rejected') toast('Alguns nomes dos filtros não puderam ser carregados.', true);
        try { await carregar({ de: form.de.value, ate: form.ate.value }); } catch (e) { toast(e.message, true); } finally { ocupado = false; controles(); }
    });
</script>
