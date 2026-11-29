<section class="casa-page properties-page">
    <h1 class="sr-only">Propriedades</h1>
    <div class="page-actions"><button type="button" class="btn btn-primary" id="cadastrar-propriedade" aria-haspopup="dialog" aria-controls="nova-propriedade">Cadastrar propriedade</button></div>

    <dialog class="dialog registration-dialog wizard-dialog casa-page" id="nova-propriedade" aria-labelledby="titulo-nova-propriedade">
      <div class="dialog-heading"><h2 id="titulo-nova-propriedade">Cadastrar propriedade</h2><button type="button" class="btn btn-link" id="fechar-propriedade">Fechar</button></div>
      <form id="form-empresa" method="post" class="settings-form">
        <ol class="wizard-steps" aria-label="Etapas do cadastro"><li data-wizard-label>Propriedade</li><li data-wizard-label>Identidade</li><li data-wizard-label>Revisão</li></ol>
        <p data-wizard-progress aria-live="polite"></p>
        <section data-wizard-step>
        <h3>Dados da propriedade</h3>
        <div class="form-grid">
            <label>Nome da propriedade<input name="nome" maxlength="120" placeholder="Ex.: Casa Zanotto" required></label>
            <label>CNPJ (opcional)<input name="documento" maxlength="30" placeholder="00.000.000/0001-00"></label>
        </div>
        </section>
        <section data-wizard-step hidden>
        <h3>A identidade da sua casa</h3><p class="muted">Anexe a logo para definir as cores automaticamente. Sem logo, usamos o laranja padrão.</p>
        <div class="brand-editor" id="editor-empresa">
            <div class="brand-preview"><img data-brand-preview alt="Prévia da logo" width="160" height="80"><span data-brand-sample class="badge" style="color:white">Laranja padrão</span></div>
            <label>Logo da propriedade<input data-brand-file type="file" accept="image/png,image/jpeg,image/webp"></label>
            <p data-brand-status class="muted" role="status">PNG, JPEG ou WebP. A logo é otimizada antes do envio.</p>
            <button data-brand-remove class="btn btn-secundario" type="button">Remover logo</button>
        </div>
        </section>
        <section data-wizard-step hidden>
            <h3>Confira antes de cadastrar</h3>
            <dl class="wizard-review"><div><dt>Propriedade</dt><dd id="revisao-propriedade-nome"></dd></div><div><dt>CNPJ</dt><dd id="revisao-propriedade-documento"></dd></div><div><dt>Identidade visual</dt><dd><img id="revisao-propriedade-logo" alt="Logo da nova propriedade" hidden><span id="revisao-propriedade-marca"></span></dd></div></dl>
            <p class="wizard-review-note">A propriedade será cadastrada com estes dados. Depois, você poderá configurar os serviços e conectar o Artax.</p>
        </section>
        <footer class="form-actions wizard-actions"><p id="empresa-status" class="registration-error" role="status"></p><button type="button" class="btn btn-secundario" data-wizard-back>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button class="btn btn-primary" type="submit" data-wizard-submit hidden>Cadastrar propriedade</button><button type="button" class="btn btn-secundario" data-wizard-cancel id="cancelar-propriedade">Cancelar</button></footer>
      </form>
    </dialog>

    <table class="table responsive-table property-table">
        <thead><tr><th scope="col">Propriedade</th><th scope="col">Documento</th><th scope="col">Status</th><th scope="col">Ações</th></tr></thead>
        <tbody id="lista-empresas"><tr><td colspan="4">Carregando…</td></tr></tbody>
    </table>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc } from '<?= asset('js/app.js') ?>';
    import { createBrandEditor } from '<?= asset('js/brand.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';

    const tbody = document.getElementById('lista-empresas');
    const form = document.getElementById('form-empresa');
    const dialog = document.getElementById('nova-propriedade'), trigger = document.getElementById('cadastrar-propriedade');
    const editorRoot = document.getElementById('editor-empresa'), editor = createBrandEditor(editorRoot);
    const closeButton = document.getElementById('fechar-propriedade'), cancelButton = document.getElementById('cancelar-propriedade');
    const status = document.getElementById('empresa-status');
    let salvando = false;
    const ocupado = () => salvando || editorRoot.getAttribute('aria-busy') === 'true';
    const wizard = createWizard(form, {
        dialog, errorElement: status,
        validateStep(index) {
            if (index === 0 && !form.elements.nome.value.trim()) return 'Informe o nome da propriedade.';
            if (index === 1) { try { editor.value(); } catch (error) { return error.message; } }
            return true;
        },
        onReview() {
            const brand = editor.value(), image = document.getElementById('revisao-propriedade-logo');
            document.getElementById('revisao-propriedade-nome').textContent = form.elements.nome.value.trim();
            document.getElementById('revisao-propriedade-documento').textContent = form.elements.documento.value.trim() || 'Não informado';
            image.hidden = !brand.logoDataUrl;
            if (brand.logoDataUrl) image.src = brand.logoDataUrl; else image.removeAttribute('src');
            document.getElementById('revisao-propriedade-marca').textContent = brand.logoDataUrl ? 'Logo anexada · cores definidas automaticamente.' : 'Sem logo · laranja padrão.';
        },
    });
    function controles() { closeButton.disabled = cancelButton.disabled = ocupado(); trigger.disabled = salvando; wizard.setBusy(ocupado()); }
    function fechar() { if (!ocupado()) dialog.close(); }
    trigger.addEventListener('click', () => {
        if (dialog.open || ocupado()) return;
        editorRoot.querySelector('[data-brand-remove]').click(); form.reset();
        editorRoot.querySelector('[data-brand-status]').textContent = 'PNG, JPEG ou WebP. A logo é otimizada antes do envio.';
        wizard.reset(); dialog.showModal(); form.elements.nome.focus();
    });
    closeButton.addEventListener('click', fechar);
    cancelButton.addEventListener('click', fechar);
    dialog.addEventListener('cancel', event => { if (ocupado()) event.preventDefault(); });
    dialog.addEventListener('close', () => trigger.focus());
    new MutationObserver(controles).observe(editorRoot, { attributes: true, attributeFilter: ['aria-busy'] });

    async function carregar() {
        const lista = await api.get('/empresas');
        tbody.innerHTML = lista.length
            ? lista.map(e => `<tr><td class="cell-title" data-label="Propriedade"><strong>${esc(e.nome)}</strong></td><td data-label="Documento">${esc(e.documento || 'Não informado')}</td><td data-label="Situação"><span class="badge ${e.ativo ? 'st-limpo' : 'st-neutro'}">${e.ativo ? 'Ativa' : 'Inativa'}</span></td>
                <td class="cell-actions">${e.ativo ? `<button class="btn btn-secundario" data-gerenciar="${esc(e.id)}">Abrir propriedade</button><button class="btn btn-secundario" data-perfil="${esc(e.id)}">Editar perfil</button>` : ''}</td></tr>`).join('')
            : '<tr><td colspan="4">Nenhuma propriedade cadastrada. Comece adicionando seu primeiro hotel.</td></tr>';
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        if (ocupado() || !wizard.isLast()) return;
        let body;
        try { body = { ...Object.fromEntries(new FormData(form)), branding: editor.value() }; }
        catch (e) { status.textContent = e.message; toast(e.message, true); return; }
        salvando = true; status.textContent = 'Cadastrando propriedade…';
        const inputs = [...form.querySelectorAll('input,textarea,select,button')].map(el => [el, el.disabled]);
        inputs.forEach(([el]) => el.disabled = true); controles(); form.setAttribute('aria-busy', 'true');
        try {
            const data = await api.post('/empresas', body);
            localStorage.setItem('empresaAtiva', data.id);
            location.href = '/propriedade';
        } catch (e) {
            salvando = false; inputs.forEach(([el, disabled]) => el.disabled = disabled); controles(); form.setAttribute('aria-busy', 'false');
            status.textContent = e.message; toast(e.message, true);
        }
    });

    // Super admin escolhe a empresa ativa; api.js envia como X-Empresa-Id
    tbody.addEventListener('click', (ev) => {
        const button = ev.target.closest('[data-gerenciar], [data-perfil]');
        if (!button) return;
        localStorage.setItem('empresaAtiva', button.dataset.gerenciar || button.dataset.perfil);
        location.href = button.hasAttribute('data-perfil') ? '/propriedade' : '/';
    });

    onReady(({ usuario }) => {
        const url = new URL(location.href);
        if (usuario.role === 'super_admin' && url.searchParams.get('cadastrar') === '1') {
            url.searchParams.delete('cadastrar'); history.replaceState(history.state, '', url);
            trigger.click();
        }
        carregar().catch(e => toast(e.message, true));
    });
</script>
