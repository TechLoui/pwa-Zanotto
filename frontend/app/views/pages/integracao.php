<section class="casa-page integration-page">
    <div class="page-heading"><div><span class="eyebrow">CONECTADA À SUA OPERAÇÃO</span><h1>Integração Artax</h1><p class="muted">Mantenha quartos e limpezas em sintonia com a recepção.</p></div></div>

    <div class="card" id="status-integracao" aria-live="polite"><p class="muted">Carregando conexão da propriedade…</p></div>

    <form id="form-artax" class="card" autocomplete="off" style="max-width:760px">
        <h2 style="margin-top:0">Credenciais da propriedade</h2>
        <p class="muted" id="orientacao-artax">Use as credenciais existentes. Esta tela não gera nem troca chaves na Artax.</p>
        <fieldset id="campos-artax" disabled style="border:0;padding:0;margin:0;min-width:0" aria-describedby="orientacao-artax">
            <label for="artax-auth-mode">Forma de autenticação</label>
            <select id="artax-auth-mode" name="authMode" style="margin-bottom:24px">
                <option value="legacy">Client ID e Client Secret — credenciais atuais</option>
                <option value="api_key">API Key privada — quando já disponível</option>
            </select>

            <div data-artax-mode="legacy">
                <label for="artax-client-id">Client ID
                    <input id="artax-client-id" name="clientId" placeholder="Informe o Client ID existente" autocomplete="off" autocapitalize="none" spellcheck="false">
                </label>
                <label for="artax-client-secret">Client Secret
                    <input id="artax-client-secret" name="clientSecret" type="password" placeholder="Informe o Client Secret existente" autocomplete="new-password" spellcheck="false">
                </label>
            </div>
            <div data-artax-mode="api_key" hidden>
                <label for="artax-api-key">API Key privada
                    <input id="artax-api-key" name="apiKey" type="password" placeholder="Informe a API Key existente" autocomplete="new-password" spellcheck="false" disabled>
                </label>
            </div>

            <p class="muted" style="font-size:12px">As credenciais ficam criptografadas no servidor. Campos em branco preservam os dados já cadastrados.</p>
            <label class="check" style="margin:22px 0"><input type="checkbox" name="ativo"> Integração ativa</label>
            <div class="form-inline">
                <button type="submit" class="btn btn-primary">Salvar conexão</button>
                <button type="button" class="btn btn-outline" id="btn-sync" disabled>Sincronizar agora</button>
            </div>
        </fieldset>
    </form>

    <div class="card" style="max-width:760px">
        <span class="eyebrow">SINCRONIZAÇÃO AUTOMÁTICA</span>
        <h2 style="margin-top:0">Atualização automática</h2>
        <p class="muted">Os dados são sincronizados a cada <span id="intervalo-sync">5</span> minuto(s). O PWA limita seu consumo a <span id="limite-artax">30</span> requisições por minuto para reservar margem ao motor de reservas.</p>
    </div>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, dataHora } from '<?= asset('js/app.js') ?>';

    const form = document.getElementById('form-artax');
    const status = document.getElementById('status-integracao');
    const campos = document.getElementById('campos-artax');
    const sync = document.getElementById('btn-sync');
    let configuracaoSalva = null;

    function atualizarModo() {
        const mode = form.authMode.value;
        document.querySelectorAll('[data-artax-mode]').forEach(group => {
            const active = group.dataset.artaxMode === mode;
            group.hidden = !active;
            group.querySelectorAll('input').forEach(input => { input.disabled = !active; });
        });
        form.clientId.placeholder = configuracaoSalva?.clientId
            ? 'Já cadastrado, deixe vazio para manter' : 'Informe o Client ID existente';
        form.clientSecret.placeholder = configuracaoSalva?.clientSecret
            ? 'Já cadastrado, deixe vazio para manter' : 'Informe o Client Secret existente, ou deixe vazio para manter';
        form.apiKey.placeholder = configuracaoSalva?.apiKey
            ? 'Já cadastrada, deixe vazio para manter' : 'Informe a API Key existente, ou deixe vazio para manter';
    }
    form.authMode.addEventListener('change', atualizarModo);

    function mostrarStatus(c) {
        document.getElementById('intervalo-sync').textContent = Number(c.syncIntervalMin) || 5;
        document.getElementById('limite-artax').textContent = Number(c.limiteReqMin) || 30;
        sync.disabled = !c.configurado || !c.ativo;
        const modeName = c.authMode === 'api_key' ? 'API Key privada' : 'Client ID e Client Secret';
        status.innerHTML = !c.configurado
            ? '<span class="badge st-neutro">Aguardando configuração</span><p class="muted" style="margin:12px 0 0">Informe as credenciais existentes da propriedade para conectar a operação.</p>'
            : `<div class="barra-acoes"><span class="badge ${c.ativo ? 'st-limpo' : 'st-neutro'}">${c.ativo ? 'Integração ativa' : 'Integração inativa'}</span><span class="muted" style="font-size:12px">${modeName}</span></div>
               <p class="muted" style="margin:12px 0 0;font-size:12px">Última sincronização: ${dataHora(c.ultimoSyncEm)}</p>
               ${c.ultimoErro ? `<p class="erro" style="margin-top:12px">${esc(c.ultimoErro)}</p>` : ''}`;
    }

    async function carregar({ preencherFormulario = true } = {}) {
        const c = await api.get('/integracoes/artax');
        configuracaoSalva = c;
        mostrarStatus(c);
        if (preencherFormulario) {
            form.authMode.value = c.authMode === 'api_key' ? 'api_key' : 'legacy';
            // O backend retorna somente máscaras. Nunca use a máscara como credencial.
            form.clientId.value = '';
            form.ativo.checked = Boolean(c.ativo);
        }
        atualizarModo();
        campos.disabled = false;
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const mode = form.authMode.value;
        const body = { authMode: mode, ativo: form.ativo.checked };
        const fields = mode === 'legacy' ? ['clientId', 'clientSecret'] : ['apiKey'];
        for (const name of fields) {
            const value = form.elements.namedItem(name).value.trim();
            if (value && value !== '••••••••') body[name] = value;
        }
        campos.disabled = true;
        try {
            const c = await api.put('/integracoes/artax', body);
            configuracaoSalva = c;
            mostrarStatus(c);
            fields.forEach(name => { form.elements.namedItem(name).value = ''; });
            atualizarModo();
            toast('Conexão salva');
        } catch (e) { toast(e.message, true); }
        finally { campos.disabled = false; }
    });

    document.getElementById('btn-sync').addEventListener('click', async (ev) => {
        sync.disabled = true;
        try {
            const r = await api.post('/integracoes/artax/sincronizar', {});
            toast(r.erro || r.ignorada
                || `Sincronizado: ${r.quartos?.criados ?? 0} quarto(s) novo(s), ${r.limpezasCheckout + r.limpezasSujoArtax} limpeza(s) aberta(s)`,
                Boolean(r.erro));
            await carregar({ preencherFormulario: false });
        } catch (e) { toast(e.message, true); }
        finally { sync.disabled = !configuracaoSalva?.configurado || !configuracaoSalva?.ativo; }
    });

    onReady(() => carregar().catch(e => {
        status.textContent = 'Não foi possível carregar a conexão. Atualize a página para tentar novamente.';
        toast(e.message, true);
    }));
</script>
