<!-- Visão da camareira -->
<section id="view-camareira" class="casa-page casa-dashboard" hidden>
    <h1 class="sr-only">Meu dia</h1>
    <nav class="maid-shortcuts" aria-label="Acessos rápidos"><a href="/quartos" data-requires-rooms><?= icon('rooms') ?><span>Ver quartos</span><span class="maid-link-arrow" aria-hidden="true"></span></a><a href="/demandas"><?= icon('demands') ?><span>Minhas demandas</span><span class="maid-link-arrow" aria-hidden="true"></span></a><a href="/servico-de-quarto" data-requires-room-service><?= icon('room-service') ?><span>Pedidos dos hóspedes</span><span class="maid-link-arrow" aria-hidden="true"></span></a></nav>
    <section id="meus-servicos" class="maid-own-services" aria-labelledby="titulo-meus-servicos"><div class="section-heading"><div><h2 id="titulo-meus-servicos">Meus serviços <span class="count-pill" id="qtd-pendentes">—</span></h2></div><a class="text-link" href="/servicos">Ver histórico</a></div>
    <p class="maid-home-feedback" id="maid-home-feedback" role="status" hidden></p>
    <div id="lista-tarefas" class="lista-tarefas" aria-busy="true"><p class="muted">Buscando seus serviços…</p></div>
    </section>
    <section class="employee-home-demands" id="employee-home-demands" aria-labelledby="employee-home-demands-title"><div class="section-heading"><h2 id="employee-home-demands-title">Minha fila <span class="count-pill" id="employee-home-demands-count">—</span></h2><a class="text-link" href="/demandas">Ver todas</a></div><div id="employee-home-demands-list" class="employee-home-demands-list"><p class="muted">Buscando suas demandas…</p></div></section>
    <section class="maid-home-finance" aria-labelledby="maid-finance-heading"><div class="section-heading"><div><h2 id="maid-finance-heading">Meus valores</h2><p class="muted">Serviços concluídos neste mês</p></div><a class="text-link" href="/financeiro">Ver detalhes</a></div><div class="cards-resumo maid-own-summary"><a class="resumo maid-money-due" href="/financeiro?pago=false"><?= icon('finance', 'summary-context-art') ?><small>A receber no mês</small><strong id="ganhos-mes">—</strong><span>Acompanhar valores <span class="maid-link-arrow" aria-hidden="true"></span></span></a><a class="resumo maid-money-paid" href="/financeiro?pago=true"><?= icon('payment-received', 'summary-context-art') ?><small>Recebido no mês</small><strong id="recebido-mes">—</strong><span>Ver recebimentos <span class="maid-link-arrow" aria-hidden="true"></span></span></a></div></section>
    <section class="maid-map-section" data-requires-rooms aria-labelledby="maid-map-title"><div class="section-heading"><div><h2 id="maid-map-title">Quartos da casa</h2></div><div id="home-maid-refresh"></div></div><div id="maid-room-map"></div></section>
    <section class="room-service-staff-section" data-requires-room-service id="home-room-service-requests" aria-labelledby="home-room-service-title"><div class="section-heading"><div><h2 id="home-room-service-title">Pedidos dos hóspedes</h2></div></div><div id="home-room-service-root"></div></section>
</section>

<!-- Visão do gestor -->
<section id="view-gestor" class="casa-page casa-dashboard" hidden>
    <h1 class="sr-only">Visão geral</h1>
    <div class="page-actions"><button type="button" class="btn btn-outline" id="btn-atualizar" disabled>Atualizar</button></div>

    <div class="operation-kpis casa-summary" aria-label="Resumo dos quartos">
        <div class="kpi kpi-featured"><span class="kpi-label">Quartos da casa<span class="kpi-icon"><?= icon('rooms') ?></span></span><strong id="kpi-total">—</strong><small>Na propriedade</small></div>
        <div class="kpi kpi-clean"><span class="kpi-label">Limpo<span class="kpi-icon"><?= icon('clean') ?></span></span><strong id="kpi-limpos">—</strong><small>Prontos para receber</small></div>
        <div class="kpi kpi-progress"><span class="kpi-label">Limpando<span class="kpi-icon"><?= icon('progress') ?></span></span><strong id="kpi-andamento">—</strong><small>Cuidados em andamento</small></div>
        <div class="kpi kpi-dirty"><span class="kpi-label">Sujo<span class="kpi-icon"><?= icon('pending') ?></span></span><strong id="kpi-sujos">—</strong><small>Aguardando cuidado</small></div>
    </div>

    <div class="dashboard-layout">
    <div class="dashboard-primary">
    <section class="dashboard-panel room-map-panel" aria-labelledby="titulo-mapa">
    <div class="section-heading rooms-heading"><div><h2 id="titulo-mapa">Mapa de quartos</h2></div><a class="text-link" href="/quartos">Gerenciar</a></div>
    <div class="rooms-toolbar">
        <div class="room-filters" role="group" aria-label="Filtrar quartos por situação"><button type="button" data-room-filter="" aria-pressed="true">Todos</button><button type="button" data-room-filter="limpo" aria-pressed="false"><span class="status-dot st-limpo"></span>Limpo</button><button type="button" data-room-filter="em_limpeza" aria-pressed="false"><span class="status-dot st-andamento"></span>Limpando</button><button type="button" data-room-filter="sujo" aria-pressed="false"><span class="status-dot st-sujo"></span>Sujo</button><button type="button" class="room-service-filter" data-room-filter="servico_quarto" aria-pressed="false"><?= icon('room-service') ?>Serviço de quarto<span class="room-service-filter-count" id="home-room-service-count">0</span></button></div>
        <label class="room-search"><span class="sr-only">Buscar quarto ou categoria</span><input type="search" id="buscar-quarto" placeholder="Buscar quarto ou categoria" autocomplete="off"></label>
    </div>
    <div id="grade-quartos" class="grade-quartos"><p class="muted">Carregando…</p></div>
    <p class="dashboard-freshness" id="painel-atualizado" role="status"></p>
    </section>
    </div>

    <aside class="dashboard-aside" aria-label="Resumo da operação">
    <section class="dashboard-panel distribution-panel" aria-labelledby="titulo-distribuicao">
        <div class="section-heading"><h2 id="titulo-distribuicao">Situação dos quartos</h2><img class="topic-illustration" src="<?= asset('img/icons-modern/overview.webp') ?>" width="36" height="36" alt="" aria-hidden="true"></div>
        <div class="room-distribution" id="room-distribution" role="img" aria-label="Aguardando dados da distribuição dos quartos">
            <div class="distribution-ring" aria-hidden="true"><div class="distribution-center"><strong id="distribution-percent">—</strong><span>limpo</span></div></div>
        </div>
        <dl class="distribution-key">
            <div class="st-limpo"><dt><span class="status-dot st-limpo"></span>Limpo</dt><dd id="distribution-clean">—</dd></div>
            <div class="st-andamento"><dt><span class="status-dot st-andamento"></span>Limpando</dt><dd id="distribution-progress">—</dd></div>
            <div class="st-sujo"><dt><span class="status-dot st-sujo"></span>Sujo</dt><dd id="distribution-dirty">—</dd></div>
        </dl>
    </section>

    <section class="operation-team dashboard-panel" id="equipe-responsavel" aria-labelledby="titulo-equipe-responsavel">
        <div class="section-heading"><h2 id="titulo-equipe-responsavel">Responsáveis pelas demandas</h2><img class="topic-illustration" src="<?= asset('img/icons-modern/team.webp') ?>" width="36" height="36" alt="" aria-hidden="true"></div>
        <p class="muted" id="resumo-responsaveis">Carregando demandas…</p>
        <div class="table-scroll"><table class="table responsive-table team-table">
            <thead><tr><th scope="col">Camareira</th><th scope="col">Aguardando início</th><th scope="col">Limpando</th></tr></thead>
            <tbody id="lista-responsaveis"><tr><td colspan="3">Carregando…</td></tr></tbody>
        </table></div>
        <a class="text-link panel-link" href="/usuarios">Ver equipe</a>
    </section>
    <section class="dashboard-panel active-cleanings-panel" aria-labelledby="titulo-limpezas-abertas">
        <div class="section-heading"><h2 id="titulo-limpezas-abertas">Serviços em aberto</h2><span class="count-pill" id="dashboard-ativas-count">—</span></div>
        <div id="dashboard-ativas" class="active-cleanings-list"><p class="muted">Carregando limpezas…</p></div>
        <a class="text-link panel-link" href="/servicos">Ver serviços</a>
    </section>
    </aside>
    </div>
</section>

<dialog id="dlg-room-service" class="dialog service-request-dialog" aria-labelledby="room-service-title">
    <h2 id="room-service-title">Solicitar serviço</h2><p class="muted">Quarto <strong id="room-service-name"></strong></p>
    <form id="form-room-service" method="post" action="/">
        <input type="hidden" name="quartoId">
        <fieldset class="service-picker" id="room-service-picker" disabled><legend>Serviço</legend><div data-service-options></div><p data-service-empty role="status">Carregando serviços…</p></fieldset>
        <p class="muted" id="room-service-description" role="status"></p>
        <fieldset class="maid-assignee-picker" id="room-service-assignee"><legend>Destino do serviço</legend><div data-assignee-control></div></fieldset>
        <label>Observação (opcional)<input name="observacao" maxlength="300" placeholder="Orientação para a equipe"></label>
        <p class="erro" id="room-service-error" role="alert" hidden></p>
        <div class="form-actions"><button class="btn btn-primary" type="submit" disabled>Solicitar serviço</button><button class="btn btn-secundario" type="button" data-close-room-dialog>Cancelar</button></div>
    </form>
</dialog>
<dialog id="dlg-room-active" class="dialog service-request-dialog" aria-labelledby="room-active-title">
    <h2 id="room-active-title">Serviço do quarto</h2><div id="room-active-content"></div>
    <div class="form-actions"><button type="button" class="btn btn-primary" id="room-manage-service" disabled>Gerenciar serviço</button><button type="button" class="btn btn-secundario" data-close-room-dialog>Fechar</button></div>
</dialog>

<script type="module">
    import { api, getServerTimeAnchor } from '<?= asset('js/api.js') ?>';
    import { createOperationRefresh } from '<?= asset('js/operation-live.js') ?>';
    import { createServicePicker } from '<?= asset('js/service-picker.js') ?>';
    import { createPendingServiceEditor } from '<?= asset('js/pending-service-editor.js') ?>';
    import { createMaidAssigneePicker } from '<?= asset('js/maid-assignee-picker.js') ?>';
    import { createMaidRoomMap } from '<?= asset('js/maid-rooms.js') ?>';
    import { roomWorkClasses, roomWorkMarkup, roomWaitServerNow, sortRoomsByWaiting, roomCheckinMarkup, roomConditionsMarkup, roomCleaningRestriction } from '<?= asset('js/room-wait.js') ?>';
    import { createRoomServiceIndex, roomServiceRequest, prioritizeRoomServices, roomServiceMarkup } from '<?= asset('js/room-service-priority.js') ?>';
    import { createServiceTimerController, timerMarkup, formatDuration } from '<?= asset('js/service-timer.js') ?>';
    import { onReady, state, toast, esc, badge, moeda, dataHora, STATUS_QUARTO, STATUS_LIMPEZA, ORIGEM, inicioDoMesISO, hojeISO, animateNumber, getRoomServiceFeed, employeePermissions, employeeIsManagementView, employeeCanManage } from '<?= asset('js/app.js') ?>';
    import { tirarFoto } from <?= json_encode(asset('js/camera.js'), JSON_UNESCAPED_SLASHES) ?>;
    import { createWorkHelpController, workHelpMarkup, cancellationRequestMarkup } from '<?= asset('js/work-help.js') ?>';

    // =================== Camareira ===================
    let minFotos = 0;
    let ocupada = false; // não recarrega a lista enquanto a câmera/envio está em uso
    let roomServiceStaff = null;
    let maidRoomMap = null;
    let tarefasCamareira = new Map(), carregandoCamareira = null;
    let versaoCamareira = 0, precisaSincronizarCamareira = false;
    const serviceTimers = createServiceTimerController({ root: document.getElementById('lista-tarefas'), getServerTimeAnchor, onChange: atualizarFinalizacao });

    function atualizarFinalizacao() {
        document.querySelectorAll('#lista-tarefas [data-acao="iniciar"],#lista-tarefas [data-foto],#lista-tarefas [data-remover],#lista-tarefas [data-work-help],#lista-tarefas [data-work-select]').forEach(button => { button.disabled = ocupada || ((button.dataset.acao === 'iniciar' || button.hasAttribute('data-work-select')) && !employeePermissions(state.usuario).quartos); });
        document.querySelectorAll('#lista-tarefas [data-acao="concluir"]').forEach(button => {
            const task = tarefasCamareira.get(button.dataset.id), clock = serviceTimers.state(task);
            const falta = Math.max(0, minFotos - (task?.fotos || []).length);
            const currentStep = falta ? 1 : 2;
            button.closest('.tarefa')?.querySelectorAll('.maid-task-steps li').forEach((step, index) => { step.classList.toggle('is-done', index < currentStep); step.classList.toggle('is-current', index === currentStep); if (index === currentStep) step.setAttribute('aria-current', 'step'); else step.removeAttribute('aria-current'); });
            button.disabled = ocupada || !clock.synchronized || !clock.canConclude || falta > 0;
            const label = !clock.synchronized ? 'Sincronizando tempo…' : !clock.valid ? 'Horário de início indisponível' : falta ? `Envie ${falta === 1 ? 'mais 1 foto' : `mais ${falta} fotos`} para finalizar` : clock.remainingMs > 0 ? `Aguarde ${formatDuration(Math.ceil(clock.remainingMs / 1000) * 1000)}` : 'Finalizar serviço';
            if (button.textContent.trim() !== label) button.textContent = label;
        });
    }

    function blocoFotos(t) {
        const qtd = (t.fotos || []).length;
        const falta = Math.max(0, minFotos - qtd);
        return `
            ${timerMarkup(t, esc)}
            <div class="fotos" data-fotos="${esc(t.id)}">
                <div class="maid-photo-heading"><strong>Fotos do serviço</strong><span>${qtd}${minFotos ? ` / ${minFotos} obrigatória${minFotos === 1 ? '' : 's'}` : ` foto${qtd === 1 ? '' : 's'}`}</span></div>
                <div class="fotos-thumbs"></div>
                <button type="button" class="btn btn-secundario btn-grande" data-foto="${esc(t.id)}" data-quarto="${esc(t.quartoNumero)}">
                    ${qtd ? 'Adicionar outra foto' : 'Tirar foto do serviço'}
                </button>
                <small class="muted">${falta ? 'Fotografe o cuidado realizado para concluir.' : 'Fotos enviadas. Confira antes de finalizar.'}</small>
            </div>
            <button class="btn btn-sucesso btn-grande" data-acao="concluir" data-id="${esc(t.id)}" disabled>
                ${falta ? 'Envie as fotos para finalizar' : 'Finalizar serviço'}
            </button>${workHelpMarkup(t, esc, 'limpeza')}`;
    }

    async function carregarMiniaturas(t) {
        if (!(t.fotos || []).length) return;
        const fotos = await api.get(`/limpezas/${t.id}/fotos`);
        const box = document.querySelector(`[data-fotos="${CSS.escape(t.id)}"] .fotos-thumbs`);
        if (!box) return;
        box.innerHTML = fotos.map(f => `
            <div class="thumb"><img src="${esc(f.url)}" alt="Foto enviada do serviço no quarto ${esc(t.quartoNumero)}" loading="lazy">
            <button type="button" class="thumb-remover" data-remover="${esc(f.id)}" data-limpeza="${esc(t.id)}" aria-label="Apagar foto"><span aria-hidden="true"></span></button></div>`).join('');
    }

    async function carregarCamareira({ forcar = false } = {}) {
        if (carregandoCamareira) return carregandoCamareira.then(() => {
            if (precisaSincronizarCamareira && !document.hidden && (forcar || !ocupada)) return carregarCamareira({ forcar });
        });
        if (ocupada && !forcar) return;
        const versao = versaoCamareira;
        carregandoCamareira = (async () => {
        const policy = employeePermissions(state.usuario), currentRoomWork = [state.atendimentoAtual?.execucao,state.atendimentoAtual?.trabalho].some(pointer => pointer?.tipo === 'limpeza');
        const [taskResponse, resumo, regras, quartos, demandas] = await Promise.all([
            policy.quartos || currentRoomWork ? api.get('/limpezas/ativas').then(records => ({ records, receivedAt: performance.now() })) : Promise.resolve({ records: [], receivedAt: performance.now() }),
            api.get(`/financeiro/resumo?de=${inicioDoMesISO()}&ate=${hojeISO()}`),
            api.get('/limpezas/regras'),
            policy.quartos ? api.get('/quartos') : Promise.resolve([]),
            api.get('/demandas'),
        ]);
        if (versao !== versaoCamareira || document.hidden) { precisaSincronizarCamareira = true; return; }
        precisaSincronizarCamareira = false;
        const tarefas = taskResponse.records;
        document.getElementById('maid-home-feedback').hidden = true;
        tarefasCamareira = new Map(tarefas.map(task => [task.id, task]));
        maidRoomMap?.setRooms(quartos);
        minFotos = regras.minFotosConclusao || 0;
        document.getElementById('meus-servicos').hidden = !policy.quartos && !tarefas.length;
        renderFilaPessoal(demandas);
        animateNumber('qtd-pendentes', tarefas.length, { format: 'integer' });
        animateNumber('ganhos-mes', resumo.totais.aPagar, { format: 'currency', decimals: 2 });
        animateNumber('recebido-mes', resumo.totais.pago, { format: 'currency', decimals: 2 });

        const el = document.getElementById('lista-tarefas');
        el.innerHTML = tarefas.length ? tarefas.map(t => `
            <article class="card tarefa" data-my-cleaning-id="${esc(t.id)}" ${!policy.quartos && t.status === 'pendente' ? 'data-work-restriction="Seu tipo de acesso mudou. Use Ajuda para revisar esta demanda antes de iniciar."' : ''} tabindex="-1">
                <div class="maid-task-heading"><img src="/assets/img/icons-modern/${(t.servicoId || 'limpeza') === 'limpeza' ? 'housekeeping' : t.servicoId === 'arrumacao' ? 'arrumacao' : 'services'}.webp" width="44" height="44" alt="" aria-hidden="true"><div><h3 class="maid-task-service-name">${esc(t.servicoNome || 'Limpeza')}</h3><p class="maid-task-room"><span>Quarto</span> <strong>${esc(t.quartoNumero)}</strong></p></div></div>
                <div class="maid-task-meta">${t.status === 'pendente' ? '<span class="badge st-neutro">Aguardando início</span>' : badge(STATUS_LIMPEZA, t.status)}<span>${t.origem === 'hospede' ? 'Pedido do hóspede' : 'Cuidado da casa'}</span></div>
                <ol class="maid-task-steps" aria-label="Etapas do serviço"><li class="${t.status === 'pendente' ? 'is-current' : 'is-done'}"><span>1</span>Iniciar</li><li class="${t.status === 'em_andamento' ? 'is-current' : ''}"><span>2</span>Fotografar</li><li><span>3</span>Finalizar</li></ol>
                ${t.observacao ? `<p class="obs">${esc(t.observacao)}</p>` : ''}
                ${t.status === 'pendente'
                    ? `<p class="maid-task-hint">O quarto está sob sua responsabilidade. Confira os detalhes antes de começar.</p><button type="button" class="btn btn-primary btn-grande" data-work-select data-work-kind="limpeza" data-work-id="${esc(t.id)}" ${!policy.quartos ? 'disabled' : ''}>Ver detalhes</button><button type="button" data-acao="iniciar" data-id="${esc(t.id)}" ${!policy.quartos ? 'disabled' : ''} hidden>Iniciar serviço</button>`
                    : blocoFotos(t)}
            </article>`).join('')
            : '<div class="maid-task-empty"><img src="/assets/img/icons-modern/clean.webp" width="48" height="48" alt="" aria-hidden="true"><div><strong>Tudo em dia por aqui</strong><p>Assuma um quarto disponível ou um pedido dos hóspedes para começar.</p></div><a class="btn btn-secundario" href="#maid-map-title">Escolher quarto</a></div>';
        el.setAttribute('aria-busy', 'false');
        const serverEpochMs = tarefas.map(task => Date.parse(task.servidorAgora || '')).find(Number.isFinite);
        serviceTimers.sync(tarefas, { anchor: Number.isFinite(serverEpochMs) ? { serverEpochMs, performanceMs: taskResponse.receivedAt } : getServerTimeAnchor() });
        window.dispatchEvent(new CustomEvent('zanotto:work-updated', { detail: { kind: 'limpeza', records: tarefas } }));
        tarefas.filter(t => t.status === 'em_andamento').forEach(t => carregarMiniaturas(t).catch(() => {}));
        })().catch(error => { if (versao !== versaoCamareira || document.hidden) { precisaSincronizarCamareira = true; return; } serviceTimers.suspend(); const feedback = document.getElementById('maid-home-feedback'); feedback.textContent = 'Não foi possível atualizar seus serviços. Confira a conexão; seus dados serão sincronizados ao reconectar.'; feedback.hidden = false; document.getElementById('lista-tarefas').setAttribute('aria-busy', 'false'); throw error; }).finally(() => { carregandoCamareira = null; });
        return carregandoCamareira;
    }

    function renderFilaPessoal(records) {
        const own = (Array.isArray(records) ? records : []).filter(record => record.camareiraId === state.usuario.uid && ['pendente','em_andamento'].includes(record.status)).sort((a,b) => String(a.solicitadoEm || '').localeCompare(String(b.solicitadoEm || '')));
        animateNumber('employee-home-demands-count',own.length,{format:'integer'});
        const list = document.getElementById('employee-home-demands-list');
        list.innerHTML = own.length ? own.slice(0,3).map(record => `<article class="employee-home-demand" data-demand-id="${esc(record.id)}"><div><span class="employee-home-demand-kind">${record.tipo === 'avulsa' ? 'Tarefa avulsa' : esc(record.areaNome || 'Área adicional')}</span><h3>${esc(record.titulo)}</h3>${record.local ? `<p>${esc(record.local)}</p>` : ''}<span class="badge ${record.status === 'em_andamento' ? 'st-andamento' : 'st-neutro'}">${record.status === 'em_andamento' ? 'Em execução' : 'Na sua fila'}</span></div>${record.status === 'pendente' ? `<button type="button" class="btn btn-primary" data-work-select data-work-kind="demanda" data-work-id="${esc(record.id)}">Ver detalhes</button>` : '<a class="btn btn-secundario" href="/demandas">Continuar</a>'}</article>`).join('') : '<div class="maid-task-empty"><img src="/assets/img/icons-modern/clean.webp" width="42" height="42" alt=""><div><strong>Sua fila está em dia</strong><p>As tarefas direcionadas para você aparecem aqui.</p></div></div>';
        window.dispatchEvent(new CustomEvent('zanotto:work-updated',{detail:{kind:'demanda',records:own}}));
    }

    const lista = document.getElementById('lista-tarefas');
    window.addEventListener('zanotto:suspend', () => { versaoCamareira++; precisaSincronizarCamareira = true; serviceTimers.suspend(); });
    lista.addEventListener('click', async (ev) => {
        if (ocupada) return;
        const foto = ev.target.closest('[data-foto]');
        if (foto) {
            ocupada = true;
            maidRoomMap?.setBusy(true);
            atualizarFinalizacao();
            try {
                const blob = await tirarFoto({ legenda: `${state.empresa?.nome || ''} · Quarto ${foto.dataset.quarto}` });
                if (blob) {
                    toast('Enviando foto…');
                    await api.post(`/limpezas/${foto.dataset.foto}/fotos`, blob);
                    toast('Foto enviada');
                }
            } catch (e) { toast(e.message, true); }
            ocupada = false;
            maidRoomMap?.setBusy(false);
            await carregarCamareira({ forcar: true }).catch(e => toast(e.message, true));
            atualizarFinalizacao();
            return;
        }

        const rem = ev.target.closest('[data-remover]');
        if (rem) {
            if (!confirm('Apagar esta foto?')) return;
            ocupada = true; maidRoomMap?.setBusy(true);
            atualizarFinalizacao();
            try {
                await api.del(`/limpezas/${rem.dataset.limpeza}/fotos/${rem.dataset.remover}`);
                await carregarCamareira({ forcar: true });
            } catch (e) { toast(e.message, true); }
            finally { ocupada = false; maidRoomMap?.setBusy(false); atualizarFinalizacao(); }
            return;
        }

        const btn = ev.target.closest('[data-acao]');
        if (!btn || btn.disabled) return;
        if (btn.dataset.acao === 'concluir') {
            const task = tarefasCamareira.get(btn.dataset.id), clock = serviceTimers.state(task);
            if (!clock.synchronized || !clock.canConclude || (task?.fotos || []).length < minFotos) { atualizarFinalizacao(); return; }
        }
        if (btn.dataset.acao === 'concluir' && !document.body.classList.contains('has-active-work') && !confirm('Confirmar que o serviço foi finalizado?')) return;
        ocupada = true; maidRoomMap?.setBusy(true);
        atualizarFinalizacao();
        btn.disabled = true;
        try {
            await api.post(`/limpezas/${btn.dataset.id}/${btn.dataset.acao}`, {});
            if (btn.dataset.acao === 'concluir') toast('Serviço finalizado!');
            await carregarCamareira({ forcar: true });
        } catch (e) { toast(e.message, true); await carregarCamareira({ forcar: true }).catch(() => {}); }
        finally { ocupada = false; maidRoomMap?.setBusy(false); atualizarFinalizacao(); }
    });

    // =================== Gestor ===================
    let quartosAtuais = [];
    let limpezasAtuais = {};
    let limpezasGestor = [];
    createWorkHelpController({
        api, toast,
        getRecord: (kind, id) => kind === 'limpeza' ? tarefasCamareira.get(id) || limpezasGestor.find(record => record.id === id) : null,
        isAvailable: record => !ocupada && (state.usuario?.role !== 'camareira' || record.camareiraId === state.usuario.uid),
        onBusy: next => { ocupada = next; maidRoomMap?.setBusy(next); atualizarFinalizacao(); document.querySelectorAll('#dashboard-ativas [data-work-review]').forEach(button => { button.disabled = next; }); },
        onRequested: updated => {
            tarefasCamareira.set(updated.id, updated);
            const card = lista.querySelector(`[data-my-cleaning-id="${CSS.escape(updated.id)}"]`);
            const help = card?.querySelector('.work-help');
            if (help) help.outerHTML = workHelpMarkup(updated, esc, 'limpeza');
            window.dispatchEvent(new CustomEvent('zanotto:work-updated', { detail: { kind: 'limpeza', records: [...tarefasCamareira.values()] } }));
        },
        onReviewed: async () => { await carregarGestor().catch(() => toast('Pedido analisado. Atualize a página para conferir o serviço.', true)); },
    });
    let filtroQuarto = '';
    let roomServiceIndex = createRoomServiceIndex([]);
    const canRequestRoom = () => employeeCanManage(state.usuario, 'quartos') || employeeCanManage(state.usuario, 'demandas');
    const canEditRoomService = () => canRequestRoom() || employeeCanManage(state.usuario, 'solicitacoes');
    const canManageRoomService = () => canEditRoomService() || employeeCanManage(state.usuario, 'servicos');
    let servicosRapidos = null, carregandoServicos = null, enviandoServico = false;
    let versaoDialogo = 0;
    const pedidoRapido = document.getElementById('form-room-service');
    const seletorRapido = createServicePicker(document.getElementById('room-service-picker'));
    const responsavelRapido = createMaidAssigneePicker(document.getElementById('room-service-assignee'), { api, contextKey: () => state.usuario?.uid && (state.empresa?.id || state.usuario?.empresaId) ? `${state.usuario.uid}|${state.empresa?.id || state.usuario.empresaId}` : '' });
    const pedidoDialogo = document.getElementById('dlg-room-service');
    const ativoDialogo = document.getElementById('dlg-room-active');
    const manageRoomButton = document.getElementById('room-manage-service');
    let activeRoomRecord = null, roomServiceManager = null, managingRoomService = false;
    const ROOM_ART = <?= json_encode(['limpo' => asset('img/icons-modern/clean.webp'), 'em_limpeza' => asset('img/icons-modern/progress.webp'), 'sujo' => asset('img/icons-modern/pending.webp')], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
    const categoriaCurta = value => String(value || '').replace(/\s*\|\s*Pousada Casa Zanotto\s*$/i, '').replace(/\s*\|\s*/g, ' · ');
    function identidadeQuarto(q) {
        const completo = String(q.numero ?? q.nome ?? '').trim() || 'Quarto';
        const final = completo.match(/\(\s*(\d+)\s*\)\s*$/);
        const numerico = Boolean(final) || /^\d+[A-Za-z]?$/.test(completo);
        const titulo = final ? final[1] : completo;
        const normalizar = value => categoriaCurta(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
        let categoria = categoriaCurta(q.tipo || q.nome || (final ? completo.replace(/\s*\(\s*\d+\s*\)\s*$/, '') : ''));
        if (!numerico && normalizar(categoria) === normalizar(completo)) categoria = '';
        return { completo, titulo, categoria, numerico };
    }
    function cardQuarto(q, extra = '') {
        const st = STATUS_QUARTO[q.statusLimpeza] || {};
        const nome = identidadeQuarto(q);
        const request = roomServiceRequest(q, roomServiceIndex);
        const category = nome.categoria ? `<small class="room-category" title="${esc(q.tipo || q.nome || nome.completo)}">${esc(nome.categoria)}</small>` : '';
        const identity = `<strong class="${nome.numerico ? 'room-title-number' : 'room-title-name'}" title="${esc(nome.completo)}">${esc(nome.titulo)}</strong>`;
        const header = request
            ? `<div class="room-request-room"><div class="room-request-identity"><span>Quarto</span>${identity}${category}</div>${badge(STATUS_QUARTO, q.statusLimpeza)}</div>`
            : `<span class="room-card-top"><span class="room-prefix">QUARTO</span><img class="room-status-art" src="${esc(ROOM_ART[q.statusLimpeza] || ROOM_ART.sujo)}" width="26" height="26" alt="" aria-hidden="true"></span>${identity}${category}${badge(STATUS_QUARTO, q.statusLimpeza)}`;
        return `<div class="quarto ${st.classe || ''}${roomWorkClasses(limpezasAtuais[q.id] || q.limpezaAtiva)}${request ? ' has-room-service' : ''}${request && request.status !== 'em_atendimento' ? ' has-room-service-pending' : ''}" data-room-card-id="${esc(q.id)}" role="group" aria-label="Quarto ${esc(nome.completo)}${request ? ', com serviço de quarto' : ''}">
            ${header}
            ${roomConditionsMarkup(q, roomWaitServerNow(getServerTimeAnchor()))}
            ${roomCheckinMarkup(q, esc, roomWaitServerNow(getServerTimeAnchor()))}
            ${roomServiceMarkup(q, roomServiceIndex, esc)}
            ${roomWorkMarkup(limpezasAtuais[q.id] || q.limpezaAtiva, esc, { restricted: Boolean(roomCleaningRestriction(q)) })}
            ${extra}
        </div>`;
    }

    function renderQuartos() {
        const busca = document.getElementById('buscar-quarto').value.trim().toLocaleLowerCase('pt-BR');
        const quartos = prioritizeRoomServices(sortRoomsByWaiting(quartosAtuais.filter(q => (!filtroQuarto || (filtroQuarto === 'servico_quarto' ? Boolean(roomServiceRequest(q, roomServiceIndex)) : q.statusLimpeza === filtroQuarto))
            && `${q.numero} ${q.tipo || ''} ${q.nome || ''}`.toLocaleLowerCase('pt-BR').includes(busca)), roomWaitServerNow(getServerTimeAnchor())), roomServiceIndex);
        document.getElementById('home-room-service-count').textContent = quartosAtuais.filter(q => roomServiceRequest(q, roomServiceIndex)).length;
        document.getElementById('grade-quartos').innerHTML = quartos.length
            ? quartos.map(q => {
                const l = limpezasAtuais[q.id];
                const ativo = Boolean(l || q.limpezaAtivaId);
                const request = roomServiceRequest(q, roomServiceIndex);
                const actionAllowed = request && !ativo ? employeeCanManage(state.usuario, 'servico_quarto') : ativo ? canManageRoomService() : canRequestRoom() && !roomCleaningRestriction(q);
                const acoes = !actionAllowed ? '' : request && !ativo ? '<div class="room-quick-actions"><a class="room-quick-primary" href="/servico-de-quarto">Ver pedido</a></div>' : `<div class="room-quick-actions"><button type="button" class="room-quick-primary" data-room-action="${ativo ? 'active' : 'request'}" data-room-id="${esc(q.id)}" aria-label="${ativo ? 'Ver serviço' : 'Solicitar serviço'} do quarto ${esc(q.numero)}">${ativo ? 'Ver serviço' : 'Solicitar'}</button></div>`;
                return cardQuarto(q, acoes);
            }).join('')
            : `<div class="empty-state"><strong>${quartosAtuais.length ? 'Nenhum quarto encontrado' : 'Sua operação começa aqui'}</strong><p>${quartosAtuais.length ? 'Experimente outro número ou filtro.' : 'Os quartos importados aparecerão aqui.'}</p></div>`;
    }
    function mostrarDistribuicao(quartos) {
        const total = quartos.length;
        const limpos = quartos.filter(q => q.statusLimpeza === 'limpo').length;
        const andamento = quartos.filter(q => q.statusLimpeza === 'em_limpeza').length;
        const sujos = quartos.filter(q => q.statusLimpeza === 'sujo').length;
        const desconhecidos = total - limpos - andamento - sujos;
        const chart = document.getElementById('room-distribution');
        const percentual = valor => total ? valor / total * 100 : 0;
        chart.style.setProperty('--clean-end', `${percentual(limpos)}%`);
        chart.style.setProperty('--progress-end', `${percentual(limpos + andamento)}%`);
        chart.style.setProperty('--dirty-end', `${percentual(limpos + andamento + sujos)}%`);
        chart.setAttribute('aria-label', `${total} quartos: ${limpos} limpos, ${andamento} limpando, ${sujos} sujos${desconhecidos ? `, ${desconhecidos} sem situação informada` : ''}.`);
        animateNumber('distribution-percent', Math.round(percentual(limpos)), { format: 'percent' });
        animateNumber('distribution-clean', limpos, { format: 'integer' });
        animateNumber('distribution-progress', andamento, { format: 'integer' });
        animateNumber('distribution-dirty', sujos, { format: 'integer' });
    }
    document.getElementById('buscar-quarto').addEventListener('input', renderQuartos);
    document.querySelectorAll('[data-room-filter]').forEach(btn => btn.addEventListener('click', () => {
        filtroQuarto = btn.dataset.roomFilter;
        document.querySelectorAll('[data-room-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === btn)));
        renderQuartos();
    }));

    function descricaoRapida() {
        document.getElementById('room-service-description').textContent = servicosRapidos?.find(s => s.id === seletorRapido.value)?.descricao || '';
    }
    function carregarServicosRapidos() {
        if (servicosRapidos) return Promise.resolve(servicosRapidos);
        if (!carregandoServicos) carregandoServicos = api.get('/servicos').then(lista => {
            servicosRapidos = lista.filter(s => s.ativo); return servicosRapidos;
        }).finally(() => { carregandoServicos = null; });
        return carregandoServicos;
    }
    async function abrirPedidoRapido(quarto) {
        if (!canRequestRoom()) return;
        const ticket = ++versaoDialogo;
        pedidoRapido.reset(); pedidoRapido.quartoId.value = quarto.id;
        seletorRapido.disabled = true; seletorRapido.setServices([]);
        document.querySelector('#room-service-picker [data-service-empty]').textContent = 'Carregando serviços…';
        pedidoRapido.querySelector('[type=submit]').disabled = true;
        document.getElementById('room-service-error').hidden = true;
        document.getElementById('room-service-description').textContent = '';
        document.getElementById('room-service-name').textContent = quarto.numero;
        pedidoDialogo.showModal();
        try {
            const [lista] = await Promise.all([carregarServicosRapidos(), responsavelRapido.load({ reset: true })]);
            if (ticket !== versaoDialogo || !pedidoDialogo.open) return;
            seletorRapido.setServices(lista, { selectedId: lista.some(s => s.id === 'limpeza') ? 'limpeza' : '' });
            seletorRapido.disabled = !lista.length;
            document.querySelector('#room-service-picker [data-service-empty]').textContent = 'Nenhum serviço disponível.';
            pedidoRapido.querySelector('[type=submit]').disabled = !lista.length || !responsavelRapido.ready;
            if (!lista.length) document.getElementById('room-service-description').innerHTML = employeeCanManage(state.usuario, 'configuracoes') ? 'Nenhum serviço disponível. <a href="/configuracoes/servicos">Gerenciar catálogo</a>.' : 'Nenhum serviço disponível.';
            else descricaoRapida();
        } catch (e) {
            if (ticket !== versaoDialogo || !pedidoDialogo.open) return;
            document.querySelector('#room-service-picker [data-service-empty]').textContent = 'Não foi possível carregar os serviços.';
            const erro = document.getElementById('room-service-error'); erro.textContent = e.message; erro.hidden = false;
        }
    }
    document.getElementById('room-service-picker').addEventListener('change', descricaoRapida);
    document.getElementById('room-service-assignee').addEventListener('assigneestate', () => { pedidoRapido.querySelector('[type=submit]').disabled = enviandoServico || !servicosRapidos?.length || seletorRapido.disabled || !responsavelRapido.ready; });
    pedidoDialogo.addEventListener('close', () => { versaoDialogo++; responsavelRapido.close(); });
    window.addEventListener('zanotto:suspend', () => { if (!enviandoServico && pedidoDialogo.open) pedidoDialogo.close(); });
    pedidoDialogo.addEventListener('cancel', ev => { if (enviandoServico) ev.preventDefault(); });
    pedidoRapido.addEventListener('submit', async ev => {
        ev.preventDefault(); if (!canRequestRoom() || enviandoServico || pedidoRapido.querySelector('[type=submit]').disabled || !responsavelRapido.ready || !pedidoRapido.reportValidity() || !seletorRapido.value) return;
        const body = { quartoId: pedidoRapido.quartoId.value, servicoId: seletorRapido.value, observacao: pedidoRapido.observacao.value.trim() };
        if (responsavelRapido.value) body.camareiraId = responsavelRapido.value;
        enviandoServico = true; pedidoRapido.setAttribute('aria-busy', 'true');
        seletorRapido.disabled = true;
        responsavelRapido.disabled = true;
        pedidoRapido.querySelectorAll('input,select,button').forEach(el => el.disabled = true);
        const erro = document.getElementById('room-service-error'); erro.hidden = true;
        try {
            const resposta = await api.post('/limpezas', body);
            responsavelRapido.invalidate();
            pedidoDialogo.close();
            toast(resposta.criada === false ? 'Já existe um serviço solicitado para este quarto.' : 'Serviço solicitado');
            await carregarGestor().catch(() => toast('Serviço registrado. Atualize o painel para conferir.'));
        } catch (e) { erro.textContent = e.message; erro.hidden = false; }
        finally {
            enviandoServico = false; pedidoRapido.removeAttribute('aria-busy');
            pedidoRapido.querySelectorAll('input,select,button').forEach(el => el.disabled = false);
            seletorRapido.disabled = false;
            responsavelRapido.disabled = false;
        }
    });
    async function abrirServicoAtivo(quarto) {
        if (!canManageRoomService() || managingRoomService) return;
        let servico = limpezasAtuais[quarto.id];
        const ticket = ++versaoDialogo;
        activeRoomRecord = null; manageRoomButton.disabled = true;
        document.getElementById('room-active-title').textContent = `Quarto ${quarto.numero}`;
        document.getElementById('room-active-content').textContent = 'Carregando atendimento…';
        ativoDialogo.showModal();
        try {
            if (!servico) {
                const lista = await api.get('/limpezas/ativas');
                limpezasAtuais = Object.fromEntries(lista.map(l => [l.quartoId, l])); servico = limpezasAtuais[quarto.id];
            }
            if (ticket !== versaoDialogo || !ativoDialogo.open) return;
            activeRoomRecord = servico || null;
            manageRoomButton.disabled = !servico || !['pendente', 'em_andamento'].includes(servico.status);
            document.getElementById('room-active-content').innerHTML = servico
                ? `<div class="room-active-summary"><h3>${esc(servico.servicoNome || 'Limpeza')}</h3>${badge(STATUS_LIMPEZA, servico.status)}<dl><div><dt>Responsável</dt><dd>${esc(servico.camareiraNome || 'Aguardando equipe')}</dd></div><div><dt>Solicitado em</dt><dd>${dataHora(servico.solicitadoEm)}</dd></div></dl>${servico.observacao ? `<p class="room-active-note">${esc(servico.observacao)}</p>` : ''}</div>`
                : '<p class="muted">Não há mais um serviço ativo neste quarto. Você pode consultar o histórico.</p>';
        } catch (e) { if (ticket === versaoDialogo && ativoDialogo.open) document.getElementById('room-active-content').textContent = e.message; }
    }
    ativoDialogo.addEventListener('close', () => { versaoDialogo++; });
    manageRoomButton.addEventListener('click', async () => {
        if (!activeRoomRecord || !ativoDialogo.open || managingRoomService || !canManageRoomService()) return;
        const record = activeRoomRecord, ticket = versaoDialogo;
        managingRoomService = true; manageRoomButton.disabled = true;
        try {
            const catalog = await carregarServicosRapidos();
            if (ticket !== versaoDialogo || !ativoDialogo.open) return;
            if (!roomServiceManager) roomServiceManager = createPendingServiceEditor({ root: document.getElementById('view-gestor'), api,
                allowCancel: true, allowComplete: true, allowEdit: canEditRoomService(), allowTeam: canRequestRoom(), ownId: state.usuario.uid,
                getAssignees: canEditRoomService() ? async () => (await api.get('/limpezas/responsaveis')).itens : undefined });
            ativoDialogo.close();
            const updated = await roomServiceManager.open(record, catalog);
            if (updated) { responsavelRapido.invalidate(); toast(updated.status === 'concluida' ? 'Serviço feito · quarto limpo e valor a receber registrado' : updated.status === 'cancelada' ? 'Solicitação cancelada' : 'Serviço atualizado'); await carregarGestor(); }
        } catch (error) { toast(error.message || 'Não foi possível gerenciar este serviço.', true); }
        finally { managingRoomService = false; manageRoomButton.disabled = !activeRoomRecord; }
    });
    window.addEventListener('zanotto:suspend', () => { roomServiceManager?.close(); if (ativoDialogo.open) ativoDialogo.close(); });
    document.querySelectorAll('[data-close-room-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
    document.getElementById('grade-quartos').addEventListener('click', ev => {
        const button = ev.target.closest('[data-room-action]'); if (!button || enviandoServico) return;
        const quarto = quartosAtuais.find(q => q.id === button.dataset.roomId); if (!quarto) return;
        if (button.dataset.roomAction === 'active' || quarto.limpezaAtivaId || limpezasAtuais[quarto.id]) void abrirServicoAtivo(quarto);
        else void abrirPedidoRapido(quarto);
    });

    let leituraGestor = null;
    function carregarGestor() {
        if (leituraGestor) return leituraGestor;
        leituraGestor = lerPainelGestor().finally(() => { leituraGestor = null; window.dispatchEvent(new Event('zanotto:operation-idle')); });
        return leituraGestor;
    }
    async function lerPainelGestor() {
        const [quartos, ativas] = await Promise.all([
            api.get('/quartos'), api.get('/limpezas/ativas'),
        ]);
        quartosAtuais = quartos;
        limpezasGestor = ativas;
        limpezasAtuais = Object.fromEntries(ativas.map(l => [l.quartoId, l]));
        animateNumber('kpi-total', quartos.length, { format: 'integer' });
        animateNumber('kpi-limpos', quartos.filter(q => q.statusLimpeza === 'limpo').length, { format: 'integer' });
        animateNumber('kpi-andamento', quartos.filter(q => q.statusLimpeza === 'em_limpeza').length, { format: 'integer' });
        animateNumber('kpi-sujos', quartos.filter(q => q.statusLimpeza === 'sujo').length, { format: 'integer' });
        mostrarDistribuicao(quartos);
        animateNumber('dashboard-ativas-count', ativas.length, { format: 'integer' });
        document.getElementById('dashboard-ativas').innerHTML = ativas.length
            ? [...ativas].sort((a, b) => Number(b.pedidoCancelamento?.status === 'pendente') - Number(a.pedidoCancelamento?.status === 'pendente')).filter((record, index) => index < 4 || record.pedidoCancelamento?.status === 'pendente').map(l => {
                const nome = identidadeQuarto({ numero: l.quartoNumero });
                return `<div class="active-cleaning"><div class="active-cleaning-heading"><div><strong title="${esc(nome.completo)}">${nome.numerico ? 'Quarto ' : ''}${esc(nome.titulo)}</strong><small>${esc(l.servicoNome || 'Limpeza')} · ${esc(l.camareiraNome || 'Aguardando equipe')}</small></div>${badge(STATUS_LIMPEZA, l.status)}</div>${cancellationRequestMarkup(l, esc, { kind: 'limpeza', review: true, formatTime: dataHora })}</div>`;
            }).join('')
            : '<p class="muted">Nenhuma limpeza em aberto no momento.</p>';
        const responsaveis = new Map();
        ativas.filter(l => l.camareiraId).forEach(l => {
            if (!responsaveis.has(l.camareiraId)) responsaveis.set(l.camareiraId, { nome: l.camareiraNome || 'Camareira', pendentes: 0, andamento: 0 });
            const pessoa = responsaveis.get(l.camareiraId); if (l.status === 'em_andamento') pessoa.andamento++; else pessoa.pendentes++;
        });
        document.getElementById('resumo-responsaveis').textContent = `${ativas.filter(l => !l.camareiraId).length} demanda(s) disponíveis · ${responsaveis.size} camareira(s) com serviços assumidos`;
        document.getElementById('lista-responsaveis').innerHTML = responsaveis.size
            ? [...responsaveis.values()].map(p => `<tr><td class="cell-title" data-label="Camareira"><strong>${esc(p.nome)}</strong></td><td data-label="Aguardando início">${p.pendentes}</td><td data-label="Limpando">${p.andamento}</td></tr>`).join('')
            : '<tr><td colspan="3">As demandas ficam disponíveis até uma camareira assumir.</td></tr>';

        renderQuartos();
        document.getElementById('painel-atualizado').textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    }

    const atualizarButton = document.getElementById('btn-atualizar');
    const MANUAL_REFRESH_INTERVAL = 180_000;
    let manualRefreshKey = null, nextManualRefresh = 0, monotonicRefreshEnd = 0;
    let manualRefreshBusy = false, refreshTimer = 0, refreshStorageAvailable = true;
    function syncManualRefresh() {
        if (!manualRefreshKey || !refreshStorageAvailable) return;
        try {
            const stored = Number(localStorage.getItem(manualRefreshKey));
            const deadline = Number.isFinite(stored) && stored > 0 ? stored : 0;
            if (deadline !== nextManualRefresh) {
                nextManualRefresh = deadline;
                monotonicRefreshEnd = performance.now() + Math.max(0, Math.min(MANUAL_REFRESH_INTERVAL, deadline - Date.now()));
            }
        } catch { refreshStorageAvailable = false; }
    }
    function manualRefreshRemaining() {
        syncManualRefresh();
        return Math.max(0, Math.ceil((monotonicRefreshEnd - performance.now()) / 1000));
    }
    function renderManualRefresh() {
        const remaining = manualRefreshRemaining();
        atualizarButton.disabled = !manualRefreshKey || manualRefreshBusy || remaining > 0;
        atualizarButton.setAttribute('aria-busy', String(manualRefreshBusy));
        const time = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
        atualizarButton.textContent = manualRefreshBusy ? 'Atualizando…' : remaining ? `Atualizar · ${time}` : 'Atualizar';
        atualizarButton.title = remaining ? `Nova atualização manual disponível em ${time}` : 'Atualizar o painel';
        if ((remaining > 0 || manualRefreshBusy) && !refreshTimer) refreshTimer = setInterval(renderManualRefresh, 1000);
        else if (!remaining && !manualRefreshBusy && refreshTimer) { clearInterval(refreshTimer); refreshTimer = 0; }
    }
    async function refreshManually() {
        // Recheck inside the origin-scoped lock: another tab may have refreshed.
        if (!manualRefreshKey || manualRefreshBusy || manualRefreshRemaining()) { renderManualRefresh(); return; }
        nextManualRefresh = Date.now() + MANUAL_REFRESH_INTERVAL;
        monotonicRefreshEnd = performance.now() + MANUAL_REFRESH_INTERVAL;
        try { localStorage.setItem(manualRefreshKey, String(nextManualRefresh)); }
        catch { refreshStorageAvailable = false; }
        manualRefreshBusy = true; renderManualRefresh();
        try { await carregarGestor(); } catch (e) { toast(e.message, true); }
        finally { manualRefreshBusy = false; renderManualRefresh(); }
    }
    atualizarButton.addEventListener('click', async () => {
        if (!manualRefreshKey || manualRefreshBusy || manualRefreshRemaining()) { renderManualRefresh(); return; }
        try {
            if (navigator.locks?.request) {
                await navigator.locks.request(manualRefreshKey, { ifAvailable: true }, lock => lock ? refreshManually() : renderManualRefresh());
            } else await refreshManually();
        } catch { toast('Não foi possível iniciar a atualização. Tente novamente.', true); renderManualRefresh(); }
    });
    window.addEventListener('storage', event => { if (event.key === manualRefreshKey || event.key === null) renderManualRefresh(); });
    window.addEventListener('focus', renderManualRefresh);
    window.addEventListener('pageshow', renderManualRefresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) renderManualRefresh(); });
    window.addEventListener('pagehide', () => { clearInterval(refreshTimer); refreshTimer = 0; });
    window.addEventListener('zanotto:resume', event => {
        if (event.detail?.initial || !state.usuario) return;
        if (state.usuario.role === 'camareira' && !employeeIsManagementView(state.usuario)) {
            // Camera/upload completion already refreshes the task snapshot. Do not
            // replace the list while that operation is still in progress.
            if (ocupada) return;
            carregarCamareira({ forcar: true }).catch(e => toast('Não foi possível sincronizar seus serviços. Confira a conexão.', true));
            if (employeePermissions(state.usuario).servicoQuarto) roomServiceStaff?.refresh();
        } else carregarGestor().catch(() => toast('Não foi possível atualizar o painel. Confira a conexão.', true));
    });

    onReady(({ usuario }) => {
        if (usuario.role === 'camareira' && !employeeIsManagementView(usuario)) {
            document.getElementById('view-camareira').hidden = false;
            const policy = employeePermissions(usuario);
            document.getElementById('meus-servicos').hidden = !policy.quartos && ![state.atendimentoAtual?.execucao,state.atendimentoAtual?.trabalho].some(pointer => pointer?.tipo === 'limpeza');
            if (policy.quartos) maidRoomMap = createMaidRoomMap({ root: document.getElementById('maid-room-map'), usuarioId: usuario.uid, api, esc, toast, animateNumber, compact: true, refreshHost: document.getElementById('home-maid-refresh'),
                getServerTimeAnchor, refreshOnResume: false, roomServiceFeed: getRoomServiceFeed(),
                onBusy: value => { ocupada = value; }, onChanged: () => carregarCamareira({ forcar: true }),
                onOpenOwn: id => { const target = document.querySelector(`[data-my-cleaning-id="${CSS.escape(id)}"]`) || document.getElementById('meus-servicos'); target.scrollIntoView({ block: 'start', behavior: 'auto' }); target.focus?.({ preventScroll: true }); },
            });
            if (policy.servicoQuarto) import('<?= asset('js/staff-room-service.js') ?>').then(async ({ createStaffRoomService }) => {
                roomServiceStaff = createStaffRoomService({ root: document.getElementById('home-room-service-root'), usuarioId: usuario.uid, api, toast, esc, compact: true, feed: await getRoomServiceFeed(), onStarted: () => carregarCamareira({ forcar: true }) });
                roomServiceStaff.refresh();
            }).catch(() => { document.getElementById('home-room-service-root').textContent = 'Não foi possível carregar os pedidos de quarto. Atualize a página para tentar novamente.'; });
            carregarCamareira().then(() => { if (location.hash === '#meus-servicos') document.getElementById('meus-servicos').scrollIntoView({ block: 'start', behavior: 'auto' }); }).catch(e => { toast(e.message, true); maidRoomMap?.refresh(); });
            createOperationRefresh({ reload: () => carregarCamareira(), blocked: () => ocupada });
        } else {
            for (const [href, tab] of [['/quartos', 'quartos'], ['/usuarios', 'equipe'], ['/servicos', 'servicos']]) document.querySelectorAll(`#view-gestor a[href="${href}"]`).forEach(link => link.hidden = !employeeCanManage(usuario, tab));
            getRoomServiceFeed().then(feed => feed?.subscribe(response => {
                if (document.hidden || document.getElementById('conteudo').inert) return;
                roomServiceIndex = createRoomServiceIndex(response.itens);
                renderQuartos();
            })).catch(() => {});
            window.addEventListener('zanotto:suspend', () => { roomServiceIndex = createRoomServiceIndex([]); renderQuartos(); });
            if (usuario.uid && state.empresa?.id) manualRefreshKey = `zanotto:manual-refresh:${usuario.uid}:${state.empresa.id}`;
            renderManualRefresh();
            document.getElementById('view-gestor').hidden = false;
            createOperationRefresh({ reload: carregarGestor, blocked: () => ocupada || enviandoServico || Boolean(leituraGestor), collections: ['quartos', 'limpezas', 'pedidos_quarto', 'proximos_checkins'] });
            carregarGestor().catch(e => toast(e.message, true));
        }
    });
</script>
