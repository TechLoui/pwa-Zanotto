<section>
    <h1>Quartos</h1>

    <form id="form-quarto" class="card form-inline">
        <input name="numero" placeholder="Número" required>
        <input name="tipo" placeholder="Tipo (ex.: Standard, Luxo)">
        <button class="btn btn-primary">Adicionar quarto</button>
    </form>
    <p class="muted">Com o Artax conectado, os quartos são importados automaticamente. As limpezas são distribuídas por rodízio entre as camareiras em turno.</p>

    <form id="form-regras" class="card form-inline">
        <label>Fotos obrigatórias para a camareira finalizar
            <input type="number" name="minFotosConclusao" min="0" max="10" step="1" required>
        </label>
        <button class="btn btn-primary">Salvar regra</button>
    </form>

    <table class="table">
        <thead><tr><th>Quarto</th><th>Tipo</th><th>Status</th><th></th></tr></thead>
        <tbody id="lista-quartos"><tr><td colspan="4">Carregando…</td></tr></tbody>
    </table>
</section>

<dialog id="dlg-qr" class="dialog">
    <div class="qr-print">
        <h2>Quarto <span data-qr="numero"></span></h2>
        <img data-qr="img" alt="QR Code" width="260" height="260">
        <p>Precisa de limpeza? Leia o QR Code.</p>
        <small data-qr="url" class="muted"></small>
    </div>
    <div class="dialog-acoes">
        <button class="btn btn-primary" data-acao="imprimir">Imprimir</button>
        <button class="btn btn-link" data-acao="regenerar">Gerar novo QR</button>
        <button class="btn btn-link" data-acao="fechar">Fechar</button>
    </div>
</dialog>

<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, badge, STATUS_QUARTO } from '/assets/js/app.js';

    const tbody = document.getElementById('lista-quartos');
    const form = document.getElementById('form-quarto');
    const dlg = document.getElementById('dlg-qr');
    let qrAtual = null;

    async function carregar() {
        const quartos = await api.get('/quartos');
        tbody.innerHTML = quartos.length ? quartos.map(q => `
            <tr>
                <td><strong>${esc(q.numero)}</strong>${q.artaxId ? ' <small class="muted">Artax</small>' : ''}</td>
                <td>${esc(q.tipo || '-')}</td>
                <td>${badge(STATUS_QUARTO, q.statusLimpeza)}</td>
                <td class="acoes">
                    <button class="btn btn-link" data-limpeza="${esc(q.id)}" ${q.limpezaAtivaId ? 'disabled' : ''}>Pedir limpeza</button>
                    <button class="btn btn-link" data-qr-id="${esc(q.id)}">QR Code</button>
                </td>
            </tr>`).join('')
            : '<tr><td colspan="4">Nenhum quarto cadastrado</td></tr>';
    }

    form.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
            await api.post('/quartos', Object.fromEntries(new FormData(form)));
            form.reset();
            toast('Quarto criado');
            carregar();
        } catch (e) { toast(e.message, true); }
    });

    async function abrirQr(id) {
        qrAtual = await api.get(`/quartos/${id}/qr`);
        dlg.querySelector('[data-qr=numero]').textContent = qrAtual.numero;
        dlg.querySelector('[data-qr=img]').src = qrAtual.dataUrl;
        dlg.querySelector('[data-qr=url]').textContent = qrAtual.url;
        dlg.showModal();
    }

    tbody.addEventListener('click', async (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        try {
            if (b.dataset.qrId) await abrirQr(b.dataset.qrId);
            if (b.dataset.limpeza) {
                await api.post('/limpezas', { quartoId: b.dataset.limpeza });
                toast('Limpeza solicitada');
                carregar();
            }
        } catch (e) { toast(e.message, true); }
    });

    dlg.addEventListener('click', async (ev) => {
        const acao = ev.target.dataset?.acao;
        if (acao === 'fechar') dlg.close();
        if (acao === 'imprimir') window.print();
        if (acao === 'regenerar' && confirm('O QR atual deixará de funcionar. Continuar?')) {
            try {
                await api.post(`/quartos/${qrAtual.quartoId}/qr/regenerar`, {});
                await abrirQr(qrAtual.quartoId);
                toast('Novo QR gerado');
            } catch (e) { toast(e.message, true); }
        }
    });

    const formRegras = document.getElementById('form-regras');
    formRegras.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        try {
            await api.put('/limpezas/regras', { minFotosConclusao: Number(formRegras.minFotosConclusao.value) });
            toast('Regra salva');
        } catch (e) { toast(e.message, true); }
    });
    async function carregarRegras() {
        formRegras.minFotosConclusao.value = (await api.get('/limpezas/regras')).minFotosConclusao;
    }

    onReady(() => Promise.all([carregar(), carregarRegras()]).catch(e => toast(e.message, true)));
</script>
