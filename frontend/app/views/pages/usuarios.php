<section>
    <h1>Usuários</h1>

    <form id="form-usuario" class="card form-inline">
        <input name="nome" placeholder="Nome" required>
        <input name="email" type="email" placeholder="E-mail" required>
        <input name="telefone" type="tel" placeholder="WhatsApp (DDD + número)">
        <input name="senha" type="password" placeholder="Senha inicial" minlength="6" required>
        <select name="role">
            <option value="camareira">Camareira</option>
            <option value="gestor">Gestor</option>
        </select>
        <button class="btn btn-primary">Adicionar</button>
    </form>

    <table class="table">
        <thead><tr><th>Nome</th><th>E-mail</th><th>WhatsApp</th><th>Perfil</th><th>Status</th><th></th></tr></thead>
        <tbody id="lista-usuarios"><tr><td colspan="6">Carregando…</td></tr></tbody>
    </table>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc } from '/assets/js/app.js';

    const tbody = document.getElementById('lista-usuarios');
    const form = document.getElementById('form-usuario');
    const PERFIL = { camareira: 'Camareira', gestor: 'Gestor' };

    async function carregar() {
        const lista = await api.get('/usuarios');
        tbody.innerHTML = lista.length
            ? lista.map(u => `<tr>
                <td>${esc(u.nome)}</td><td>${esc(u.email)}</td>
                <td>${esc(u.telefone || '-')} <button class="btn btn-link" data-tel="${esc(u.uid)}">editar</button></td>
                <td>${esc(PERFIL[u.role] || u.role)}</td>
                <td>${u.ativo ? 'Ativo' : 'Inativo'}</td>
                <td><button class="btn btn-link" data-ativo="${esc(u.uid)}" data-valor="${u.ativo ? 'false' : 'true'}">${u.ativo ? 'Desativar' : 'Reativar'}</button></td>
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
