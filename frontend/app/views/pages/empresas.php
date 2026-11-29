<section class="casa-page properties-page">
    <div class="page-heading casa-heading"><div><p class="eyebrow">NOSSAS CASAS</p><h1>Propriedades</h1><p class="muted">Entre na rotina de cada propriedade.</p></div></div>

    <details class="settings-disclosure" id="nova-propriedade">
      <summary><strong>Cadastrar nova propriedade</strong></summary>
      <form id="form-empresa" style="margin-top:24px;max-width:720px">
        <div class="form-inline">
            <label>Nome da propriedade<input name="nome" maxlength="120" placeholder="Ex.: Casa Zanotto" required></label>
            <label>CNPJ (opcional)<input name="documento" maxlength="30" placeholder="00.000.000/0001-00"></label>
        </div>
        <h2>Logo da propriedade</h2><p class="muted">As cores são definidas automaticamente pela logo. Sem logo, usamos o laranja padrão.</p>
        <div class="brand-editor" id="editor-empresa">
            <div class="brand-preview"><img data-brand-preview alt="Prévia da logo" width="160" height="80"><span data-brand-sample class="badge" style="color:white">Laranja padrão</span></div>
            <label>Logo da propriedade<input data-brand-file type="file" accept="image/png,image/jpeg,image/webp"></label>
            <p data-brand-status class="muted" role="status">PNG, JPEG ou WebP. A logo é otimizada antes do envio.</p>
            <button data-brand-remove class="btn btn-secundario" type="button">Remover logo</button>
        </div>
        <button class="btn btn-primary" type="submit" style="margin-top:24px">Cadastrar propriedade</button>
      </form>
    </details>

    <table class="table responsive-table property-table">
        <thead><tr><th scope="col">Propriedade</th><th scope="col">Documento</th><th scope="col">Status</th><th scope="col">Ações</th></tr></thead>
        <tbody id="lista-empresas"><tr><td colspan="4">Carregando…</td></tr></tbody>
    </table>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc } from '<?= asset('js/app.js') ?>';
    import { createBrandEditor } from '<?= asset('js/brand.js') ?>';

    const tbody = document.getElementById('lista-empresas');
    const form = document.getElementById('form-empresa');
    const editor = createBrandEditor(document.getElementById('editor-empresa'));

    async function carregar() {
        const lista = await api.get('/empresas');
        tbody.innerHTML = lista.length
            ? lista.map(e => `<tr><td class="cell-title" data-label="Propriedade"><strong>${esc(e.nome)}</strong></td><td data-label="Documento">${esc(e.documento || 'Não informado')}</td><td data-label="Situação"><span class="badge ${e.ativo ? 'st-limpo' : 'st-neutro'}">${e.ativo ? 'Ativa' : 'Inativa'}</span></td>
                <td class="cell-actions">${e.ativo ? `<button class="btn btn-secundario" data-gerenciar="${esc(e.id)}">Abrir propriedade</button><button class="btn btn-secundario" data-perfil="${esc(e.id)}">Editar perfil</button>` : ''}</td></tr>`).join('')
            : '<tr><td colspan="4">Nenhuma propriedade cadastrada. Comece adicionando seu primeiro hotel.</td></tr>';
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const button = form.querySelector('[type=submit]');
        button.disabled = true;
        try {
            const data = await api.post('/empresas', { ...Object.fromEntries(new FormData(form)), branding: editor.value() });
            localStorage.setItem('empresaAtiva', data.id);
            location.href = '/propriedade';
        } catch (e) { toast(e.message, true); button.disabled = false; }
    });

    // Super admin escolhe a empresa ativa; api.js envia como X-Empresa-Id
    tbody.addEventListener('click', (ev) => {
        const button = ev.target.closest('[data-gerenciar], [data-perfil]');
        if (!button) return;
        localStorage.setItem('empresaAtiva', button.dataset.gerenciar || button.dataset.perfil);
        location.href = button.hasAttribute('data-perfil') ? '/propriedade' : '/';
    });

    onReady(() => carregar().catch(e => toast(e.message, true)));
</script>
