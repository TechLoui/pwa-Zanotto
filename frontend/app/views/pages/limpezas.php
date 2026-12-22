<section class="casa-page housekeeping-page services-report-page">
    <h1 class="sr-only" data-history-management>Serviços</h1>
    <h1 class="sr-only" data-history-personal hidden>Meu histórico</h1>
    <div class="page-actions report-no-print" data-gestao hidden><div class="report-actions"><button type="button" class="btn btn-secundario" id="produtos-frigobar" aria-haspopup="dialog">Produtos do frigobar</button><button type="button" class="btn btn-secundario" id="exportar-servicos" disabled>Exportar CSV</button><button type="button" class="btn btn-primary" id="imprimir-servicos" aria-haspopup="dialog" disabled>Relatório PDF</button></div></div>
    <details class="card minibar-management report-no-print" id="reposicoes-frigobar" hidden>
        <summary><?= icon('room-service') ?><strong>Reposições de frigobar</strong><span class="count-pill" data-minibar-pending-count role="status">Consultando…</span></summary>
        <div class="minibar-review-list" data-minibar-pending-list></div>
    </details>
    <div class="report-status-cards report-no-print" role="group" aria-label="Filtrar serviços por situação">
        <?php foreach ([['', 'Todos', '', 'services'], ['pendente', 'Pendentes', 'st-sujo', 'pending'], ['em_andamento', 'Em andamento', 'st-andamento', 'progress'], ['concluida', 'Concluídos', 'st-limpo', 'clean'], ['cancelada', 'Cancelados', 'st-neutro', 'services']] as [$status, $label, $class, $icon]): ?>
        <button type="button" class="report-status-card <?= e($class) ?>" data-service-status="<?= e($status) ?>" aria-pressed="<?= $status === '' ? 'true' : 'false' ?>" disabled><span><span><?= e($label) ?></span><strong data-status-total="<?= e($status) ?>">—</strong></span><?= icon($icon) ?></button>
        <?php endforeach; ?>
    </div>
    <div class="maid-history-filters" data-history-personal hidden><span class="maid-history-filter-label">Quando você recebeu o serviço</span><div class="maid-history-periods" role="group" aria-label="Período de solicitação dos serviços"><button type="button" data-history-period="7" aria-pressed="true">7 dias</button><button type="button" data-history-period="month" aria-pressed="false">Este mês</button><button type="button" data-history-period="all" aria-pressed="false">Todo o período</button><button type="button" data-history-period="custom" aria-pressed="false" aria-haspopup="dialog" aria-controls="maid-history-period-dialog">Escolher datas</button></div><span class="maid-history-filter-label">Tipo de cuidado</span><div id="maid-history-types" class="maid-history-types" role="group" aria-label="Tipo de serviço"><button type="button" data-history-service="" aria-pressed="true">Todos</button></div></div>
    <form id="filtros" class="report-filters report-no-print">
        <input type="hidden" name="quartoId"><input type="hidden" name="status">
        <label>Solicitados de<input type="date" name="de"></label><label>Até<input type="date" name="ate"></label>
        <button type="submit" class="btn btn-primary" id="aplicar-filtros-servicos">Aplicar filtros</button>
        <details class="filter-more"><summary>Mais filtros <span class="filter-more-count" hidden></span></summary><div class="filter-more-fields"><label data-gestao hidden>Camareira<select name="camareiraId"><option value="">Todas</option></select></label><label>Tipo de serviço<select name="servicoId"><option value="">Todos</option></select></label></div></details>
    </form>
    <div class="barra-acoes report-no-print" id="contexto-filtro-quarto" hidden><span class="muted" id="descricao-filtro-quarto" role="status"></span><button type="button" class="btn btn-link" id="limpar-filtro-quarto">Limpar filtro de quarto</button></div>
    <p class="list-caption" id="historico-resumo" role="status">Carregando serviços…</p>
    <p class="report-coverage" id="relatorio-aviso" role="status" hidden></p>
    <p class="report-snapshot muted" id="relatorio-contexto"></p>
    <div class="service-report-charts">
        <section class="card report-chart"><h2>Solicitações por dia</h2><p class="muted">No período e nos filtros selecionados.</p><div id="grafico-dias"><p class="muted">Aguardando os dados.</p></div></section>
        <section class="card report-chart"><h2>Serviços por camareira</h2><p class="muted">Registros distribuídos por responsável.</p><div id="grafico-camareiras"><p class="muted">Aguardando os dados.</p></div></section>
    </div>
    <div class="section-heading"><h2 data-history-records-title>Registros de serviços</h2><a class="maid-history-values" href="/financeiro" data-history-personal hidden>Ver meus recebimentos</a></div>
    <div id="maid-history-list" class="maid-history-list" data-history-personal hidden aria-busy="true"></div>
    <div class="cleaning-table-wrap" role="region" aria-label="Registros de serviços" tabindex="0"><table class="table responsive-table cleaning-table service-records-table"><thead><tr><th scope="col">Quarto e serviço</th><th scope="col">Origem</th><th scope="col">Situação</th><th scope="col">Camareira</th><th scope="col">Solicitado em</th><th scope="col">Concluído em</th><th scope="col">Fotos</th><th scope="col" class="report-no-print" data-gestao hidden>Ações</th></tr></thead><tbody id="lista"><tr><td colspan="8">Carregando…</td></tr></tbody></table></div>
</section>
<dialog id="dlg-produtos-frigobar" class="dialog dialog-largo minibar-products-dialog" aria-labelledby="titulo-produtos-frigobar">
    <header class="work-details-heading"><h2 id="titulo-produtos-frigobar">Produtos do frigobar</h2><button type="button" class="work-details-close" data-frigobar-products-close aria-label="Fechar catálogo">×</button></header>
    <button type="button" class="btn btn-primary" data-frigobar-add>Novo produto</button>
    <p data-frigobar-products-feedback role="status" hidden></p>
    <div data-frigobar-products></div>
    <form hidden>
        <h3 data-frigobar-editor-title></h3>
        <label>Nome do produto<input name="nome" maxlength="80" required></label>
        <label>Categoria<select name="categoriaId" required></select></label>
        <label>Foto da biblioteca<select name="fotoId"></select></label>
        <div data-frigobar-photo></div>
        <label class="checkbox-label"><input type="checkbox" name="ativo">Disponível para reposição</label>
        <div class="form-actions"><button type="button" class="btn btn-secundario" data-frigobar-editor-back>Voltar</button><button type="submit" class="btn btn-primary">Salvar produto</button></div>
    </form>
</dialog>
<dialog id="dlg-fotos" class="dialog dialog-largo" aria-labelledby="titulo-fotos-servico"><h2 id="titulo-fotos-servico">Fotos do serviço</h2><div class="galeria" data-galeria></div><div class="dialog-acoes"><button type="button" class="btn btn-secundario" data-fechar>Fechar</button></div></dialog>
<dialog id="maid-history-period-dialog" class="dialog maid-history-period-dialog" aria-labelledby="maid-history-period-title"><form id="maid-history-period-form"><h2 id="maid-history-period-title">Escolher período</h2><p class="muted">Busque pela data em que o serviço foi solicitado.</p><div class="maid-history-date-fields"><label>De<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label></div><p id="maid-history-period-error" role="status" hidden></p><div class="dialog-acoes"><button type="button" class="btn btn-secundario" id="maid-history-period-cancel">Voltar</button><button type="submit" class="btn btn-primary">Aplicar período</button></div></form></dialog>
<script type="module">
    import { api, getServerTimeAnchor } from '<?= asset('js/api.js') ?>';
    import { createServiceTimerController, timerMarkup } from '<?= asset('js/service-timer.js') ?>';
    import { createPendingServiceEditor, canEditPendingService, canEditServiceNotes } from '<?= asset('js/pending-service-editor.js') ?>';
    import { createWorkHelpController, cancellationRequestMarkup } from '<?= asset('js/work-help.js') ?>';
    import { minibarRecordMarkup, mountMinibarManagement } from '<?= asset('js/minibar-management.js') ?>';
    import { mountMinibarProducts } from '<?= asset('js/minibar-products.js') ?>';
    import { onReady, state, toast, esc, badge, STATUS_LIMPEZA, ORIGEM, hojeISO, animateNumber, employeeCanManage } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('filtros'), tbody = document.getElementById('lista');
    const serviceEditor = createPendingServiceEditor({ root: document.querySelector('.services-report-page'), api, allowCancel: true, allowComplete: () => manager, allowEdit: () => canAssign });
    const moreFilters = form.querySelector('.filter-more'), moreFiltersCount = moreFilters.querySelector('.filter-more-count');
    function updateMoreFilters(reveal = false) {
        const count = [...moreFilters.querySelectorAll('select')].filter(field => field.value).length;
        moreFiltersCount.textContent = count ? String(count) : ''; moreFiltersCount.hidden = !count;
        moreFiltersCount.setAttribute('aria-label', `${count} filtro(s) selecionado(s)`);
        if (reveal && count) moreFilters.open = true;
    }
    const pageRoot = document.querySelector('.services-report-page'), personalList = document.getElementById('maid-history-list');
    const reportTimers = createServiceTimerController({ root: pageRoot, getServerTimeAnchor });
    const cards = [...document.querySelectorAll('[data-service-status]')];
    const exportButton = document.getElementById('exportar-servicos'), printButton = document.getElementById('imprimir-servicos');
    const caption = document.getElementById('historico-resumo'), context = document.getElementById('relatorio-contexto'), warning = document.getElementById('relatorio-aviso');
    const roomContext = document.getElementById('contexto-filtro-quarto'), roomDescription = document.getElementById('descricao-filtro-quarto');
    const photosDialog = document.getElementById('dlg-fotos');
    const zone = 'America/Sao_Paulo';
    const timeFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: zone, dateStyle: 'short', timeStyle: 'short' });
    const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' });
    const eventTime = value => value && Number.isFinite(new Date(value).getTime()) ? timeFormat.format(new Date(value)) : '—';
    const serviceId = record => record.servicoId || 'limpeza';
    const serviceName = record => record.servicoNome || 'Limpeza';
    const calendarDate = value => value ? `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : '';
    let manager = false, canAssign = false, canReview = false, canPrintReport = false, ready = false, busy = false, loaded = false, actionBusy = false, version = 0, photosVersion = 0;
    let records = [], visibleRecords = [], users = [], catalog = [], queriedKey = '', productivityReport = null, reportOpenVersion = 0, suspended = false;
    let coverage = { parcial: false, desconhecida: false, limite: 1000 }, appliedCaption = '';
    let personalPeriod = '7', periodTrigger = null;
    const periodDialog = document.getElementById('maid-history-period-dialog'), periodForm = document.getElementById('maid-history-period-form');
    const room = new URLSearchParams(location.search).get('quartoId');
    let invalidRoom = room !== null && !/^[A-Za-z0-9_-]{1,128}$/.test(room);
    form.quartoId.value = room && !invalidRoom ? room : '';
    form.de.value = form.quartoId.value ? '' : hojeISO(-7); form.ate.value = form.quartoId.value ? '' : hojeISO(); updateMoreFilters(true);
    function serverKey() { return JSON.stringify([form.de.value, form.ate.value, manager ? form.camareiraId.value : '', form.quartoId.value]); }
    function controls() {
        form.querySelectorAll('input,select,button').forEach(el => el.disabled = !ready || busy || actionBusy);
        cards.forEach(button => { button.disabled = !loaded || busy || actionBusy; button.setAttribute('aria-pressed', String(button.dataset.serviceStatus === form.status.value)); });
        exportButton.disabled = !loaded || busy || actionBusy || queriedKey !== serverKey();
        printButton.disabled = !manager || !canPrintReport || !ready || suspended;
        document.getElementById('limpar-filtro-quarto').disabled = busy || actionBusy;
        tbody.querySelectorAll('[data-trocar],[data-cancelar],[data-work-review],[data-edit-service]').forEach(el => el.disabled = busy || actionBusy);
        document.querySelector('.report-status-cards').classList.toggle('is-pending', !loaded);
        form.setAttribute('aria-busy', String(busy));
        personalList.setAttribute('aria-busy', String(busy));
        pageRoot.querySelectorAll('[data-history-period]').forEach(button => { button.disabled = !ready || busy || actionBusy; button.setAttribute('aria-pressed', String(button.dataset.historyPeriod === personalPeriod)); });
        pageRoot.querySelectorAll('[data-history-service]').forEach(button => { button.disabled = !loaded || busy || actionBusy; button.setAttribute('aria-pressed', String(button.dataset.historyService === form.servicoId.value)); });
    }
    function roomLabel() {
        roomContext.hidden = !form.quartoId.value && !invalidRoom;
        const number = records.find(record => record.quartoId === form.quartoId.value)?.quartoNumero;
        roomDescription.textContent = invalidRoom ? 'O filtro de quarto deste link é inválido. Remova-o para continuar.' : number ? `Quarto ${number} · somente os serviços desta acomodação.` : 'Somente os serviços do quarto selecionado.';
    }
    function emptyView(message) {
        reportTimers.sync([]);
        tbody.innerHTML = `<tr><td colspan="${manager ? 8 : 7}">${esc(message)}</td></tr>`;
        personalList.innerHTML = `<div class="maid-history-empty"><span><?= icon('history') ?></span><h3>${busy ? 'Consultando seu histórico…' : 'Seu histórico aparece aqui'}</h3><p>${esc(message)}</p>${!busy ? '<button type="button" class="btn btn-secundario" data-history-retry>Tentar novamente</button>' : ''}</div>`;
        for (const id of ['grafico-dias', 'grafico-camareiras']) document.getElementById(id).innerHTML = `<p class="muted">${esc(message)}</p>`;
        context.textContent = ''; warning.hidden = true; caption.textContent = message; controls();
    }
    function updateOptions() {
        const selectedService = form.servicoId.value, selectedUser = form.camareiraId.value;
        const serviceLabel = form.servicoId.selectedOptions[0]?.textContent, userLabel = form.camareiraId.selectedOptions[0]?.textContent;
        const types = new Map(catalog.map(item => [item.id, item.nome]));
        records.forEach(record => { if (!types.has(serviceId(record))) types.set(serviceId(record), serviceName(record)); });
        if (selectedService && !types.has(selectedService)) types.set(selectedService, serviceLabel || 'Serviço anterior');
        form.servicoId.innerHTML = '<option value="">Todos</option>' + [...types].map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
        form.servicoId.value = selectedService;
        document.getElementById('maid-history-types').innerHTML = '<button type="button" data-history-service="" aria-pressed="' + String(!selectedService) + '">Todos</button>' + [...types].map(([id, name]) => `<button type="button" data-history-service="${esc(id)}" aria-pressed="${String(selectedService === id)}">${esc(name)}</button>`).join('');
        if (manager) {
            mountMinibarProducts({ button: document.getElementById('produtos-frigobar'), dialog: document.getElementById('dlg-produtos-frigobar'), api, esc, toast });
            const maids = new Map(users.filter(user => user.role === 'camareira').map(user => [user.uid, user.nome]));
            records.forEach(record => { if (record.camareiraId && !maids.has(record.camareiraId)) maids.set(record.camareiraId, record.camareiraNome || 'Conta anterior'); });
            if (selectedUser && !maids.has(selectedUser)) maids.set(selectedUser, userLabel || 'Conta anterior');
            form.camareiraId.innerHTML = '<option value="">Todas</option>' + [...maids].map(([id, name]) => `<option value="${esc(id)}">${esc(name)}</option>`).join('');
            form.camareiraId.value = selectedUser;
        }
        updateMoreFilters(true);
    }
    function selectedText(name) { return form[name].selectedOptions[0]?.textContent || 'Todos'; }
    function filterCaption() {
        return `Solicitações: ${calendarDate(form.de.value) || 'sem início definido'} a ${calendarDate(form.ate.value) || 'sem fim definido'} · ${manager ? `Camareira: ${selectedText('camareiraId')} · ` : 'Meus serviços · '}Tipo: ${selectedText('servicoId')} · Situação: ${STATUS_LIMPEZA[form.status.value]?.label || 'Todas'}${form.quartoId.value ? ' · Quarto selecionado' : ''}`;
    }
    function bars(id, entries) {
        const max = Math.max(1, ...entries.map(entry => entry[1]));
        document.getElementById(id).innerHTML = entries.length ? `<ol class="report-bars">${entries.map(([label, count]) => `<li><span class="report-bar-label" title="${esc(label)}">${esc(label)}</span><span class="report-bar-track" aria-hidden="true"><span style="width:${count / max * 100}%"></span></span><strong>${count}</strong></li>`).join('')}</ol>` : '<p class="muted">Nenhum serviço para estes filtros.</p>';
    }
    function charts(list) {
        const days = new Map(), maids = new Map();
        for (const record of list) {
            let day = 'Sem data'; const date = new Date(record.solicitadoEm);
            if (record.solicitadoEm && Number.isFinite(date.getTime())) {
                const parts = Object.fromEntries(dayFormat.formatToParts(date).map(part => [part.type, part.value]));
                day = `${parts.year}-${parts.month}-${parts.day}`;
            }
            days.set(day, (days.get(day) || 0) + 1);
            const id = record.camareiraId || '__fila__';
            const item = maids.get(id) || { name: record.camareiraNome || users.find(user => user.uid === id)?.nome || 'Sem responsável', count: 0 };
            item.count++; maids.set(id, item);
        }
        let daily = [...days].sort(([a], [b]) => a.localeCompare(b));
        if (daily.length > 14) daily = [['Dias anteriores', daily.slice(0, -13).reduce((sum, [, count]) => sum + count, 0)], ...daily.slice(-13)];
        bars('grafico-dias', daily.map(([day, count]) => [/^\d{4}-\d{2}-\d{2}$/.test(day) ? calendarDate(day) : day, count]));
        let staff = [...maids.values()].sort((a, b) => b.count - a.count).map(item => [item.name, item.count]);
        if (staff.length > 8) staff = [...staff.slice(0, 7), ['Outras camareiras', staff.slice(7).reduce((sum, [, count]) => sum + count, 0)]];
        bars('grafico-camareiras', staff);
    }
    function render() {
        if (!loaded) return;
        const byType = records.filter(record => !form.servicoId.value || serviceId(record) === form.servicoId.value);
        cards.forEach(button => animateNumber(button.querySelector('[data-status-total]'), button.dataset.serviceStatus ? byType.filter(record => record.status === button.dataset.serviceStatus).length : byType.length));
        visibleRecords = byType.filter(record => !form.status.value || record.status === form.status.value);
        caption.textContent = `${visibleRecords.length} serviço(s) solicitado(s) nos filtros selecionados.`;
        warning.hidden = !coverage.parcial && !coverage.desconhecida;
        warning.textContent = coverage.parcial ? `Relatório parcial: a consulta atingiu o limite de ${coverage.limite} registros do período. Reduza o período para obter todos os serviços. Os gráficos e arquivos também são parciais.` : 'Cobertura não confirmada pelo backend. O relatório contém somente os registros retornados e será identificado como limitado.';
        appliedCaption = filterCaption(); context.textContent = `${state.empresa?.nome || 'Propriedade'} · ${appliedCaption}`;
        roomLabel(); charts(visibleRecords);
        const activeMaids = users.filter(user => user.role === 'camareira' && user.ativo && (user.funcaoOperacional ? user.funcaoOperacional === 'camareira' : !user.tipoFuncionarioId || user.tipoFuncionarioId === 'camareira'));
        tbody.innerHTML = visibleRecords.length ? visibleRecords.map(record => `<tr>
            <td class="cell-title" data-label="Quarto e serviço"><strong>${esc(record.quartoNumero)}</strong><small class="service-label">${esc(serviceName(record))}</small></td>
            <td data-label="Origem">${esc(ORIGEM[record.origem] || record.origem || '—')}</td><td data-label="Situação">${badge(STATUS_LIMPEZA, record.status)}${timerMarkup(record, esc)}${cancellationRequestMarkup(record, esc, { kind: 'limpeza', review: canReview, formatTime: eventTime })}${minibarRecordMarkup(record, esc)}</td>
            <td class="cell-wide" data-label="Camareira">${canAssign && record.status === 'pendente' ? `<select class="report-no-print" data-trocar="${esc(record.id)}" aria-label="Camareira do quarto ${esc(record.quartoNumero)}"><option value="">Na fila (sem camareira)</option>${record.camareiraId && !activeMaids.some(user => user.uid === record.camareiraId) ? `<option value="${esc(record.camareiraId)}" selected disabled>${esc(record.camareiraNome || 'Conta anterior')}</option>` : ''}${activeMaids.map(user => `<option value="${esc(user.uid)}" ${record.camareiraId === user.uid ? 'selected' : ''}>${esc(user.nome)}</option>`).join('')}</select><span class="report-print-only">${esc(record.camareiraNome || 'Sem responsável')}</span>` : esc(record.camareiraNome || 'Sem responsável')}</td>
            <td data-label="Solicitado em">${eventTime(record.solicitadoEm)}</td><td data-label="Concluído em">${eventTime(record.concluidoEm)}</td>
            <td data-label="Fotos">${(record.fotos || []).length ? `<button type="button" class="btn btn-link report-no-print" data-ver-fotos="${esc(record.id)}">${record.fotos.length} foto(s)</button><span class="report-print-only">${record.fotos.length}</span>` : 'Sem fotos'}</td>
            ${manager ? `<td class="cell-actions report-no-print" data-label="Ações">${canEditServiceNotes(record) ? `<button type="button" class="btn btn-link" data-edit-service="${esc(record.id)}">${canAssign && canEditPendingService(record) ? 'Alterar serviço' : 'Editar orientações'}</button>` : ''}${['pendente', 'em_andamento'].includes(record.status) && record.pedidoCancelamento?.status !== 'pendente' ? `<button type="button" class="btn btn-link" data-cancelar="${esc(record.id)}">Cancelar</button>` : record.pedidoCancelamento?.status === 'pendente' ? 'Aguardando análise' : '—'}</td>` : ''}
        </tr>`).join('') : `<tr><td colspan="${manager ? 8 : 7}">Nenhum serviço para estes filtros.</td></tr>`;
        if (!manager) {
            tbody.innerHTML = '';
            personalList.innerHTML = visibleRecords.length ? visibleRecords.map(record => `<article class="maid-history-record" data-history-record="${esc(record.id)}">
                <header><div><span class="maid-history-room-label">QUARTO</span><h3>${esc(record.quartoNumero || 'Não informado')}</h3></div>${badge(STATUS_LIMPEZA, record.status)}</header>
                <div class="maid-history-service"><strong>${esc(serviceName(record))}</strong><span>${esc(ORIGEM[record.origem] || record.origem || 'Atendimento')}</span></div>
                <dl class="maid-history-dates"><div><dt>Solicitado</dt><dd>${eventTime(record.solicitadoEm)}</dd></div>${record.concluidoEm ? `<div><dt>Concluído</dt><dd>${eventTime(record.concluidoEm)}</dd></div>` : record.iniciadoEm ? `<div><dt>Iniciado</dt><dd>${eventTime(record.iniciadoEm)}</dd></div>` : '<div><dt>Próximo passo</dt><dd>Aguardando início</dd></div>'}</dl>
                ${timerMarkup(record, esc)}
                <footer>${(record.fotos || []).length ? `<button type="button" class="maid-history-photo-button" data-ver-fotos="${esc(record.id)}"><?= icon('camera-proof') ?><span>Ver ${record.fotos.length === 1 ? 'foto do serviço' : record.fotos.length + ' fotos'}</span></button>` : '<span class="maid-history-no-photo">Sem fotos registradas</span>'}${['pendente', 'em_andamento'].includes(record.status) ? '<a href="/" class="maid-history-continue">Continuar no início</a>' : ''}</footer>
            </article>`).join('') : '<div class="maid-history-empty"><?= icon('history') ?><h3>Nenhum serviço neste filtro</h3><p>Seus atendimentos aparecem aqui. Você pode escolher outro período ou situação.</p><a href="/">Ver quartos disponíveis</a></div>';
        }
        controls();
        reportTimers.render();
    }
    createWorkHelpController({
        root: pageRoot, api, toast,
        getRecord: (kind, id) => kind === 'limpeza' ? records.find(record => record.id === id) : null,
        isAvailable: () => canReview && loaded && !busy && !actionBusy,
        onBusy: next => { actionBusy = next; controls(); },
        onReviewed: updated => { records = records.map(record => record.id === updated.id ? updated : record); render(); },
    });
    async function carregar() {
        if (!ready || busy) return;
        loaded = false; records = []; visibleRecords = []; roomLabel();
        if (invalidRoom) { emptyView('Remova o filtro de quarto inválido para continuar.'); return; }
        if (!form.reportValidity() || (form.de.value && form.ate.value && form.de.value > form.ate.value)) { emptyView('Confira o período: a data inicial deve ser anterior ou igual à final.'); return; }
        const ticket = ++version, key = serverKey(), query = new URLSearchParams({ meta: '1' });
        for (const name of ['de', 'ate', 'quartoId']) if (form[name].value) query.set(name, form[name].value);
        if (manager && form.camareiraId.value) query.set('camareiraId', form.camareiraId.value);
        busy = true; emptyView('Carregando serviços…');
        try {
            const response = await api.get('/limpezas?' + query), receivedAt = performance.now();
            if (ticket !== version) return;
            const legacy = Array.isArray(response);
            if (!legacy && (!response || !Array.isArray(response.itens) || typeof response.parcial !== 'boolean')) throw new Error('Não foi possível validar os dados do relatório. Tente novamente.');
            records = legacy ? response : response.itens;
            const serverEpochMs = records.map(record => Date.parse(record.servidorAgora || '')).find(Number.isFinite);
            reportTimers.sync(records, { anchor: Number.isFinite(serverEpochMs) ? { serverEpochMs, performanceMs: receivedAt } : getServerTimeAnchor() });
            coverage = { parcial: legacy ? false : response.parcial, desconhecida: legacy, limite: Number(response.limite) || 1000 };
            updateOptions(); queriedKey = key; loaded = true; render();
        } catch (error) { if (ticket === version) { loaded = false; emptyView(error.message); toast(error.message, true); } }
        finally { if (ticket === version) { busy = false; controls(); } }
    }
    function invalidate() { version++; busy = false; loaded = false; visibleRecords = []; records = []; emptyView('Aplique os filtros para consultar o período e a camareira selecionados.'); }
    form.addEventListener('submit', event => { event.preventDefault(); carregar(); });
    form.addEventListener('change', event => { if (['camareiraId', 'servicoId'].includes(event.target.name)) updateMoreFilters(true); event.target.name === 'servicoId' ? render() : invalidate(); });
    cards.forEach(button => button.addEventListener('click', () => { if (!loaded || busy || actionBusy) return; form.status.value = button.dataset.serviceStatus; render(); }));
    document.getElementById('limpar-filtro-quarto').addEventListener('click', () => {
        if (busy || actionBusy) return;
        form.quartoId.value = ''; invalidRoom = false; const url = new URL(location.href); url.searchParams.delete('quartoId'); history.replaceState(null, '', url); roomLabel(); carregar();
    });
    pageRoot.addEventListener('click', event => {
        const serviceButton = event.target.closest('[data-history-service]');
        if (serviceButton && !manager && loaded && !busy) { form.servicoId.value = serviceButton.dataset.historyService; render(); return; }
        if (event.target.closest('[data-history-retry]') && !manager) { void carregar(); return; }
        const button = event.target.closest('[data-history-period]');
        if (!button || manager || !ready || busy) return;
        if (button.dataset.historyPeriod === 'custom') {
            periodTrigger = button; periodForm.de.value = form.de.value || hojeISO().slice(0, 8) + '01'; periodForm.ate.value = form.ate.value || hojeISO();
            document.getElementById('maid-history-period-error').hidden = true; periodDialog.showModal(); return;
        }
        personalPeriod = button.dataset.historyPeriod;
        form.de.value = personalPeriod === 'all' ? '' : personalPeriod === 'month' ? hojeISO().slice(0, 8) + '01' : hojeISO(-6);
        form.ate.value = personalPeriod === 'all' ? '' : hojeISO();
        void carregar();
    });
    periodForm.addEventListener('submit', event => {
        event.preventDefault(); if (!periodForm.reportValidity() || busy) return;
        if (periodForm.de.value > periodForm.ate.value) { const error = document.getElementById('maid-history-period-error'); error.textContent = 'A data inicial deve vir antes ou ser igual à data final.'; error.hidden = false; periodForm.de.focus(); return; }
        personalPeriod = 'custom'; form.de.value = periodForm.de.value; form.ate.value = periodForm.ate.value; periodDialog.close(); void carregar();
    });
    document.getElementById('maid-history-period-cancel').addEventListener('click', () => periodDialog.close());
    periodDialog.addEventListener('close', () => periodTrigger?.focus());
    const current = () => loaded && !busy && !actionBusy && queriedKey === serverKey();
    window.addEventListener('zanotto:resume', event => { suspended = false; controls(); if (!event.detail?.initial && ready && !actionBusy) void carregar(); });
    window.addEventListener('zanotto:suspend', () => { suspended = true; reportOpenVersion++; productivityReport?.suspend(); serviceEditor.close(); controls(); });
    function csvCell(value) {
        let text = String(value ?? ''); if (/^[\s\uFEFF]*[=+\-@]/.test(text) || /^[\t\r\n]/.test(text)) text = "'" + text;
        return `"${text.replaceAll('"', '""')}"`;
    }
    exportButton.addEventListener('click', () => {
        if (!current()) return;
        const qualifier = coverage.parcial ? 'PARCIAL' : coverage.desconhecida ? 'LIMITADO' : '';
        const rows = [[`Relatório de serviços${qualifier ? ' — ' + qualifier : ''}`], ['Propriedade', state.empresa?.nome || ''], ['Filtros', appliedCaption], ['Cobertura', qualifier ? warning.textContent : 'Todos os registros retornados para o período consultado.'], [], ['Quarto', 'Serviço', 'Origem', 'Situação', 'Camareira', 'Solicitado em', 'Concluído em', 'Fotos', 'Observação'], ...visibleRecords.map(record => [record.quartoNumero, serviceName(record), ORIGEM[record.origem] || record.origem, STATUS_LIMPEZA[record.status]?.label || record.status, record.camareiraNome || 'Sem responsável', eventTime(record.solicitadoEm), eventTime(record.concluidoEm), (record.fotos || []).length, record.observacao || ''])];
        const url = URL.createObjectURL(new Blob(['\uFEFF' + rows.map(row => row.map(csvCell).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = `servicos-${hojeISO()}${qualifier ? '-' + qualifier.toLowerCase() : ''}.csv`; link.hidden = true; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
    printButton.addEventListener('click', async () => {
        if (!manager || !canPrintReport || !ready || suspended) return;
        const ticket = ++reportOpenVersion; printButton.disabled = true;
        try {
            if (!productivityReport) {
                const { createProductivityReport } = await import(window.APP_CONFIG.productivityReportModuleUrl);
                if (ticket !== reportOpenVersion || suspended) return;
                productivityReport = createProductivityReport({ api, toast, getUsers: () => users,
                    getDefaults: () => ({ de: form.de.value, ate: form.ate.value, base: 'conclusao', tipo: 'todos', camareiraIds: form.camareiraId.value ? [form.camareiraId.value] : [], servicoId: form.servicoId.value, catalog }),
                    getBrand: () => ({ logoSrc: document.querySelector('[data-brand-logo]')?.src, primaryColor: getComputedStyle(document.documentElement).getPropertyValue('--cor').trim() }),
                });
            }
            if (ticket === reportOpenVersion && !suspended) await productivityReport.open();
        } catch (error) { if (ticket === reportOpenVersion && !suspended) toast(error.message, true); }
        finally { if (ticket === reportOpenVersion) controls(); }
    });
    photosDialog.querySelector('[data-fechar]').addEventListener('click', () => { photosVersion++; photosDialog.close(); });
    photosDialog.addEventListener('cancel', () => { photosVersion++; });
    photosDialog.addEventListener('close', () => { photosVersion++; });
    pageRoot.addEventListener('click', async event => {
        const edit = event.target.closest('[data-edit-service]'), cancel = event.target.closest('[data-cancelar]');
        if (edit || cancel) {
            if (!manager || !current() || suspended) return;
            const record = records.find(item => item.id === (edit?.dataset.editService || cancel?.dataset.cancelar));
            if (!record || edit && !canEditServiceNotes(record)) return;
            actionBusy = true; controls();
            let updated = null;
            try { updated = await serviceEditor.open(record, catalog, { startCancel: Boolean(cancel) }); if (updated) toast(updated.status === 'concluida' ? 'Serviço feito · quarto limpo e valor a receber registrado' : updated.status === 'cancelada' ? 'Serviço cancelado' : 'Serviço atualizado'); }
            catch (error) { toast(error.message, true); }
            finally { actionBusy = false; if (updated) await carregar(); else controls(); }
            return;
        }
        const photo = event.target.closest('[data-ver-fotos]');
        if (photo) {
            const ticket = ++photosVersion;
            photo.disabled = true;
            try {
                const photos = await api.get(`/limpezas/${encodeURIComponent(photo.dataset.verFotos)}/fotos`);
                if (ticket !== photosVersion || !photo.isConnected) return;
                const record = records.find(item => item.id === photo.dataset.verFotos);
                document.getElementById('titulo-fotos-servico').textContent = `Fotos · Quarto ${record?.quartoNumero || ''}`;
                photosDialog.querySelector('[data-galeria]').innerHTML = photos.length ? photos.map(item => /^https?:\/\//.test(item.url) ? `<a href="${esc(item.url)}" target="_blank" rel="noopener"><img src="${esc(item.url)}" alt="Registro do serviço" loading="lazy"><small>${eventTime(item.enviadoEm)}</small></a>` : '').join('') : '<p>Nenhuma foto disponível.</p>';
                photosDialog.showModal();
            } catch (error) { if (ticket === photosVersion) toast(error.message, true); } finally { photo.disabled = false; }
            return;
        }
    });
    tbody.addEventListener('change', async event => {
        const select = event.target.closest('[data-trocar]'); if (!select || !canAssign || actionBusy) return;
        actionBusy = true; select.disabled = true; controls();
        try { await api.post(`/limpezas/${encodeURIComponent(select.dataset.trocar)}/atribuir`, { camareiraId: select.value || null }); toast('Responsável atualizado'); }
        catch (error) { toast(error.message, true); } finally { actionBusy = false; await carregar(); }
    });
    onReady(async ({ usuario }) => {
        manager = employeeCanManage(usuario, 'servicos');
        canAssign = manager && (employeeCanManage(usuario, 'quartos') || employeeCanManage(usuario, 'demandas'));
        canReview = ['gestor', 'super_admin'].includes(usuario.role);
        canPrintReport = employeeCanManage(usuario, 'relatorios'); printButton.hidden = !canPrintReport;
        document.querySelectorAll('[data-gestao]').forEach(el => el.hidden = !manager);
        pageRoot.classList.toggle('maid-history-page', !manager);
        document.querySelectorAll('[data-history-personal]').forEach(el => el.hidden = manager);
        document.querySelectorAll('[data-history-management]').forEach(el => el.hidden = !manager);
        if (!manager) {
            document.querySelector('[data-history-records-title]').textContent = 'Seus atendimentos';
            if (!form.quartoId.value) form.de.value = hojeISO(-6); else personalPeriod = 'all';
            const pending = cards.find(button => button.dataset.serviceStatus === 'pendente');
            if (pending) pending.querySelector('span > span').textContent = 'A iniciar';
        }
        if (manager) {
            void mountMinibarManagement({ panel: document.getElementById('reposicoes-frigobar'), api, esc, toast, eventTime,
                onReviewed(id, reposicaoFrigobar) {
                    records = records.map(record => record.id === id ? { ...record, reposicaoFrigobar } : record);
                    void carregar();
                },
            });
            const lookups = await Promise.allSettled([api.get('/usuarios'), api.get('/servicos')]);
            if (lookups[0].status === 'fulfilled' && Array.isArray(lookups[0].value)) users = lookups[0].value;
            if (lookups[1].status === 'fulfilled' && Array.isArray(lookups[1].value)) catalog = lookups[1].value;
            if (lookups.some(item => item.status === 'rejected')) toast('Algumas opções de filtro não carregaram. Os registros continuam disponíveis.', true);
        }
        ready = true; updateOptions(); roomLabel(); await carregar();
    });
</script>
