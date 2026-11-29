<section>
    <h1>Empresas</h1>

    <form id="form-empresa" class="card form-inline">
        <input name="nome" placeholder="Nome da empresa" required>
        <input name="documento" placeholder="CNPJ (opcional)">
        <button class="btn btn-primary">Adicionar</button>
    </form>

    <table class="table">
        <thead><tr><th>Nome</th><th>Documento</th><th>ID</th><th>Status</th><th></th></tr></thead>
        <tbody id="lista-empresas"><tr><td colspan="5">Carregando…</td></tr></tbody>
    </table>
</section>
<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc } from '/assets/js/app.js';

    const tbody = document.getElementById('lista-empresas');
    const form = document.getElementById('form-empresa');

    async function carregar() {
        const lista = await api.get('/empresas');
        tbody.innerHTML = lista.length
            ? lista.map(e => `<tr><td>${esc(e.nome)}</td><td>${esc(e.documento || '-')}</td><td><code>${esc(e.id)}</code></td><td>${e.ativo ? 'Ativa' : 'Inativa'}</td>
                <td><button class="btn btn-link" data-gerenciar="${esc(e.id)}">Abrir este hotel</button></td></tr>`).join('')
            : '<tr><td colspan="4">Nenhuma empresa</td></tr>';
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
            await api.post('/empresas', Object.fromEntries(new FormData(form)));
            form.reset();
            toast('Empresa criada');
            carregar();
        } catch (e) { toast(e.message, true); }
    });

    // Super admin escolhe a empresa ativa; api.js envia como X-Empresa-Id
    tbody.addEventListener('click', (ev) => {
        const id = ev.target.dataset?.gerenciar;
        if (!id) return;
        localStorage.setItem('empresaAtiva', id);
        location.href = "/";
    });

    onReady(carregar);
</script>
