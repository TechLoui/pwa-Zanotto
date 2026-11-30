<section class="employee-tasks-page casa-page" id="employee-tasks" hidden>
    <h1 class="sr-only">Demandas em aberto</h1>
    <div class="employee-tasks-toolbar"><p class="employee-tasks-count" id="employee-tasks-count" role="status">Carregando demandas…</p><button type="button" class="btn btn-outline" id="employee-tasks-refresh" disabled>Atualizar</button></div>
    <div class="employee-task-filters" role="group" aria-label="Filtrar demandas em aberto" id="employee-task-filters"></div>
    <label class="employee-task-search"><span class="sr-only">Buscar quarto, local ou demanda</span><input type="search" id="employee-task-search" placeholder="Buscar quarto ou demanda" autocomplete="off"></label>
    <p class="employee-task-feedback" id="employee-task-feedback" role="status" hidden></p>
    <div class="employee-task-grid" id="employee-task-list" aria-busy="true"></div>
    <section id="employee-work-sources" hidden aria-hidden="true"></section>
</section>
<dialog id="employee-task-photos" class="dialog employee-task-photo-dialog" aria-labelledby="employee-task-photos-title"><div class="dialog-heading"><h2 id="employee-task-photos-title">Fotos do serviço</h2><button type="button" class="demands-close" aria-label="Fechar fotos" data-employee-photo-close><span aria-hidden="true"></span></button></div><div id="employee-task-photos-list" class="demand-proof-grid"></div></dialog>
<script type="module">
    import { api, getServerTimeAnchor } from '<?= asset('js/api.js') ?>';
    import { onReady, state, toast, esc, dataHora, getRoomServiceFeed, employeePermissions } from '<?= asset('js/app.js') ?>';
    import { tirarFoto } from '<?= asset('js/camera.js') ?>';
    import { createEmployeeTasks } from '<?= asset('js/employee-tasks.js') ?>';
    onReady(({ usuario, empresa }) => createEmployeeTasks({ usuario, empresa, state, api, getServerTimeAnchor, toast, esc, dataHora, getRoomServiceFeed, employeePermissions, tirarFoto }));
</script>
