<section class="casa-page whatsapp-page">
    <h1 class="sr-only">WhatsApp</h1>
    <div class="page-actions"><button type="button" class="btn btn-secundario" id="whatsapp-atualizar" disabled>Atualizar</button></div>
    <section class="whatsapp-overview card" aria-label="Resumo do WhatsApp da propriedade" aria-live="polite">
        <div class="whatsapp-account-main"><span class="whatsapp-overview-art" aria-hidden="true"><?= icon('whatsapp', 'whatsapp-heading-icon') ?></span><div class="whatsapp-account"><span class="badge st-neutro" id="whatsapp-status">Carregando…</span><h2 id="whatsapp-nome">WhatsApp da propriedade</h2><p class="muted" id="whatsapp-numero">Consultando conexão…</p></div></div>
        <dl class="whatsapp-overview-details"><div><dt>Avisos automáticos</dt><dd id="whatsapp-avisos-resumo">Consultando…</dd></div><div><dt>Atividade mais recente</dt><dd class="whatsapp-feedback muted" id="whatsapp-ultimo-envio">Consultando envios…</dd></div></dl>
    </section>
    <div class="whatsapp-next-step"><div><span class="eyebrow">PRÓXIMO PASSO</span><h2 id="whatsapp-next-title">Vamos preparar a conexão</h2><p id="whatsapp-next-description">Aguarde a consulta do número desta propriedade.</p></div><button type="button" class="btn btn-primary" id="whatsapp-next-action" disabled>Ver conexão</button></div>
    <p class="erro whatsapp-error" id="whatsapp-erro" role="alert" hidden></p>
    <div class="whatsapp-sections" role="tablist" aria-label="Seções do WhatsApp">
        <button type="button" role="tab" id="whatsapp-tab-conexao" data-whatsapp-tab="conexao" aria-controls="whatsapp-panel-conexao" aria-selected="true"><span class="whatsapp-tab-art" aria-hidden="true"><?= icon('whatsapp') ?></span><span><strong>Conexão</strong><small>Número e QR Code</small></span></button>
        <button type="button" role="tab" id="whatsapp-tab-avisos" data-whatsapp-tab="avisos" aria-controls="whatsapp-panel-avisos" aria-selected="false" tabindex="-1"><span class="whatsapp-tab-art" aria-hidden="true"><?= icon('notifications') ?></span><span><strong>Avisos</strong><small>Envios para a equipe</small></span></button>
        <button type="button" role="tab" id="whatsapp-tab-modelos" data-whatsapp-tab="modelos" aria-controls="whatsapp-panel-modelos" aria-selected="false" tabindex="-1"><span class="whatsapp-tab-art" aria-hidden="true"><?= icon('message-templates') ?></span><span><strong>Modelos</strong><small>Textos e variáveis</small></span></button>
        <button type="button" role="tab" id="whatsapp-tab-teste" data-whatsapp-tab="teste" aria-controls="whatsapp-panel-teste" aria-selected="false" tabindex="-1"><span class="whatsapp-tab-art" aria-hidden="true"><?= icon('send-test') ?></span><span><strong>Teste de envio</strong><small>Conferir recebimento</small></span></button>
    </div>
    <section id="whatsapp-panel-conexao" class="whatsapp-section-panel" data-whatsapp-panel="conexao" role="tabpanel" aria-labelledby="whatsapp-tab-conexao" tabindex="0">
    <div class="whatsapp-panel-heading"><div><h2>Conexão pelo celular</h2></div></div>
    <div class="whatsapp-panel-grid whatsapp-connection-grid">
        <section class="card whatsapp-pairing" aria-labelledby="whatsapp-parear-titulo">
            <div class="whatsapp-pairing-heading"><div><h3 id="whatsapp-parear-titulo">Parear o número</h3><p class="muted" id="whatsapp-conexao-ajuda">Aguardando o estado da conexão.</p></div><?= icon('whatsapp', 'whatsapp-pairing-icon') ?></div>
            <div class="form-actions whatsapp-connect-actions"><button type="button" class="btn btn-primary" id="whatsapp-conectar" disabled>Conectar WhatsApp</button><button type="button" class="btn whatsapp-disconnect" id="whatsapp-desconectar" disabled hidden>Desconectar</button></div>
            <div class="whatsapp-qr-stage" id="whatsapp-qr-stage" aria-busy="false">
                <div class="whatsapp-qr-placeholder" id="whatsapp-qr-placeholder"><span class="whatsapp-qr-art" aria-hidden="true"><?= icon('whatsapp') ?></span><strong id="whatsapp-qr-titulo">Conecte o WhatsApp da sua casa</strong><p id="whatsapp-qr-mensagem">O QR Code aparece aqui depois de iniciar a conexão.</p></div>
                <img id="whatsapp-qr" width="280" height="280" alt="QR Code para conectar o WhatsApp desta propriedade" hidden>
            </div>
            <p class="whatsapp-note muted" id="whatsapp-qr-validade" role="status"></p>
            <p class="whatsapp-note muted" id="whatsapp-poll-status" role="status"></p>
        </section>
        <aside class="whatsapp-side" aria-label="Orientações da conexão">
            <section class="card whatsapp-guide" id="whatsapp-pairing-guide"><span class="eyebrow">NO SEU CELULAR</span><h3>Como ler o QR Code</h3><ol class="whatsapp-instructions"><li><span>1</span><div>Abra o <strong>WhatsApp</strong> no celular que será usado pela propriedade.</div></li><li><span>2</span><div>Vá a <strong>Aparelhos conectados</strong> e toque em <strong>Conectar um aparelho</strong>.</div></li><li><span>3</span><div>Leia o QR Code desta tela e aguarde a confirmação da conexão.</div></li></ol><p class="whatsapp-note muted">O código se renova automaticamente enquanto o pareamento estiver aberto.</p></section>
            <section class="card whatsapp-help"><div class="whatsapp-help-heading"><?= icon('properties') ?><h3>Uma conexão por casa</h3></div><p>Cada propriedade usa sua própria sessão. Confira a casa selecionada no cabeçalho antes de conectar.</p><p class="whatsapp-note muted">Desconectar remove somente esta sessão. Para voltar, será necessário ler um novo QR Code.</p></section>
        </aside>
    </div>
    </section>
    <section id="whatsapp-panel-avisos" class="whatsapp-section-panel" data-whatsapp-panel="avisos" role="tabpanel" aria-labelledby="whatsapp-tab-avisos" tabindex="0" hidden>
    <div class="whatsapp-panel-heading"><div><h2>Avisos automáticos</h2></div></div>
    <div class="whatsapp-panel-grid">
            <form class="card whatsapp-form" id="form-whatsapp">
                <h3>Preferência de envio</h3><p class="muted">Ative quando o número da propriedade estiver pronto para atender a equipe.</p>
                <fieldset id="whatsapp-campos" disabled><label class="checkbox-label whatsapp-toggle-card"><input type="checkbox" name="ativo"><span><strong>Ativar avisos automáticos</strong><small>Usar esta conexão para os avisos da propriedade.</small></span></label><p class="whatsapp-note whatsapp-preference-status" id="whatsapp-avisos-status">Conecte o número antes de enviar avisos.</p><div class="form-actions"><button type="submit" class="btn btn-primary" id="whatsapp-salvar">Salvar preferência</button><span class="muted" id="whatsapp-salvo" role="status"></span></div></fieldset>
                <p class="whatsapp-note muted">Pausar os avisos mantém o número conectado.</p>
            </form>
        <aside class="whatsapp-side" aria-label="Destinatários e conteúdo dos avisos">
            <section class="card whatsapp-help"><div class="whatsapp-help-heading"><?= icon('team') ?><h3>Quem recebe</h3></div><p>Os destinatários usam o WhatsApp cadastrado em Equipe. Confira o DDD e o número de cada pessoa.</p><a class="whatsapp-context-link" href="/usuarios">Conferir números da equipe <span aria-hidden="true">↗</span></a></section>
            <section class="card whatsapp-help"><h3>O que vai no aviso</h3><div class="whatsapp-message-topics"><div><?= icon('housekeeping') ?><p><strong>Resumo do serviço</strong><span>Quarto, tipo de cuidado e observações da tarefa.</span></p></div><div><?= icon('schedule') ?><p><strong>Atendimentos agendados</strong><span>Lembretes seguem a antecedência definida no Serviço de quarto.</span></p></div></div><a class="whatsapp-context-link" href="/servico-de-quarto">Ver serviço de quarto <span aria-hidden="true">↗</span></a></section>
        </aside>
    </div>
    </section>
    <section id="whatsapp-panel-modelos" class="whatsapp-section-panel" data-whatsapp-panel="modelos" role="tabpanel" aria-labelledby="whatsapp-tab-modelos" tabindex="0" hidden>
        <div class="whatsapp-models-heading"><div><h2>Modelos de mensagem</h2><p>Escolha uma mensagem para editar e conferir a prévia.</p></div></div>
        <p class="whatsapp-models-status" id="whatsapp-modelos-status" role="status" hidden></p>
        <div class="whatsapp-models-list" id="whatsapp-modelos-lista" role="group" aria-label="Escolher modelo de mensagem"></div>
    </section>
    <section id="whatsapp-panel-teste" class="whatsapp-section-panel" data-whatsapp-panel="teste" role="tabpanel" aria-labelledby="whatsapp-tab-teste" tabindex="0" hidden>
    <div class="whatsapp-panel-heading"><div><h2>Teste de recebimento</h2></div></div>
    <div class="whatsapp-panel-grid">
            <form class="card whatsapp-form" id="form-whatsapp-teste">
                <h3>Destinatário do teste</h3>
                <label for="whatsapp-telefone">WhatsApp com DDD<input id="whatsapp-telefone" name="telefone" type="tel" inputmode="tel" maxlength="24" placeholder="(62) 99999-9999" autocomplete="tel" required></label>
                <button type="submit" class="btn btn-primary" id="whatsapp-testar" disabled>Enviar teste</button>
                <p class="whatsapp-note muted" id="whatsapp-teste-disponibilidade">Conecte o número e ative os avisos para testar.</p><p class="whatsapp-note muted" id="whatsapp-teste-status" role="status"></p>
            </form>
        <aside class="whatsapp-side" aria-label="Como conferir o teste"><section class="card whatsapp-help"><div class="whatsapp-help-heading"><?= icon('send-test') ?><h3>Confira no celular</h3></div><p>O teste vai somente para o número informado. Depois de enviar, abra o WhatsApp de destino e confirme o recebimento.</p><p>Há um intervalo de 30 segundos entre mensagens de teste.</p><p class="whatsapp-note muted">Para enviar, a conexão precisa estar ativa e a preferência de avisos deve estar salva como ativada.</p></section></aside>
    </div>
    </section>
</section>
<dialog class="dialog wizard-dialog whatsapp-model-dialog casa-page" id="whatsapp-modelo-dialog" aria-labelledby="whatsapp-modelo-titulo" aria-describedby="whatsapp-modelo-descricao">
    <div class="dialog-heading"><div><span class="eyebrow">MODELO DE MENSAGEM</span><h2 id="whatsapp-modelo-titulo">Mensagem</h2></div><button type="button" class="btn btn-link" data-close-model-editor aria-label="Fechar edição do modelo">Fechar</button></div>
    <form id="form-whatsapp-modelo" method="post" action="/whatsapp">
        <ol class="wizard-steps" aria-label="Etapas da edição"><li data-wizard-label>Mensagem</li><li data-wizard-label>Prévia</li></ol>
        <p class="wizard-progress muted" data-wizard-progress aria-live="polite">Etapa 1 de 2</p>
        <section id="whatsapp-modelo-editor" data-wizard-step aria-label="Editar mensagem">
            <div class="whatsapp-model-title-row"><span class="whatsapp-model-draft" id="whatsapp-modelo-rascunho" role="status"></span><button type="button" class="btn btn-link" id="whatsapp-modelo-restaurar" disabled>Restaurar padrão</button></div>
            <p class="whatsapp-model-description" id="whatsapp-modelo-descricao"></p>
            <label for="whatsapp-modelo-conteudo">Texto da mensagem<textarea name="conteudo" id="whatsapp-modelo-conteudo" maxlength="3000" rows="5" spellcheck="true" required disabled aria-describedby="whatsapp-modelo-contagem whatsapp-modelo-validacao"></textarea></label>
            <small class="whatsapp-model-counter" id="whatsapp-modelo-contagem">0 / 3.000</small>
            <details class="whatsapp-model-variable-picker" id="whatsapp-modelo-variaveis-detalhes"><summary>Inserir variável</summary><p class="whatsapp-model-variable-help">Toque em uma variável para inserir no texto.</p><div class="whatsapp-model-variables" id="whatsapp-modelo-variaveis" role="group" aria-label="Inserir variável na mensagem"></div></details>
        </section>
        <section data-wizard-step aria-labelledby="whatsapp-modelo-preview-title" hidden>
            <h3 id="whatsapp-modelo-preview-title" data-wizard-focus>Confira a mensagem</h3><p class="wizard-review-note">Exemplo com dados ilustrativos. Os dados reais serão preenchidos em cada aviso.</p>
            <div class="whatsapp-message-sample" id="whatsapp-modelo-previa" role="region" aria-label="Prévia do modelo"></div>
            <p class="whatsapp-model-sample-note"><?= icon('message-templates') ?>Salvar não envia mensagens.</p>
        </section>
        <div class="form-actions wizard-actions">
            <p class="whatsapp-model-validation" id="whatsapp-modelo-validacao" role="alert" hidden></p>
            <p id="whatsapp-modelo-feedback" role="status" hidden></p>
            <button type="button" class="btn btn-secundario" data-wizard-back>Voltar</button>
            <button type="button" class="btn btn-primary" data-wizard-next>Conferir prévia</button>
            <button type="submit" class="btn btn-primary" id="whatsapp-modelo-salvar" data-wizard-submit disabled hidden>Salvar modelo</button>
        </div>
    </form>
</dialog>
<dialog class="dialog whatsapp-model-restore-dialog" id="whatsapp-modelo-restaurar-dialog" aria-labelledby="whatsapp-modelo-restaurar-title"><h2 id="whatsapp-modelo-restaurar-title">Restaurar o modelo padrão?</h2><p>O texto de <strong id="whatsapp-modelo-restaurar-nome"></strong> voltará à versão padrão. O rascunho deste modelo será substituído.</p><p id="whatsapp-modelo-restaurar-feedback" role="alert" hidden></p><div class="form-actions"><button type="button" class="btn btn-primary" id="whatsapp-modelo-restaurar-confirmar" disabled>Restaurar padrão</button><button type="button" class="btn btn-secundario" data-close-model-restore>Manter meu texto</button></div></dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, dataHora, esc } from '<?= asset('js/app.js') ?>';
    import { createManualRefresh } from '<?= asset('js/refresh-cooldown.js') ?>';
    import { createWhatsappModelos } from '<?= asset('js/whatsapp-modelos.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';
    const form = document.getElementById('form-whatsapp'), fields = document.getElementById('whatsapp-campos');
    const connectButton = document.getElementById('whatsapp-conectar'), disconnectButton = document.getElementById('whatsapp-desconectar');
    const refreshButton = document.getElementById('whatsapp-atualizar'), testButton = document.getElementById('whatsapp-testar');
    const error = document.getElementById('whatsapp-erro'), qrImage = document.getElementById('whatsapp-qr');
    const testStatus = document.getElementById('whatsapp-teste-status'), pollStatus = document.getElementById('whatsapp-poll-status');
    const pageRoot = document.querySelector('.whatsapp-page');
    const tabs = [...document.querySelectorAll('[data-whatsapp-tab]')], panels = [...document.querySelectorAll('[data-whatsapp-panel]')];
    const nextButton = document.getElementById('whatsapp-next-action');
    const pending = new Set(['conectando', 'aguardando_qr', 'reconectando', 'ocupado']);
    const labels = { desconectado: ['Desconectado', 'st-neutro'], conectando: ['Conectando', 'st-andamento'], aguardando_qr: ['Aguardando leitura do QR', 'st-andamento'], conectado: ['Conectado', 'st-limpo'], reconectando: ['Reconectando', 'st-andamento'], ocupado: ['Conexão em uso', 'st-andamento'], erro: ['Falha na conexão', 'st-sujo'] };
    let config = null, action = false, testing = false, loading = false, disposed = false, version = 0, modelos = null;
    let pollTimer, qrTimer, cooldownTimer, cooldownUntil = 0, failures = 0, activeRead = null;
    let qr = null, expiresAt = null, preferenceDirty = false, verified = false, suspended = false, reloadPending = false;
    const text = (id, value) => document.getElementById(id).textContent = value;
    const manualRefresh = createManualRefresh(refreshButton, () => pageRoot.dataset.section === 'modelos' ? modelos?.refresh() : load(), { label: 'Atualizar' });
    function selectTab(name, focus = false) {
        if (!tabs.some(tab => tab.dataset.whatsappTab === name)) return;
        tabs.forEach(tab => { const selected = tab.dataset.whatsappTab === name; tab.setAttribute('aria-selected', String(selected)); tab.tabIndex = selected ? 0 : -1; if (selected && focus) tab.focus({ preventScroll: true }); });
        panels.forEach(panel => { panel.hidden = panel.dataset.whatsappPanel !== name; });
        pageRoot.dataset.section = name;
        modelos?.setActive(name === 'modelos');
    }
    tabs.forEach((tab, index) => {
        tab.addEventListener('click', () => selectTab(tab.dataset.whatsappTab));
        tab.addEventListener('keydown', event => {
            const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : event.key === 'ArrowRight' ? (index + 1) % tabs.length : event.key === 'ArrowLeft' ? (index + tabs.length - 1) % tabs.length : null;
            if (next == null) return; event.preventDefault(); selectTab(tabs[next].dataset.whatsappTab, true);
        });
    });
    document.querySelectorAll('[data-whatsapp-open-tab]').forEach(button => button.addEventListener('click', () => selectTab(button.dataset.whatsappOpenTab, true)));
    nextButton.addEventListener('click', () => selectTab(!verified || config?.status !== 'conectado' ? 'conexao' : !config.ativo ? 'avisos' : 'teste', true));
    selectTab('conexao');
    function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
    function controls() {
        const connected = config?.status === 'conectado', waiting = pending.has(config?.status), busy = action || loading || testing || suspended || modelos?.busy;
        manualRefresh.setBusy(busy);
        fields.disabled = !config || !verified || busy;
        document.getElementById('whatsapp-salvar').disabled = busy || !verified || !preferenceDirty;
        connectButton.hidden = connected;
        connectButton.disabled = !config || !verified || busy || waiting;
        const hasSession = Boolean(config?.sessionEnabled || config?.configurado);
        connectButton.textContent = config?.status === 'ocupado' ? 'Verificando sessão…' : waiting ? 'Conectando…' : hasSession ? 'Reconectar WhatsApp' : 'Conectar WhatsApp';
        disconnectButton.hidden = !hasSession && !waiting && !connected;
        disconnectButton.disabled = !config || !verified || busy || (!hasSession && !waiting && !connected);
        testButton.disabled = busy || !verified || !connected || !config?.ativo || Date.now() < cooldownUntil;
        document.getElementById('whatsapp-telefone').disabled = testing;
        clearTimeout(cooldownTimer); cooldownTimer = null;
        if (!disposed && !document.hidden && cooldownUntil > Date.now()) cooldownTimer = setTimeout(() => { if (!disposed) controls(); }, Math.max(0, cooldownUntil - Date.now()) + 50);
        nextButton.disabled = busy;
        pageRoot.classList.toggle('is-connected', connected && verified);
        pageRoot.classList.toggle('is-stale', !verified || suspended);
        pageRoot.dataset.nextTab = !verified || !connected ? 'conexao' : !config.ativo ? 'avisos' : 'teste';
        document.getElementById('whatsapp-pairing-guide').hidden = connected && verified;
        text('whatsapp-parear-titulo', !verified || suspended ? 'Conferindo conexão' : connected ? 'Número conectado' : config?.status === 'aguardando_qr' ? 'Leia o QR Code' : waiting ? 'Preparando conexão' : 'Conectar número');
        const summary = document.getElementById('whatsapp-avisos-resumo');
        const status = document.getElementById('whatsapp-status');
        const [statusLabel, statusClass] = verified && !suspended ? labels[config?.status] || labels.desconectado : [loading || suspended ? 'Verificando conexão…' : 'Não atualizado', 'st-neutro'];
        status.className = `badge ${statusClass}`; status.textContent = statusLabel;
        summary.textContent = !verified ? 'Aguardando consulta' : config?.ativo ? connected ? 'Avisos ativados' : 'Avisos aguardando conexão' : 'Avisos pausados';
        summary.className = `whatsapp-overview-preference ${verified && config?.ativo && connected ? 'is-enabled' : ''}`;
        text('whatsapp-next-title', !verified ? 'Confira o estado da conexão' : !connected ? waiting ? 'Finalize a conexão pelo celular' : 'Conecte o número da propriedade' : !config.ativo ? 'Escolha quando avisar a equipe' : 'Tudo pronto para conferir o envio');
        text('whatsapp-next-description', !verified ? 'Use Atualizar para consultar a situação do número.' : !connected ? waiting ? 'Abra Conexão para acompanhar o pareamento e ler o QR Code.' : 'O primeiro passo é conectar o WhatsApp usado pela casa.' : !config.ativo ? 'O número está conectado. Abra Avisos para ativar as notificações.' : 'Envie um teste ao seu número e confirme o recebimento no celular.');
        nextButton.textContent = !verified || !connected ? 'Ver conexão' : !config.ativo ? 'Configurar avisos' : 'Abrir teste de envio';
        text('whatsapp-teste-disponibilidade', !connected ? 'Conecte o número antes de enviar um teste.' : !config.ativo ? 'Ative os avisos e salve a preferência para testar.' : Date.now() < cooldownUntil ? 'Aguarde 30 segundos entre mensagens de teste.' : 'O teste será enviado apenas ao número informado.');
    }
    function renderQr() {
        clearTimeout(qrTimer);
        const waiting = config?.status === 'aguardando_qr', expiration = expiresAt == null ? NaN : new Date(expiresAt).getTime();
        const expired = Number.isFinite(expiration) && expiration <= Date.now();
        const valid = verified && !suspended && waiting && qr && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(qr) && !expired;
        qrImage.hidden = !valid;
        if (valid) { if (qrImage.getAttribute('src') !== qr) qrImage.src = qr; }
        else qrImage.removeAttribute('src');
        document.getElementById('whatsapp-qr-placeholder').hidden = Boolean(valid);
        const stage = document.getElementById('whatsapp-qr-stage');
        stage.classList.toggle('is-connected', verified && !suspended && config?.status === 'conectado');
        stage.setAttribute('aria-busy', String(loading || suspended || pending.has(config?.status) && !valid));
        const state = config?.status;
        text('whatsapp-qr-titulo', state === 'conectado' ? 'WhatsApp conectado' : expired && waiting ? 'O QR Code expirou' : pending.has(state) ? 'Preparando a conexão' : state === 'erro' ? 'Vamos tentar novamente?' : 'Conecte o WhatsApp da sua casa');
        text('whatsapp-qr-mensagem', state === 'conectado' ? 'Este número está pronto para enviar os avisos desta propriedade.' : state === 'ocupado' ? 'Esta sessão está sendo acompanhada. Aguarde a atualização do estado da conexão.' : expired && waiting ? 'Aguarde a renovação automática do código.' : pending.has(state) ? 'Mantenha esta página aberta. O QR Code aparecerá aqui assim que estiver disponível.' : state === 'erro' ? 'Confira a conexão de internet e inicie o pareamento novamente.' : 'Inicie a conexão para gerar o QR Code e escaneá-lo pelo celular.');
        if (!verified || suspended) { text('whatsapp-qr-titulo', loading || suspended ? 'Consultando a conexão' : 'Confira o estado da conexão'); text('whatsapp-qr-mensagem', loading || suspended ? 'Aguarde a confirmação do número para continuar.' : 'Use Atualizar para consultar novamente.'); }
        text('whatsapp-qr-validade', valid && Number.isFinite(expiration) ? `QR válido até ${new Date(expiration).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : waiting && verified && !suspended ? 'A renovação do QR é automática.' : '');
        if (valid && Number.isFinite(expiration)) qrTimer = setTimeout(() => { if (!disposed) renderQr(); }, Math.min(2_147_000_000, expiration - Date.now() + 20));
    }
    function show(value, fill = false) {
        if (!value || disposed) return;
        verified = true;
        config = { ...(config || {}), ...value };
        if (!labels[config.status]) config.status = 'desconectado';
        if (config.status !== 'aguardando_qr') { qr = null; expiresAt = null; }
        else {
            if (Object.hasOwn(value, 'qrDataUrl')) qr = value.qrDataUrl;
            if (Object.hasOwn(value, 'qrExpiresAt')) expiresAt = value.qrExpiresAt;
            else if (Object.hasOwn(value, 'qrExpiraEm')) expiresAt = value.qrExpiraEm;
        }
        const [label, cls] = labels[config.status], status = document.getElementById('whatsapp-status');
        status.className = `badge ${cls}`; status.textContent = label;
        text('whatsapp-nome', config.nomePerfil || 'WhatsApp da propriedade');
        text('whatsapp-numero', config.numero ? `${config.status === 'conectado' ? 'Número conectado' : 'Número da propriedade'}: ${config.numero}` : (config.sessionEnabled || config.configurado) ? 'A conexão desta propriedade foi iniciada.' : 'Nenhum número conectado a esta propriedade.');
        text('whatsapp-ultimo-envio', !config.ultimoEnvioEm ? 'Nenhum envio registrado.' : config.ultimoResultado === 'aceito' ? `Último envio aceito: ${dataHora(config.ultimoEnvioEm)}` : `Última tentativa: ${dataHora(config.ultimoEnvioEm)}`);
        error.hidden = !config.ultimoErro; error.textContent = config.ultimoErro || '';
        text('whatsapp-conexao-ajuda', config.status === 'conectado' ? 'Conexão confirmada. Você pode ativar os avisos para a equipe.' : 'O pareamento é feito com o número da própria propriedade.');
        text('whatsapp-avisos-status', config.ativo ? config.status === 'conectado' ? 'Os avisos desta propriedade estão ativados.' : 'Os avisos estão ativados, mas o número precisa estar conectado para enviar.' : config.status === 'conectado' ? 'Os avisos estão pausados. O número continua conectado.' : 'Os avisos estão pausados. Conecte o número quando quiser ativá-los.');
        if (fill || !preferenceDirty) { form.ativo.checked = Boolean(config.ativo); if (fill) preferenceDirty = false; }
        if (!pending.has(config.status)) { stopPolling(); text('whatsapp-poll-status', ''); }
        renderQr(); controls();
    }
    function schedule() {
        stopPolling();
        if (disposed || suspended || document.hidden || action || !pending.has(config?.status) || failures >= 3) return;
        text('whatsapp-poll-status', failures ? 'Tentando verificar a conexão novamente…' : 'A conexão é atualizada automaticamente enquanto esta página estiver visível.');
        pollTimer = setTimeout(() => readState(), failures || config.status === 'ocupado' ? 10_000 : 5_000);
    }
    function readState() {
        if (disposed || suspended || document.hidden || action || !pending.has(config?.status)) return Promise.resolve();
        const ticket = version;
        if (activeRead?.version === ticket) return activeRead.promise;
        const promise = (async () => {
            try {
                const value = await api.get('/whatsapp/estado');
                if (disposed || ticket !== version) return;
                failures = 0; show(value);
            } catch (e) {
                if (disposed || ticket !== version) return;
                failures++; error.textContent = e.message; error.hidden = false;
                if (failures >= 3) { verified = false; renderQr(); controls(); text('whatsapp-poll-status', 'Não foi possível acompanhar a conexão. Toque em Atualizar para tentar novamente.'); }
            } finally {
                if (activeRead?.version === ticket) activeRead = null;
                if (!disposed && ticket === version) schedule();
            }
        })();
        activeRead = { version: ticket, promise }; return promise;
    }
    async function load() {
        if (disposed || suspended) return;
        if (loading) return;
        if (action || testing) { reloadPending = true; return; }
        reloadPending = false; loading = true; verified = false; version++; stopPolling(); renderQr(); controls(); const ticket = version;
        try { const value = await api.get('/whatsapp/config'); if (disposed || ticket !== version) return; failures = 0; show(value); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { loading = false; controls(); if (reloadPending) await load(); else if (verified && pending.has(config?.status)) await readState(); } }
    }
    connectButton.addEventListener('click', async () => {
        if (connectButton.disabled) return;
        action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.post('/whatsapp/conectar', {}); if (disposed || ticket !== version) return; failures = 0; show({ status: 'conectando', ...value }); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { action = false; controls(); if (reloadPending) await load(); else await readState(); } }
    });
    disconnectButton.addEventListener('click', async () => {
        if (disconnectButton.disabled || !confirm('Desconectar o WhatsApp desta propriedade? Os avisos serão pausados e será necessário escanear um novo QR para reconectar.')) return;
        action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.post('/whatsapp/desconectar', {}); if (disposed || ticket !== version) return; show({ ...value, status: 'desconectado', configurado: false, sessionEnabled: false, ativo: false, numero: null, nomePerfil: null, qrDataUrl: null, qrExpiresAt: null }, true); toast('WhatsApp desconectado desta propriedade'); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { action = false; controls(); if (reloadPending) await load(); else schedule(); } }
    });
    form.ativo.addEventListener('change', () => { preferenceDirty = form.ativo.checked !== Boolean(config?.ativo); text('whatsapp-salvo', preferenceDirty ? 'Alteração pendente. Salve para aplicar.' : ''); controls(); });
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (action || loading || testing || suspended || !verified || !config || !preferenceDirty) return;
        const ativo = form.ativo.checked; action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.put('/whatsapp/config', { ativo }); if (disposed || ticket !== version) return; show(value, true); text('whatsapp-salvo', 'Preferência salva.'); toast('Preferência salva'); }
        catch (e) { if (!disposed && ticket === version) toast(e.message, true); }
        finally { if (!disposed && ticket === version) { action = false; controls(); if (reloadPending) await load(); else schedule(); } }
    });
    document.getElementById('form-whatsapp-teste').addEventListener('submit', async ev => {
        ev.preventDefault(); if (testButton.disabled) return;
        testing = true; cooldownUntil = Date.now() + 30_000; controls(); testButton.textContent = 'Enviando…';
        testStatus.textContent = 'Enviando a mensagem de teste…';
        try {
            const result = await api.post('/whatsapp/teste', { telefone: ev.currentTarget.telefone.value.trim() });
            if (disposed) return;
            if (!result.enviado) throw new Error(result.motivo || 'Não foi possível enviar o teste.');
            if (result.configuracao) show(result.configuracao);
            testStatus.textContent = 'Mensagem enviada pelo WhatsApp. Confira o recebimento no número informado.';
        } catch (e) { if (!disposed) { testStatus.textContent = e.message; toast(e.message, true); } }
        finally {
            testing = false; if (!disposed) { testButton.textContent = 'Enviar teste'; controls(); clearTimeout(cooldownTimer); cooldownTimer = setTimeout(() => { if (!disposed) controls(); }, Math.max(0, cooldownUntil - Date.now()) + 50); if (reloadPending) await load(); }
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { stopPolling(); if (pending.has(config?.status)) text('whatsapp-poll-status', 'Acompanhamento pausado enquanto esta página não estiver visível.'); }
        else if (!disposed) controls();
    });
    window.addEventListener('zanotto:suspend', () => { suspended = true; verified = false; reloadPending = true; stopPolling(); renderQr(); controls(); });
    window.addEventListener('zanotto:resume', event => { if (event.detail?.initial) return; suspended = false; failures = 0; void load(); });
    const dispose = () => { disposed = true; version++; stopPolling(); clearTimeout(qrTimer); clearTimeout(cooldownTimer); };
    window.addEventListener('pagehide', dispose);
    window.addEventListener('beforeunload', dispose);
    window.addEventListener('pageshow', event => { if (event.persisted) { disposed = false; suspended = true; verified = false; loading = false; action = false; testing = false; reloadPending = true; controls(); } });
    onReady(() => { modelos = createWhatsappModelos({ api, esc, toast, createWizard, onBusy: () => controls() }); modelos.setActive(pageRoot.dataset.section === 'modelos'); return load(); });
</script>
