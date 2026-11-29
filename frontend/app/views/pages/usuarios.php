<section class="casa-page team-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">QUEM CUIDA DA CASA</span><h1>Nossa equipe</h1><p class="muted">Pessoas, acessos e o cuidado compartilhado.</p></div></div>

    <details class="settings-disclosure"><summary>Adicionar alguém à equipe</summary>
    <form id="form-usuario" class="settings-form form-grid">
        <label>Nome completo<input name="nome" placeholder="Nome da pessoa" required></label>
        <label>E-mail de acesso<input name="email" type="email" placeholder="nome@exemplo.com" required></label>
        <label>WhatsApp<input name="telefone" type="tel" placeholder="DDD + número" autocomplete="tel"></label>
        <label>Senha inicial<input name="senha" type="password" placeholder="No mínimo 6 caracteres" minlength="6" autocomplete="new-password" required></label>
        <label>Perfil de acesso<select name="role">
            <option value="camareira">Camareira</option>
            <option value="gestor">Gestor</option>
        </select></label>
        <button class="btn btn-primary">Adicionar à equipe</button>
    </form>
    </details>

    <table class="table responsive-table team-directory">
        <thead><tr><th scope="col">Nome</th><th scope="col">E-mail</th><th scope="col">WhatsApp</th><th scope="col">Perfil</th><th scope="col">Status</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
        <tbody id="lista-usuarios"><tr><td colspan="6">Carregando…</td></tr></tbody>
    </table>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc } from '<?= asset('js/app.js') ?>';

    const tbody = document.getElementById('lista-usuarios');
    const form = document.getElementById('form-usuario');
    const PERFIL = { camareira: 'Camareira', gestor: 'Gestor' };

    async function carregar() {
        const lista = await api.get('/usuarios');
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

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
            await api.post('/usuarios', Object.fromEntries(new FormData(form)));
            form.reset();
            toast('Usuário criado');
            carregar();
        } catch (e) { toast(e.message, true); }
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

    onReady(() => carregar().catch(e => toast(e.message, true)));
</script>
