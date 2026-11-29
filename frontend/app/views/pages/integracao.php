<section>
    <h1>Integração Artax</h1>

    <div class="card" id="status-integracao"><p class="muted">Carregando…</p></div>

    <form id="form-artax" class="card" autocomplete="off">
        <label>API Key privada
            <input name="apiKey" type="password" placeholder="Deixe em branco para manter a atual">
        </label>
        <p class="muted">Gerada no Artax em <strong>Configurações da API</strong>. Fica criptografada no servidor.</p>

        <label>Client ID (opcional)
            <input name="clientId" placeholder="Só se o Artax ainda usar o formato legado">
        </label>

        <label class="check"><input type="checkbox" name="ativo"> Integração ativa</label>
        <div class="form-inline">
            <button class="btn btn-primary">Salvar</button>
            <button type="button" class="btn btn-link" id="btn-sync">Sincronizar agora</button>
        </div>
    </form>

    <div class="card">
        <h2>Webhook (check-out em tempo real)</h2>
        <p>Cadastre esta URL no Artax em <strong>Configurações da API → Webhook</strong> e clique em <em>Test</em>:</p>
        <p><code id="webhook-url">-</code> <button type="button" class="btn btn-link" id="btn-copiar">Copiar</button></p>
        <p class="muted">Sem o webhook o app ainda funciona: ele consulta o Artax a cada poucos minutos.</p>
    </div>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, dataHora } from '/assets/js/app.js';

    const form = document.getElementById('form-artax');
    const status = document.getElementById('status-integracao');

    function mostrarStatus(c) {
        document.getElementById('webhook-url').textContent = c.webhookUrl || '-';
        status.innerHTML = !c.configurado
            ? '<p>Integração ainda não configurada.</p>'
            : `<p><strong>${c.ativo ? 'Ativa' : 'Inativa'}</strong> · último sync: ${dataHora(c.ultimoSyncEm)}
                · último webhook: ${c.ultimoWebhookEm ? `${dataHora(c.ultimoWebhookEm)} (${esc(c.ultimoWebhookEvento)})` : 'nenhum'}</p>
               ${c.ultimoErro ? `<p class="erro">${esc(c.ultimoErro)}</p>` : ''}`;
    }

    async function carregar() {
        const c = await api.get('/integracoes/artax');
        mostrarStatus(c);
        form.clientId.value = c.clientId || '';
        form.ativo.checked = Boolean(c.ativo);
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const body = { clientId: form.clientId.value, ativo: form.ativo.checked };
        if (form.apiKey.value) body.apiKey = form.apiKey.value;
        try {
            mostrarStatus(await api.put('/integracoes/artax', body));
            form.apiKey.value = '';
            toast('Integração salva');
        } catch (e) { toast(e.message, true); }
    });

    document.getElementById('btn-sync').addEventListener('click', async (ev) => {
        ev.target.disabled = true;
        try {
            const r = await api.post('/integracoes/artax/sincronizar', {});
            toast(r.erro || r.ignorada
                || `Sincronizado: ${r.quartos?.criados ?? 0} quarto(s) novo(s), ${r.limpezasCheckout + r.limpezasSujoArtax} limpeza(s) aberta(s)`,
                Boolean(r.erro));
            carregar();
        } catch (e) { toast(e.message, true); }
        ev.target.disabled = false;
    });

    document.getElementById('btn-copiar').addEventListener('click', async () => {
        await navigator.clipboard.writeText(document.getElementById('webhook-url').textContent);
        toast('URL copiada');
    });

    onReady(() => carregar().catch(e => toast(e.message, true)));
</script>
