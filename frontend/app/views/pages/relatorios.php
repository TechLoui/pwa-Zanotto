<section class="reports-page" id="reports-page" data-reports-root aria-labelledby="reports-title">
    <header class="reports-heading">
        <div class="reports-heading-copy"><span class="reports-heading-art"><?= icon('reports') ?></span><div><h1 id="reports-title">Relatórios</h1><p>Os resultados da sua equipe.</p></div></div>
        <div class="reports-actions"><button type="button" class="btn btn-secundario" data-reports-filters><?= icon('settings') ?><span>Filtrar</span></button><button type="button" class="btn btn-primary" data-reports-export disabled><?= icon('services') ?><span>Exportar PDF</span></button></div>
    </header>
    <div class="reports-toolbar"><div class="reports-periods" role="group" aria-label="Período do relatório"><button type="button" data-reports-period="week" aria-pressed="true">Últimos 7 dias</button><button type="button" data-reports-period="month" aria-pressed="false">Este mês</button><button type="button" data-reports-period="30days" aria-pressed="false">30 dias</button></div><p data-reports-range>Preparando o período…</p></div>
    <div class="reports-active-filters" data-reports-chips aria-label="Filtros aplicados"></div>
    <p class="reports-status" data-reports-status role="status" aria-live="polite">Carregando seus indicadores…</p>
    <div class="reports-error" data-reports-error role="alert" hidden><strong>Não foi possível carregar este recorte.</strong><p data-reports-error-message></p><button type="button" class="btn btn-secundario" data-reports-retry>Tentar novamente</button></div>
    <aside class="reports-partial" data-reports-partial hidden><strong>Este recorte está incompleto.</strong><p>Reduza o período para conferir todos os dados e liberar a exportação.</p><button type="button" class="btn btn-secundario" data-reports-filters>Ajustar filtros</button></aside>
    <div class="reports-loading" data-reports-loading aria-hidden="true"><div></div><div></div><div></div><div></div><section></section></div>
    <div data-reports-content hidden>
        <div class="reports-kpis" aria-label="Indicadores do período">
            <article class="reports-kpi reports-kpi-completed"><div><span>Atividades concluídas</span><?= icon('clean') ?></div><strong data-reports-total>—</strong><small data-reports-total-note>No período selecionado</small></article>
            <article class="reports-kpi reports-kpi-open"><div><span>Em aberto no recorte</span><?= icon('pending') ?></div><strong data-reports-pending>—</strong><small data-reports-pending-note>—</small></article>
            <article class="reports-kpi reports-kpi-time"><div><span>Tempo médio real</span><?= icon('history') ?></div><strong data-reports-time>—</strong><small data-reports-samples>—</small></article>
            <article class="reports-kpi reports-kpi-team"><div><span>Pessoas com conclusões</span><?= icon('team') ?></div><strong data-reports-team>—</strong><small data-reports-team-note>—</small></article>
        </div>
        <div class="reports-chart-grid">
            <article class="reports-panel reports-timeline-panel"><div class="reports-panel-heading"><div><h2>Entregas ao longo do tempo</h2><p data-reports-timeline-description>Atividades concluídas por dia.</p></div><?= icon('reports') ?></div><div data-reports-timeline></div></article>
            <article class="reports-panel reports-distribution-panel"><div class="reports-panel-heading"><div><h2>Tipos de atendimento</h2><p>Atividades do recorte.</p></div><?= icon('areas') ?></div><div data-reports-distribution></div></article>
            <article class="reports-panel reports-comparison-panel"><div class="reports-panel-heading"><div><h2>Entregas da equipe</h2><p>Conclusões e duração registrada.</p></div><?= icon('team') ?></div><div data-reports-comparison></div><button type="button" class="reports-more" data-reports-more-team hidden>Ver toda a equipe</button></article>
            <article class="reports-panel reports-service-panel"><div class="reports-panel-heading"><div><h2>Por serviço</h2><p>Atividades concluídas.</p></div><?= icon('services') ?></div><div data-reports-services></div></article>
        </div>
        <article class="reports-panel reports-suites-panel" data-reports-suites-panel hidden><div class="reports-panel-heading"><div><h2>Tipos de suíte</h2><p>Conclusões nas acomodações.</p></div><?= icon('rooms') ?></div><div class="reports-suites" data-reports-suites></div></article>
        <p class="reports-footnote" data-reports-footnote></p>
    </div>
    <dialog class="dialog wizard-dialog reports-filter-dialog" id="reports-filter-dialog" aria-labelledby="reports-filter-title">
        <div class="reports-dialog-heading"><div><span class="eyebrow">SEU RECORTE</span><h2 id="reports-filter-title">Filtrar resultados</h2></div><button type="button" class="reports-dialog-close" data-reports-close aria-label="Fechar filtros">×</button></div>
        <form id="reports-filter-form">
            <ol class="wizard-steps"><li data-wizard-label>Período</li><li data-wizard-label>Equipe</li><li data-wizard-label>Atendimentos</li></ol><p class="sr-only" data-wizard-progress></p>
            <div class="reports-filter-body">
                <section data-wizard-step><h3>Quando aconteceu?</h3><div class="reports-dialog-presets" role="group" aria-label="Atalhos de período"><button type="button" data-reports-draft-period="week">7 dias</button><button type="button" data-reports-draft-period="month">Este mês</button><button type="button" data-reports-draft-period="30days">30 dias</button></div><div class="reports-date-fields"><label>De<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label></div><fieldset class="reports-choice-field"><legend>Como contar o período?</legend><label><input type="radio" name="base" value="conclusao" checked><span><strong>Por conclusão</strong><small>Somente atividades concluídas nas datas escolhidas.</small></span></label><label><input type="radio" name="base" value="solicitacao"><span><strong>Por solicitação</strong><small>Demandas recebidas no período e sua situação atual.</small></span></label></fieldset></section>
                <section data-wizard-step hidden><h3>Quem entra no comparativo?</h3><button type="button" class="reports-all-team" data-reports-all-team aria-pressed="true">Toda a equipe<span aria-hidden="true">✓</span></button><label class="reports-team-search">Buscar pessoa<input type="search" name="busca" placeholder="Nome do funcionário" autocomplete="off"></label><div class="reports-team-choices" data-reports-team-choices></div><p class="reports-filter-note" data-reports-team-summary>Toda a equipe</p></section>
                <section data-wizard-step hidden><h3>Quais atendimentos?</h3><fieldset class="reports-scope-choices"><legend class="sr-only">Tipo de atendimento</legend><label><input type="radio" name="tipo" value="todos" checked><?= icon('services') ?><span>Todos</span></label><label><input type="radio" name="tipo" value="quartos"><?= icon('rooms') ?><span>Quartos</span></label><label><input type="radio" name="tipo" value="areas"><?= icon('areas') ?><span>Áreas</span></label><label><input type="radio" name="tipo" value="avulsas"><?= icon('demands') ?><span>Avulsas</span></label></fieldset><label class="reports-service-choice" data-reports-service-choice>Serviço<select name="servicoId" data-reports-service-select><option value="">Todos os serviços</option></select></label><p class="reports-filter-note">O mesmo recorte será usado nos indicadores, gráficos e na abertura do PDF.</p></section>
            </div>
            <p class="reports-filter-error" data-reports-filter-error role="alert" hidden></p>
            <div class="wizard-actions"><button type="button" class="btn btn-secundario" data-wizard-back>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" data-wizard-submit hidden>Aplicar filtros</button></div>
        </form>
    </dialog>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, animateNumber, resetAnimatedNumber } from '<?= asset('js/app.js') ?>';
    import { createReportsDashboard } from '<?= asset('js/reports-dashboard.js') ?>';
    onReady(() => {
        const dashboard = createReportsDashboard({ root: document.querySelector('[data-reports-root]'), api, toast,
            animateNumber: (...args) => animateNumber(...args), resetAnimatedNumber: (...args) => resetAnimatedNumber(...args),
            getBrand: () => ({ logoSrc: document.querySelector('[data-brand-logo]')?.src, primaryColor: getComputedStyle(document.documentElement).getPropertyValue('--cor').trim() }) });
        void dashboard.load();
    });
</script>
