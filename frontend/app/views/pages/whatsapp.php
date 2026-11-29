<section class="casa-page whatsapp-page">
    <div class="page-heading"><div><span class="eyebrow">SUA EQUIPE CONECTADA</span><h1>WhatsApp</h1><p class="muted">Conecte o número da propriedade para enviar os avisos da equipe.</p></div><button type="button" class="btn btn-secundario" id="whatsapp-atualizar" disabled>Atualizar</button></div>
    <div class="section-links"><a href="/usuarios">WhatsApp da equipe</a><a href="/configuracoes">Configurações da propriedade</a></div>
    <div class="whatsapp-overview card" aria-live="polite">
        <?= icon('whatsapp', 'whatsapp-heading-icon') ?>
        <div class="whatsapp-account"><span class="badge st-neutro" id="whatsapp-status">Carregando…</span><h2 id="whatsapp-nome">WhatsApp da propriedade</h2><p class="muted" id="whatsapp-numero">Consultando conexão…</p></div>
        <p class="whatsapp-feedback muted" id="whatsapp-ultimo-envio"></p>
    </div>
    <p class="erro whatsapp-error" id="whatsapp-erro" role="alert" hidden></p>
    <div class="whatsapp-grid">
        <section class="card whatsapp-pairing" aria-labelledby="whatsapp-parear-titulo">
            <div class="whatsapp-pairing-heading"><div><h2 id="whatsapp-parear-titulo">Conectar pelo celular</h2><p class="muted" id="whatsapp-conexao-ajuda">Aguardando o estado da conexão.</p></div><?= icon('whatsapp', 'whatsapp-pairing-icon') ?></div>
            <div class="whatsapp-qr-stage" id="whatsapp-qr-stage" aria-busy="false">
                <div class="whatsapp-qr-placeholder" id="whatsapp-qr-placeholder"><strong id="whatsapp-qr-titulo">Conecte o WhatsApp da sua casa</strong><p id="whatsapp-qr-mensagem">O QR Code aparece aqui depois de iniciar a conexão.</p></div>
                <img id="whatsapp-qr" width="280" height="280" alt="QR Code para conectar o WhatsApp desta propriedade" hidden>
            </div>
            <p class="whatsapp-note muted" id="whatsapp-qr-validade" role="status"></p>
            <div class="form-actions whatsapp-connect-actions"><button type="button" class="btn btn-primary" id="whatsapp-conectar" disabled>Conectar WhatsApp</button><button type="button" class="btn btn-secundario" id="whatsapp-desconectar" disabled>Desconectar</button></div>
            <p class="whatsapp-note muted" id="whatsapp-poll-status" role="status"></p>
            <ol class="whatsapp-instructions"><li>Abra o WhatsApp no celular que será usado pela propriedade.</li><li>Entre em <strong>Aparelhos conectados</strong> e toque em <strong>Conectar um aparelho</strong>.</li><li>Aponte a câmera do celular para o QR Code e aguarde a confirmação nesta tela.</li></ol>
            <p class="whatsapp-note muted">O QR se renova automaticamente enquanto o pareamento está aberto. Ao desconectar, somente a sessão desta propriedade é removida.</p>
        </section>
        <div class="whatsapp-side">
            <form class="card whatsapp-form" id="form-whatsapp">
                <h2>Avisos para a equipe</h2><p class="muted">Após conectar, os avisos informam o quarto, o serviço e as observações da tarefa.</p>
                <fieldset id="whatsapp-campos" disabled><label class="checkbox-label"><input type="checkbox" name="ativo">Ativar avisos de novos serviços</label><p class="whatsapp-note muted" id="whatsapp-avisos-status">Conecte o número antes de enviar avisos.</p><div class="form-actions"><button type="submit" class="btn btn-primary" id="whatsapp-salvar">Salvar preferência</button><span class="muted" id="whatsapp-salvo" role="status"></span></div></fieldset>
            </form>
            <form class="card whatsapp-form" id="form-whatsapp-teste">
                <h2>Conferir o recebimento</h2><p class="muted">Envie uma mensagem de teste somente para o número informado abaixo.</p>
                <label for="whatsapp-telefone">WhatsApp com DDD<input id="whatsapp-telefone" name="telefone" type="tel" inputmode="tel" maxlength="24" placeholder="(62) 99999-9999" autocomplete="tel" required></label>
                <button type="submit" class="btn btn-secundario" id="whatsapp-testar" disabled>Enviar teste</button>
                <p class="whatsapp-note muted" id="whatsapp-teste-disponibilidade">Conecte o número e ative os avisos para testar.</p><p class="whatsapp-note muted" id="whatsapp-teste-status" role="status"></p>
            </form>
            <div class="card whatsapp-help"><h2>O número de cada casa</h2><p>Cada propriedade tem sua própria conexão. Ao trocar a propriedade no painel, você acessa a sessão correspondente.</p><p>Os números que recebem os avisos são cadastrados em <a href="/usuarios">Equipe</a>.</p></div>
        </div>
    </div>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, dataHora } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-whatsapp'), fields = document.getElementById('whatsapp-campos');
    const connectButton = document.getElementById('whatsapp-conectar'), disconnectButton = document.getElementById('whatsapp-desconectar');
    const refreshButton = document.getElementById('whatsapp-atualizar'), testButton = document.getElementById('whatsapp-testar');
    const error = document.getElementById('whatsapp-erro'), qrImage = document.getElementById('whatsapp-qr');
    const testStatus = document.getElementById('whatsapp-teste-status'), pollStatus = document.getElementById('whatsapp-poll-status');
    const pending = new Set(['conectando', 'aguardando_qr', 'reconectando', 'ocupado']);
    const labels = { desconectado: ['Desconectado', 'st-neutro'], conectando: ['Conectando', 'st-andamento'], aguardando_qr: ['Aguardando leitura do QR', 'st-andamento'], conectado: ['Conectado', 'st-limpo'], reconectando: ['Reconectando', 'st-andamento'], ocupado: ['Conexão em uso', 'st-andamento'], erro: ['Falha na conexão', 'st-sujo'] };
    let config = null, action = false, testing = false, loading = false, disposed = false, version = 0;
    let pollTimer, qrTimer, cooldownTimer, cooldownUntil = 0, failures = 0, activeRead = null;
    let qr = null, expiresAt = null, preferenceDirty = false;
    const text = (id, value) => document.getElementById(id).textContent = value;
    function stopPolling() { clearTimeout(pollTimer); pollTimer = null; }
    function controls() {
        const connected = config?.status === 'conectado', waiting = pending.has(config?.status), busy = action || loading || testing;
        refreshButton.disabled = busy;
        fields.disabled = !config || busy;
        connectButton.hidden = connected;
        connectButton.disabled = !config || busy || waiting;
        const hasSession = Boolean(config?.sessionEnabled || config?.configurado);
        connectButton.textContent = config?.status === 'ocupado' ? 'Verificando sessão…' : waiting ? 'Conectando…' : hasSession ? 'Reconectar WhatsApp' : 'Conectar WhatsApp';
        disconnectButton.disabled = !config || busy || (!hasSession && !waiting && !connected);
        testButton.disabled = busy || !connected || !config?.ativo || Date.now() < cooldownUntil;
        text('whatsapp-teste-disponibilidade', !connected ? 'Conecte o número antes de enviar um teste.' : !config.ativo ? 'Ative os avisos e salve a preferência para testar.' : Date.now() < cooldownUntil ? 'Aguarde 30 segundos entre mensagens de teste.' : 'O teste será enviado apenas ao número informado.');
    }
    function renderQr() {
        clearTimeout(qrTimer);
        const waiting = config?.status === 'aguardando_qr', expiration = expiresAt == null ? NaN : new Date(expiresAt).getTime();
        const expired = Number.isFinite(expiration) && expiration <= Date.now();
        const valid = waiting && qr && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(qr) && !expired;
        qrImage.hidden = !valid;
        if (valid) { if (qrImage.getAttribute('src') !== qr) qrImage.src = qr; }
        else qrImage.removeAttribute('src');
        document.getElementById('whatsapp-qr-placeholder').hidden = Boolean(valid);
        const stage = document.getElementById('whatsapp-qr-stage');
        stage.classList.toggle('is-connected', config?.status === 'conectado');
        stage.setAttribute('aria-busy', String(pending.has(config?.status) && !valid));
        const state = config?.status;
        text('whatsapp-qr-titulo', state === 'conectado' ? 'WhatsApp conectado' : expired && waiting ? 'O QR Code expirou' : pending.has(state) ? 'Preparando a conexão' : state === 'erro' ? 'Vamos tentar novamente?' : 'Conecte o WhatsApp da sua casa');
        text('whatsapp-qr-mensagem', state === 'conectado' ? 'Este número está pronto para enviar os avisos desta propriedade.' : state === 'ocupado' ? 'Esta sessão está sendo acompanhada. Aguarde a atualização do estado da conexão.' : expired && waiting ? 'Aguarde a renovação automática do código.' : pending.has(state) ? 'Mantenha esta página aberta. O QR Code aparecerá aqui assim que estiver disponível.' : state === 'erro' ? 'Confira a conexão de internet e inicie o pareamento novamente.' : 'Inicie a conexão para gerar o QR Code e escaneá-lo pelo celular.');
        text('whatsapp-qr-validade', valid && Number.isFinite(expiration) ? `QR válido até ${new Date(expiration).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}.` : waiting ? 'A renovação do QR é automática.' : '');
        if (valid && Number.isFinite(expiration)) qrTimer = setTimeout(() => { if (!disposed) renderQr(); }, Math.min(2_147_000_000, expiration - Date.now() + 20));
    }
    function show(value, fill = false) {
        if (!value || disposed) return;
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
        if (disposed || document.hidden || action || !pending.has(config?.status) || failures >= 3) return;
        text('whatsapp-poll-status', failures ? 'Tentando verificar a conexão novamente…' : 'A conexão é atualizada automaticamente enquanto esta página estiver visível.');
        pollTimer = setTimeout(() => readState(), failures || config.status === 'ocupado' ? 10_000 : 5_000);
    }
    function readState() {
        if (disposed || document.hidden || action || !pending.has(config?.status)) return Promise.resolve();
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
                if (failures >= 3) text('whatsapp-poll-status', 'Não foi possível acompanhar a conexão. Toque em Atualizar para tentar novamente.');
            } finally {
                if (activeRead?.version === ticket) activeRead = null;
                if (!disposed && ticket === version) schedule();
            }
        })();
        activeRead = { version: ticket, promise }; return promise;
    }
    async function load() {
        if (disposed || action || testing || loading) return;
        loading = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.get('/whatsapp/config'); if (disposed || ticket !== version) return; failures = 0; show(value, true); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { loading = false; controls(); if (pending.has(config?.status)) await readState(); } }
    }
    refreshButton.addEventListener('click', () => load());
    connectButton.addEventListener('click', async () => {
        if (connectButton.disabled) return;
        action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.post('/whatsapp/conectar', {}); if (disposed || ticket !== version) return; failures = 0; show({ status: 'conectando', ...value }); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { action = false; controls(); await readState(); } }
    });
    disconnectButton.addEventListener('click', async () => {
        if (disconnectButton.disabled || !confirm('Desconectar o WhatsApp desta propriedade? Os avisos serão pausados e será necessário escanear um novo QR para reconectar.')) return;
        action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.post('/whatsapp/desconectar', {}); if (disposed || ticket !== version) return; show({ ...value, status: 'desconectado', configurado: false, sessionEnabled: false, ativo: false, numero: null, nomePerfil: null, qrDataUrl: null, qrExpiresAt: null }, true); toast('WhatsApp desconectado desta propriedade'); }
        catch (e) { if (!disposed && ticket === version) { error.textContent = e.message; error.hidden = false; toast(e.message, true); } }
        finally { if (!disposed && ticket === version) { action = false; controls(); schedule(); } }
    });
    form.ativo.addEventListener('change', () => { preferenceDirty = true; text('whatsapp-salvo', ''); });
    form.addEventListener('submit', async ev => {
        ev.preventDefault(); if (action || loading || testing || !config) return;
        const ativo = form.ativo.checked; action = true; version++; stopPolling(); controls(); const ticket = version;
        try { const value = await api.put('/whatsapp/config', { ativo }); if (disposed || ticket !== version) return; show(value, true); text('whatsapp-salvo', 'Preferência salva.'); toast('Preferência salva'); }
        catch (e) { if (!disposed && ticket === version) toast(e.message, true); }
        finally { if (!disposed && ticket === version) { action = false; controls(); schedule(); } }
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
            testing = false; if (!disposed) { testButton.textContent = 'Enviar teste'; controls(); clearTimeout(cooldownTimer); cooldownTimer = setTimeout(() => { if (!disposed) controls(); }, Math.max(0, cooldownUntil - Date.now()) + 50); }
        }
    });
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) { stopPolling(); if (pending.has(config?.status)) text('whatsapp-poll-status', 'Acompanhamento pausado enquanto esta página não estiver visível.'); }
        else if (!disposed && pending.has(config?.status)) { failures = 0; readState(); }
    });
    const dispose = () => { disposed = true; version++; stopPolling(); clearTimeout(qrTimer); clearTimeout(cooldownTimer); };
    window.addEventListener('pagehide', dispose);
    window.addEventListener('beforeunload', dispose);
    window.addEventListener('pageshow', event => { if (event.persisted) { disposed = false; loading = false; action = false; testing = false; load(); } });
    onReady(() => load());
</script>
