<section class="casa-page team-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">QUEM CUIDA DA CASA</span><h1>Nossa equipe</h1><p class="muted">Pessoas, acessos e o cuidado compartilhado.</p></div><button type="button" class="btn btn-primary" id="abrir-cadastro-camareira" aria-haspopup="dialog" aria-controls="dialog-cadastro-camareira" disabled>Cadastrar camareira</button></div>

    <table class="table responsive-table team-directory">
        <thead><tr><th scope="col">Nome</th><th scope="col">E-mail</th><th scope="col">WhatsApp</th><th scope="col">Perfil</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
        <tbody id="lista-usuarios"><tr><td colspan="6">Carregando…</td></tr></tbody>
    </table>
</section>
<dialog class="dialog registration-dialog wizard-dialog casa-page" id="dialog-cadastro-camareira" aria-labelledby="titulo-cadastro-camareira">
    <div class="dialog-heading"><div><span class="eyebrow">NOVO ACESSO</span><h2 id="titulo-cadastro-camareira">Cadastrar camareira</h2></div><button type="button" class="btn btn-link" id="fechar-cadastro-camareira">Fechar</button></div>
    <form id="form-usuario" class="registration-form" method="post" action="/usuarios">
        <ol class="wizard-steps" aria-label="Etapas do cadastro"><li data-wizard-label>Dados</li><li data-wizard-label>Acesso</li><li data-wizard-label>Revisão</li></ol>
        <p class="wizard-progress muted" data-wizard-progress aria-live="polite">Etapa 1 de 3</p>
        <section data-wizard-step aria-labelledby="titulo-dados-usuario">
            <h3 id="titulo-dados-usuario">Dados da pessoa</h3>
            <div class="form-grid">
                <label>Nome completo<input name="nome" maxlength="120" placeholder="Nome da pessoa" autocomplete="name" required></label>
                <label>E-mail de acesso<input name="email" type="email" placeholder="nome@exemplo.com" autocomplete="email" required></label>
                <label>WhatsApp<input name="telefone" type="tel" placeholder="DDD + número" autocomplete="tel"></label>
            </div>
        </section>
        <section data-wizard-step aria-labelledby="titulo-acesso-usuario" hidden>
            <h3 id="titulo-acesso-usuario">Acesso ao sistema</h3>
            <div class="form-grid">
                <label>Perfil de acesso<select name="role"><option value="camareira">Camareira</option><option value="gestor">Gestor</option></select></label>
                <label>Senha inicial<input name="senha" type="password" placeholder="No mínimo 6 caracteres" minlength="6" autocomplete="new-password" required></label>
            </div>
        </section>
        <section data-wizard-step aria-labelledby="titulo-revisao-usuario" hidden>
            <h3 id="titulo-revisao-usuario">Confira antes de cadastrar</h3>
            <dl class="wizard-review">
                <div><dt>Nome</dt><dd data-user-review="nome">—</dd></div>
                <div><dt>E-mail</dt><dd data-user-review="email">—</dd></div>
                <div><dt>WhatsApp</dt><dd data-user-review="telefone">—</dd></div>
                <div><dt>Perfil</dt><dd data-user-review="role">—</dd></div>
                <div><dt>Acesso</dt><dd>Senha definida</dd></div>
            </dl>
        </section>
        <div class="form-actions wizard-actions"><p class="registration-error" id="erro-cadastro-camareira" role="alert" hidden></p><button type="button" class="btn btn-secundario" data-wizard-back hidden>Voltar</button><button type="button" class="btn btn-primary" data-wizard-next>Continuar</button><button type="submit" class="btn btn-primary" id="salvar-usuario" data-wizard-submit hidden>Cadastrar camareira</button><button type="button" class="btn btn-secundario" id="cancelar-cadastro-camareira">Cancelar</button></div>
    </form>
</dialog>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc } from '<?= asset('js/app.js') ?>';
    import { createWizard } from '<?= asset('js/wizard.js') ?>';

    const tbody = document.getElementById('lista-usuarios');
    const form = document.getElementById('form-usuario');
    const dialog = document.getElementById('dialog-cadastro-camareira');
    const trigger = document.getElementById('abrir-cadastro-camareira');
    const error = document.getElementById('erro-cadastro-camareira');
    const save = document.getElementById('salvar-usuario');
    let saving = false, listVersion = 0;
    const PERFIL = { camareira: 'Camareira', gestor: 'Gestor' };
    const wizard = createWizard(form, { dialog, errorElement: error, onReview() {
        for (const name of ['nome', 'email', 'telefone', 'role']) {
            const value = name === 'role' ? PERFIL[form.role.value] : form.elements.namedItem(name).value.trim();
            dialog.querySelector(`[data-user-review="${name}"]`).textContent = value || (name === 'telefone' ? 'Não informado' : '—');
        }
    } });

    async function carregar() {
        const version = ++listVersion;
        const lista = await api.get('/usuarios');
        if (version !== listVersion) return;
        tbody.innerHTML = lista.length
            ? lista.map(u => `<tr>
                <td class="cell-title" data-label="Nome">${esc(u.nome)}</td><td class="cell-wide" data-label="E-mail">${esc(u.email)}</td>
                <td class="cell-wide" data-label="WhatsApp">${esc(u.telefone || 'Não informado')} <button class="btn btn-link" data-tel="${esc(u.uid)}">Editar</button></td>
                <td data-label="Perfil">${esc(PERFIL[u.role] || u.role)}</td>
                <td data-label="Acesso"><span class="badge ${u.ativo ? 'st-limpo' : 'st-neutro'}">${u.ativo ? 'Ativo' : 'Inativo'}</span></td>
                <td class="cell-actions"><button class="btn btn-link" data-ativo="${esc(u.uid)}" data-valor="${u.ativo ? 'false' : 'true'}">${u.ativo ? 'Desativar acesso' : 'Reativar acesso'}</button></td>
              </tr>`).join('')
            : '<tr><td colspan="6">Nenhum usuário</td></tr>';
    }

    function updateTitle() {
        const title = form.role.value === 'gestor' ? 'Cadastrar gestor' : 'Cadastrar camareira';
        document.getElementById('titulo-cadastro-camareira').textContent = title;
        save.textContent = saving ? 'Cadastrando…' : title;
    }
    function close() { if (!saving) dialog.close(); }
    trigger.addEventListener('click', () => {
        if (saving) return;
        form.reset(); wizard.reset(); error.hidden = true; updateTitle(); dialog.showModal(); form.nome.focus();
    });
    document.getElementById('fechar-cadastro-camareira').addEventListener('click', close);
    document.getElementById('cancelar-cadastro-camareira').addEventListener('click', close);
    dialog.addEventListener('cancel', event => { if (saving) event.preventDefault(); });
    dialog.addEventListener('close', () => {
        form.reset(); wizard.reset(); error.hidden = true; updateTitle();
        if (!saving) trigger.focus({ preventScroll: true });
    });
    form.role.addEventListener('change', updateTitle);
    form.addEventListener('submit', async (ev) => {
        ev.preventDefault(); if (saving || !wizard.isLast()) return;
        const body = Object.fromEntries(new FormData(form));
        saving = true; error.hidden = true; form.setAttribute('aria-busy', 'true');
        wizard.setBusy(true);
        dialog.querySelectorAll('input,select,button').forEach(el => el.disabled = true);
        trigger.disabled = true; updateTitle();
        try {
            await api.post('/usuarios', body);
            form.reset(); dialog.close(); toast(body.role === 'gestor' ? 'Gestor cadastrado' : 'Camareira cadastrada');
            await carregar().catch(() => toast('Cadastro criado. Atualize a lista para conferir.', true));
        } catch (e) { error.textContent = e.message; error.hidden = false; }
        finally {
            saving = false; form.removeAttribute('aria-busy');
            dialog.querySelectorAll('input,select,button').forEach(el => el.disabled = false);
            wizard.setBusy(false);
            trigger.disabled = false; updateTitle();
            if (!dialog.open) trigger.focus({ preventScroll: true });
        }
    });

    tbody.addEventListener('click', async (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        try {
            if (b.dataset.tel) {
                const telefone = prompt('WhatsApp (DDD + número):');
                if (telefone === null) return;
                await api.patch(`/usuarios/${b.dataset.tel}`, { telefone });
            }
            if (b.dataset.ativo) {
                await api.patch(`/usuarios/${b.dataset.ativo}`, { ativo: b.dataset.valor === 'true' });
            }
            toast('Usuário atualizado');
            carregar();
        } catch (e) { toast(e.message, true); }
    });

    onReady(() => { trigger.disabled = false; return carregar().catch(e => toast(e.message, true)); });
</script>
