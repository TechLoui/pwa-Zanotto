<section class="casa-page team-page employee-team-page" id="employee-team-page">
    <h1 class="sr-only">Equipe da propriedade</h1>
    <div class="employee-team-topline">
        <div class="employee-team-tabs" role="tablist" aria-label="Gestão da equipe"><button type="button" role="tab" id="team-tab-people" data-team-tab="people" aria-selected="true" aria-controls="team-panel-people"><?= icon('team') ?>Pessoas</button><button type="button" role="tab" id="team-tab-types" data-team-tab="types" aria-selected="false" aria-controls="team-panel-types" tabindex="-1" hidden><?= icon('services') ?>Tipos de funcionário</button></div>
        <div class="employee-team-actions"><button type="button" class="btn btn-secundario" id="team-refresh" disabled>Atualizar</button><button type="button" class="btn btn-primary" id="abrir-cadastro-camareira" aria-haspopup="dialog" aria-controls="dialog-cadastro-camareira" disabled>Cadastrar funcionário</button><button type="button" class="btn btn-primary" id="team-new-type" aria-haspopup="dialog" aria-controls="team-type-dialog" hidden disabled>Cadastrar tipo</button></div>
    </div>
    <p class="employee-team-feedback" id="team-feedback" role="status" hidden></p>
    <section id="team-panel-people" role="tabpanel" aria-labelledby="team-tab-people">
        <div class="employee-team-filters"><label><span class="sr-only">Buscar pessoa</span><input type="search" id="team-search" placeholder="Buscar pessoa" autocomplete="off"></label><label><span class="sr-only">Filtrar por tipo de funcionário</span><select id="team-type-filter"><option value="">Todos os tipos</option></select></label></div>
        <p class="list-caption" id="team-caption" role="status">Carregando a equipe…</p>
        <table class="table responsive-table team-directory"><thead><tr><th scope="col">Pessoa</th><th scope="col">WhatsApp</th><th scope="col">Acesso</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead><tbody id="lista-usuarios"><tr><td colspan="5">Carregando…</td></tr></tbody></table>
    </section>
    <section id="team-panel-types" role="tabpanel" aria-labelledby="team-tab-types" hidden><p class="list-caption">Organize as pessoas pelo trabalho que realizam na propriedade.</p><div class="employee-types-grid" id="team-types-list"></div></section>
</section>
<dialog class="dialog registration-dialog wizard-dialog casa-page" id="dialog-cadastro-camareira" aria-labelledby="titulo-cadastro-camareira">
    <div class="dialog-heading"><div><span class="eyebrow">NOVO ACESSO</span><h2 id="titulo-cadastro-camareira">Cadastrar funcionário</h2></div><button type="button" class="btn btn-link" id="fechar-cadastro-camareira">Fechar</button></div>
    <form id="form-usuario" class="registration-form" method="post" action="/usuarios">
        <ol class="wizard-steps" aria-label="Etapas do cadastro"><li data-wizard-label>Dados</li><li data-wizard-label>Acesso</li><li data-wizard-label>Revisão</li></ol><p class="wizard-progress muted" data-wizard-progress aria-live="polite"></p>
        <section data-wizard-step aria-labelledby="titulo-dados-usuario"><h3 id="titulo-dados-usuario">Dados da pessoa</h3><div class="form-grid"><label>Nome completo<input name="nome" maxlength="120" placeholder="Nome da pessoa" autocomplete="name" required></label><label>E-mail de acesso<input name="email" type="email" placeholder="nome@exemplo.com" autocomplete="email" required></label><label>WhatsApp<input name="telefone" type="tel" placeholder="DDD + número" autocomplete="tel"></label></div></section>
        <section data-wizard-step aria-labelledby="titulo-acesso-usuario" hidden><h3 id="titulo-acesso-usuario">Como a pessoa vai acessar?</h3><div class="form-grid"><label data-team-role-field>Perfil de acesso<select name="role"><option value="camareira">Funcionário</option><option value="gestor">Gestor</option></select></label><label data-team-type-field>Tipo de funcionário<select name="tipoFuncionarioId" required><option value="">Escolha o tipo</option></select></label><div class="employee-inherited-access" data-team-type-summary role="status" hidden></div><label>Senha inicial<input name="senha" type="password" placeholder="No mínimo 6 caracteres" minlength="6" autocomplete="new-password" required></label></div></section>
        <section data-wizard-step aria-labelledby="titulo-revisao-usuario" hidden><h3 id="titulo-revisao-usuario">Confira antes de cadastrar</h3><dl class="wizard-review"><div><dt>Nome</dt><dd data-user-review="nome">—</dd></div><div><dt>E-mail</dt><dd data-user-review="email">—</dd></div><div><dt>WhatsApp</dt><dd data-user-review="telefone">—</dd></div><div><dt>Perfil</dt><dd data-user-review="role">—</dd></div><div data-team-type-review><dt>Tipo de funcionário</dt><dd data-user-review="tipoFuncionarioId">—</dd></div><div><dt>Acesso</dt><dd>Senha definida</dd></div></dl></section>
        <div class="form-actions wizard-actions"><p class="registration-error" id="erro-cadastro-camareira" role="alert" hidden></p><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" id="salvar-usuario" data-wizard-submit hidden>Cadastrar funcionário</button><button type="button" class="btn btn-secundario" data-wizard-cancel id="cancelar-cadastro-camareira">Cancelar</button></div>
    </form>
</dialog>
<dialog class="dialog registration-dialog compact-form-dialog casa-page employee-edit-dialog" id="team-person-dialog" aria-labelledby="team-person-title"><div class="dialog-heading"><h2 id="team-person-title">Dados do funcionário</h2><button type="button" class="btn btn-link" data-team-close="team-person-dialog">Fechar</button></div><form id="team-person-form" method="post" action="/usuarios"><p class="employee-edit-person" id="team-person-name"></p><label>WhatsApp<input type="tel" name="telefone" maxlength="24" placeholder="DDD + número" autocomplete="tel"></label><label data-team-person-type>Tipo de funcionário<select name="tipoFuncionarioId" required></select></label><div class="employee-inherited-access" data-team-type-summary role="status" hidden></div><p class="erro" id="team-person-error" role="alert" hidden></p><footer class="form-actions"><button type="submit" class="btn btn-primary">Salvar alterações</button><button type="button" class="btn btn-secundario" data-team-close="team-person-dialog">Cancelar</button></footer></form></dialog>
<dialog class="dialog registration-dialog wizard-dialog casa-page employee-type-dialog" id="team-type-dialog" aria-labelledby="team-type-title">
    <div class="dialog-heading"><h2 id="team-type-title">Cadastrar tipo de funcionário</h2><button type="button" class="btn btn-link" data-team-close="team-type-dialog">Fechar</button></div>
    <form id="team-type-form" method="post" action="/usuarios">
        <ol class="wizard-steps" aria-label="Etapas do tipo"><li data-wizard-label>Dados</li><li data-wizard-label>Gestão</li><li data-wizard-label>Revisão</li></ol><p data-wizard-progress aria-live="polite"></p>
        <section data-wizard-step>
            <label>Nome do tipo<input name="nome" maxlength="100" placeholder="Ex.: Governanta, jardineiro" required></label>
            <fieldset class="employee-type-function"><legend>Atuação da equipe</legend><div class="employee-type-function-options">
                <label class="employee-type-function-choice"><input type="radio" name="funcaoOperacional" value="camareira" required><span><?= icon('housekeeping') ?><strong>Camareira</strong><small>Quartos e pedidos dos hóspedes</small></span></label>
                <label class="employee-type-function-choice"><input type="radio" name="funcaoOperacional" value="geral" required checked><span><?= icon('demands') ?><strong>Outras funções</strong><small>Demandas da sua equipe</small></span></label>
            </div></fieldset>
            <label class="checkbox-label employee-type-availability"><input type="checkbox" name="ativo" checked>Disponível para novos cadastros</label>
        </section>
        <section data-wizard-step hidden>
            <label class="employee-type-management-toggle"><input type="checkbox" name="gestaoAtiva"><span><strong>Gestão</strong><small>Autorizar abas administrativas para este tipo.</small></span></label>
            <fieldset class="employee-type-tab-fieldset" id="team-type-tab-fieldset" hidden><legend>Abas autorizadas <span id="team-type-tabs-count">0 selecionadas</span></legend><div class="employee-type-tab-grid" id="team-type-tabs"></div></fieldset>
            <p class="employee-type-impact" id="team-type-impact"></p>
        </section>
        <section data-wizard-step hidden><h3>Confira o tipo de funcionário</h3><dl class="wizard-review"><div><dt>Nome</dt><dd data-team-type-review-value="nome"></dd></div><div><dt>Atuação</dt><dd data-team-type-review-value="funcaoOperacional"></dd></div><div><dt>Disponibilidade</dt><dd data-team-type-review-value="ativo"></dd></div><div><dt>Gestão</dt><dd data-team-type-review-value="gestao"></dd></div></dl><div class="employee-type-review-tabs" data-team-type-review-tabs hidden></div></section>
        <footer class="form-actions wizard-actions"><p class="erro" id="team-type-error" role="alert" hidden></p><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" data-wizard-submit hidden>Salvar tipo</button><button type="button" class="btn btn-secundario" data-wizard-cancel data-team-close="team-type-dialog">Cancelar</button></footer>
    </form>
</dialog>
<dialog class="dialog casa-page employee-confirm-dialog" id="team-confirm-dialog" aria-labelledby="team-confirm-title"><h2 id="team-confirm-title">Confirmar alteração de acesso</h2><p id="team-confirm-description"></p><p class="erro" id="team-confirm-error" role="alert" hidden></p><div class="form-actions"><button type="button" class="btn btn-primary" id="team-confirm-submit">Confirmar</button><button type="button" class="btn btn-secundario" data-team-close="team-confirm-dialog">Voltar</button></div></dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc } from '<?= asset('js/app.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';
    import { createManualRefresh } from '<?= asset('js/refresh-cooldown.js') ?>';
    import { createEmployeeTeam } from '<?= asset('js/employee-team.js') ?>';
    import { EMPLOYEE_MANAGEMENT_TABS, employeeManagementTabs, employeePermissions } from '<?= asset('js/employee-policy.js') ?>';
    onReady(({ usuario }) => createEmployeeTeam({ usuario, api, toast, esc, createWizard, createManualRefresh, EMPLOYEE_MANAGEMENT_TABS, employeeManagementTabs, employeePermissions }));
</script>
