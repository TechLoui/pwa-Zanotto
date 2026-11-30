<section class="casa-page employee-history-page" id="employee-history-page" hidden>
    <h1 class="sr-only">Histórico dos meus atendimentos</h1>
    <div class="employee-history-toolbar">
        <label class="employee-history-filter employee-history-filter-period" for="employee-history-period"><span>Período</span><select id="employee-history-period" aria-describedby="employee-history-period-caption"><option value="7">7 dias</option><option value="month">Este mês</option><option value="all">Tudo</option><option value="custom">Escolher datas</option></select></label>
        <label class="employee-history-filter employee-history-filter-kind" for="employee-history-kind"><span>Tipo</span><select id="employee-history-kind"><option value="">Todos</option><option value="quarto" data-employee-room-kind>Quartos</option><option value="pedido" data-employee-room-kind>Hóspedes</option><option value="area">Áreas</option><option value="avulsa">Avulsas</option></select></label>
        <label class="employee-history-filter employee-history-filter-status" for="employee-history-status"><span>Situação</span><select id="employee-history-status"><option value="">Todas</option><option value="concluida">Concluídos</option><option value="cancelada">Cancelados</option></select></label>
        <button class="btn btn-outline" type="button" id="employee-history-refresh">Atualizar</button>
    </div>
    <div class="employee-history-period-summary"><p class="employee-history-period-caption" id="employee-history-period-caption"></p><button type="button" class="btn btn-link" id="employee-history-dates-edit" aria-haspopup="dialog" aria-controls="employee-history-dates" hidden>Alterar datas</button></div>
    <div class="employee-history-searchline"><label><span class="sr-only">Buscar atendimento, quarto ou local</span><input type="search" id="employee-history-search" placeholder="Buscar atendimento ou local" autocomplete="off"></label></div>
    <p id="employee-history-warning" class="employee-history-warning" role="status" hidden></p>
    <p id="employee-history-caption" class="employee-history-caption" role="status">Consultando seu histórico…</p>
    <div id="employee-history-list" class="employee-history-list" aria-busy="true"></div>
    <footer class="employee-history-account"><span data-bind="usuario"></span><button type="button" class="btn btn-link" data-action="logout">Sair da conta</button></footer>
</section>

<dialog class="dialog employee-history-date-dialog" id="employee-history-dates" aria-labelledby="employee-history-dates-title"><form id="employee-history-dates-form"><div class="employee-history-dialog-heading"><h2 id="employee-history-dates-title">Escolher período</h2><button type="button" class="employee-history-close" data-employee-close aria-label="Fechar período"></button></div><p class="muted">Data em que o atendimento foi solicitado.</p><div class="employee-history-date-fields"><label>De<input type="date" name="de" required></label><label>Até<input type="date" name="ate" required></label></div><p id="employee-history-date-error" class="erro" role="status" hidden></p><div class="form-actions"><button type="button" class="btn btn-secundario" data-employee-close>Voltar</button><button type="submit" class="btn btn-primary">Aplicar período</button></div></form></dialog>

<dialog class="dialog employee-history-detail-dialog" id="employee-history-detail" aria-labelledby="employee-history-detail-title"><div class="employee-history-dialog-heading"><div class="employee-history-dialog-identity"><img id="employee-history-detail-icon" src="<?= asset('img/icons-modern/history.webp') ?>" width="42" height="42" alt="" aria-hidden="true"><div><span id="employee-history-detail-kind"></span><h2 id="employee-history-detail-title">Atendimento</h2></div></div><button type="button" class="employee-history-close" data-employee-close aria-label="Fechar detalhes"></button></div><div class="employee-history-detail-tabs" role="tablist" aria-label="Detalhes do atendimento"><button type="button" role="tab" id="employee-history-tab-summary" aria-controls="employee-history-detail-summary" aria-selected="true" data-employee-detail-tab="summary">Resumo</button><button type="button" role="tab" id="employee-history-tab-photos" aria-controls="employee-history-detail-photos" aria-selected="false" tabindex="-1" data-employee-detail-tab="photos"><?= icon('camera-proof') ?>Fotos <span id="employee-history-detail-photo-count">0</span></button></div><section id="employee-history-detail-summary" role="tabpanel" aria-labelledby="employee-history-tab-summary"></section><section id="employee-history-detail-photos" role="tabpanel" aria-labelledby="employee-history-tab-photos" hidden><div id="employee-history-photo-list" class="employee-history-photo-list"></div></section></dialog>

<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, esc, moeda, employeePermissions } from '<?= asset('js/app.js') ?>';
    import { createManualRefresh } from '<?= asset('js/refresh-cooldown.js') ?>';
    import { createEmployeeHistoryPage } from '<?= asset('js/employee-history.js') ?>';
    onReady(({ usuario, empresa }) => {
        if (usuario.role !== 'camareira') return;
        createEmployeeHistoryPage({ root: document.getElementById('employee-history-page'), usuario, empresa, api, esc, moeda, roomsAllowed: employeePermissions(usuario).quartos, createManualRefresh });
    });
</script>
