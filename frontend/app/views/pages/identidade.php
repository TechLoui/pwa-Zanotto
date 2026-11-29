<section class="casa-page brand-page">
    <div class="page-heading"><div><p class="eyebrow">Sua propriedade, sua marca</p><h1>Identidade visual</h1><p class="muted">Personalize a experiência da sua equipe e dos seus hóspedes.</p></div></div>
    <form id="form-marca" class="card editorial-form" style="max-width:720px">
        <h2>Marca da propriedade</h2><p class="muted">Envie sua logo. Identificamos uma cor principal automaticamente e você pode ajustá-la.</p>
        <div class="brand-editor" id="editor-marca">
            <div class="brand-preview"><img data-brand-preview alt="Prévia da logo" width="160" height="80"><span data-brand-sample class="badge" style="color:white">Sua cor</span></div>
            <label>Logo da propriedade<input data-brand-file type="file" accept="image/png,image/jpeg,image/webp"></label>
            <label>Cor principal<input data-brand-color type="color" value="#b9470b"></label>
            <p data-brand-status class="muted" role="status">PNG, JPEG ou WebP. A logo é otimizada antes do envio.</p>
            <button data-brand-remove class="btn btn-secundario" type="button">Remover logo</button>
        </div>
        <div class="barra-acoes" style="margin-top:24px"><button class="btn btn-primary" id="salvar-marca" disabled>Salvar identidade</button><span id="marca-salva" role="status" class="muted"></span></div>
    </form>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, state, toast } from '/assets/js/app.js';
    import { createBrandEditor, applyBrand } from '/assets/js/brand.js';
    let editor;
    const button = document.getElementById('salvar-marca');
    onReady(() => { editor = createBrandEditor(document.getElementById('editor-marca'), state.empresa?.branding); button.disabled = false; });
    document.getElementById('form-marca').addEventListener('submit', async ev => {
        ev.preventDefault(); button.disabled = true;
        try {
            const { branding } = await api.put('/marca', editor.value());
            state.empresa.branding = branding; applyBrand(state.empresa);
            document.getElementById('marca-salva').textContent = 'Identidade atualizada para esta propriedade.'; toast('Identidade salva');
        } catch (e) { toast(e.message, true); }
        finally { button.disabled = false; }
    });
</script>
