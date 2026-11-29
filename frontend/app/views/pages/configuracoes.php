<section class="casa-page settings-page">
    <div class="page-heading"><div><span class="eyebrow">DO JEITO DA NOSSA CASA</span><h1>Configurações</h1><p class="muted">Defina as regras e organize a operação da propriedade.</p></div></div>
    <div class="settings-layout">
        <section class="card conference-settings" aria-labelledby="titulo-conferencia">
            <div class="settings-section-heading"><?= icon('services') ?><div><h2 id="titulo-conferencia">Conferência dos serviços</h2><p class="muted">Registro obrigatório ao concluir uma limpeza ou arrumação.</p></div></div>
            <form id="form-conferencia" method="post" action="/configuracoes">
                <fieldset id="campos-conferencia" disabled>
                    <label for="min-fotos-conferencia">Quantidade mínima de fotos<input id="min-fotos-conferencia" type="number" name="minFotosConclusao" min="0" max="10" step="1" required aria-describedby="ajuda-conferencia"></label>
                    <p class="muted" id="ajuda-conferencia">A regra vale para todos os quartos e serviços desta propriedade. De 0 a 10 fotos; zero deixa o envio opcional.</p>
                </fieldset>
                <p id="status-conferencia" class="settings-save-status muted" role="status">Carregando a regra de conferência…</p>
                <div class="form-actions"><button class="btn btn-primary" type="submit" id="salvar-conferencia" disabled>Salvar configuração</button><button type="button" class="btn btn-secundario" id="tentar-conferencia" hidden>Tentar novamente</button></div>
            </form>
        </section>
        <aside class="settings-links" aria-label="Outras configurações">
            <a class="card settings-link" href="/configuracoes/servicos"><?= icon('services') ?><span><strong>Catálogo de serviços</strong><small>Limpeza, arrumação, disponibilidade e preços.</small></span><span class="settings-link-action">Abrir</span></a>
            <a class="card settings-link" href="/propriedade"><?= icon('brand') ?><span><strong>Perfil da propriedade</strong><small>Logo da casa e cores do sistema.</small></span><span class="settings-link-action">Abrir</span></a>
            <a class="card settings-link" href="/whatsapp"><?= icon('whatsapp') ?><span><strong>WhatsApp</strong><small>Conexão do número e avisos para a equipe.</small></span><span class="settings-link-action">Abrir</span></a>
            <a class="card settings-link" href="/integracao"><?= icon('integration') ?><span><strong>Integração Artax</strong><small>Conexão e importação dos quartos da propriedade.</small></span><span class="settings-link-action">Abrir</span></a>
        </aside>
    </div>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast } from '<?= asset('js/app.js') ?>';
    const form = document.getElementById('form-conferencia');
    const fields = document.getElementById('campos-conferencia');
    const save = document.getElementById('salvar-conferencia');
    const retry = document.getElementById('tentar-conferencia');
    const status = document.getElementById('status-conferencia');
    let busy = false, loaded = false;
    function working(value) {
        busy = value; form.setAttribute('aria-busy', String(value));
        fields.disabled = value || !loaded; save.disabled = value || !loaded; retry.disabled = value;
    }
    async function load() {
        if (busy) return;
        working(true); retry.hidden = true; status.classList.remove('erro'); status.textContent = 'Carregando a regra de conferência…';
        try {
            const rule = await api.get('/limpezas/regras');
            const minimum = Number(rule.minFotosConclusao);
            if (!Number.isInteger(minimum) || minimum < 0 || minimum > 10) throw new Error('A configuração recebida é inválida. Tente novamente.');
            form.minFotosConclusao.value = minimum; loaded = true;
            status.textContent = 'Configuração geral da propriedade.';
        } catch (error) { loaded = false; status.classList.add('erro'); status.textContent = error.message; retry.hidden = false; }
        finally { working(false); }
    }
    form.addEventListener('submit', async event => {
        event.preventDefault(); if (busy || !loaded || !form.reportValidity()) return;
        const minimum = Number(form.minFotosConclusao.value);
        if (!Number.isInteger(minimum) || minimum < 0 || minimum > 10) return toast('Informe uma quantidade inteira de 0 a 10 fotos.', true);
        working(true); status.classList.remove('erro'); status.textContent = 'Salvando configuração…';
        try {
            const rule = await api.put('/limpezas/regras', { minFotosConclusao: minimum });
            form.minFotosConclusao.value = rule.minFotosConclusao;
            status.textContent = 'Configuração salva para todos os quartos e serviços desta propriedade.';
            toast('Conferência atualizada');
        } catch (error) { status.classList.add('erro'); status.textContent = error.message; }
        finally { working(false); }
    });
    retry.addEventListener('click', load);
    onReady(load);
</script>
