<section id="operational-admin" class="operational-admin" hidden>
    <h1 class="sr-only">Administração da governança</h1>
    <div class="operational-admin-actions"><button type="button" class="btn btn-secundario" id="operational-room-new" aria-haspopup="dialog" aria-controls="operational-room-dialog"><?= icon('rooms') ?>Solicitar serviço em quarto</button></div>
</section>
<?php require __DIR__ . '/demandas.php'; ?>
<dialog class="dialog wizard-dialog service-request-dialog operational-room-dialog" id="operational-room-dialog" aria-labelledby="operational-room-title">
    <form id="operational-room-form" novalidate>
        <div class="dialog-heading"><h2 id="operational-room-title">Serviço em quarto</h2><button type="button" class="btn btn-link" data-operational-room-close>Fechar</button></div>
        <ol class="wizard-steps" aria-label="Etapas da solicitação"><li data-wizard-label>Quarto e serviço</li><li data-wizard-label>Responsável</li></ol><p data-wizard-progress aria-live="polite"></p>
        <section data-wizard-step><label>Quarto<select name="quartoId" id="operational-room-select" required><option value="">Escolha o quarto</option></select></label><fieldset class="service-picker" id="operational-room-service"><legend>Serviço</legend><div data-service-options></div><p data-service-empty role="status" hidden></p></fieldset></section>
        <section data-wizard-step hidden><fieldset class="maid-assignee-picker" id="operational-room-assignee"><legend>Camareira</legend><div data-assignee-control></div></fieldset><label>Observação (opcional)<textarea name="observacao" maxlength="300" rows="3" placeholder="Orientação para a equipe"></textarea></label></section>
        <footer class="form-actions wizard-actions"><p class="erro" id="operational-room-error" role="alert" hidden></p><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next disabled>Continuar</button><button type="submit" class="btn btn-primary" data-wizard-submit hidden disabled>Solicitar serviço</button><button type="button" class="btn btn-secundario" data-wizard-cancel data-operational-room-close>Cancelar</button></footer>
    </form>
</dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, state, toast, employeeIsAdmin } from '<?= asset('js/app.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';
    import { createServicePicker } from '<?= asset('js/service-picker.js') ?>';
    import { createMaidAssigneePicker } from '<?= asset('js/maid-assignee-picker.js') ?>';
    import { createOperationalAdmin } from '<?= asset('js/operational-admin.js') ?>';
    onReady(() => { if (employeeIsAdmin(state.usuario)) createOperationalAdmin({ api, state, toast, createWizard, createServicePicker, createMaidAssigneePicker }); });
</script>
