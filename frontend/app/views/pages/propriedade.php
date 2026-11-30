<section class="casa-page brand-page">
    <h1 class="sr-only">Perfil da propriedade</h1>
    <form id="form-marca" class="card editorial-form" style="max-width:720px">
        <h2 data-property-name>Sua propriedade</h2><p class="muted">Sem logo, usamos o laranja padrão.</p>
        <div class="brand-editor" id="editor-marca">
            <div class="brand-preview"><img data-brand-preview alt="Prévia da logo" width="160" height="80"><span data-brand-sample class="badge" style="color:white">Laranja padrão</span></div>
            <label>Logo da propriedade (opcional)<input data-brand-file type="file" accept="image/png,image/jpeg,image/webp"></label>
            <p data-brand-status class="muted" role="status">PNG, JPEG ou WebP. A logo é otimizada antes do envio.</p>
            <button data-brand-remove class="btn btn-secundario" type="button">Remover logo</button>
        </div>
        <div class="barra-acoes" style="margin-top:24px"><button class="btn btn-primary" id="salvar-marca" disabled>Salvar perfil</button><span id="marca-salva" role="status" class="muted"></span></div>
    </form>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, state, toast, employeeCanManage } from '<?= asset('js/app.js') ?>';
    import { createBrandEditor, applyBrand } from '<?= asset('js/brand.js') ?>';
    let editor;
    const button = document.getElementById('salvar-marca');
    onReady(() => {
        if (!employeeCanManage(state.usuario, 'propriedade')) return;
        document.querySelector('[data-property-name]').textContent = state.empresa.nome;
        editor = createBrandEditor(document.getElementById('editor-marca'), state.empresa.branding);
        button.disabled = false;
    });
    document.getElementById('form-marca').addEventListener('submit', async ev => {
        ev.preventDefault(); if (!employeeCanManage(state.usuario, 'propriedade') || !editor) return; button.disabled = true;
        try {
            const { branding } = await api.put('/marca', editor.value());
            state.empresa.branding = branding; applyBrand(state.empresa);
            document.getElementById('marca-salva').textContent = 'Logo e cores atualizadas para esta propriedade.'; toast('Perfil salvo');
        } catch (e) { toast(e.message, true); }
        finally { button.disabled = false; }
    });
</script>
