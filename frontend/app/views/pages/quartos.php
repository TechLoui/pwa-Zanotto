<section class="casa-page quarters-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">ACOMODAÇÕES</span><h1>Quartos da casa</h1><p class="muted"><span id="quartos-total">—</span> acomodações, cada uma com seu cuidado.</p></div></div>

    <div class="list-toolbar">
        <label class="list-search"><span class="sr-only">Buscar quarto ou categoria</span><input id="quartos-busca" type="search" placeholder="Buscar quarto ou categoria" autocomplete="off"></label>
        <label class="list-status"><span class="sr-only">Filtrar situação dos quartos</span><select id="quartos-status"><option value="">Todas as situações</option><option value="limpo">Limpo</option><option value="em_limpeza">Limpando</option><option value="sujo">Sujo</option></select></label>
    </div>
    <p id="pedido-servico-status" class="page-note" role="status">Carregando serviços disponíveis…</p>
    <details class="settings-disclosure">
        <summary>Cadastro e regras dos quartos</summary>
        <p class="muted">Os quartos conectados ao Artax são importados automaticamente. As limpezas seguem o rodízio da equipe em turno.</p>
        <div class="management-forms">
            <form id="form-quarto" class="settings-form">
                <h2>Adicionar quarto</h2>
                <label>Número ou nome<input name="numero" placeholder="Ex.: 101" required></label>
                <label>Categoria<input name="tipo" placeholder="Ex.: Standard, Gold"></label>
                <button class="btn btn-primary">Adicionar quarto</button>
            </form>
            <form id="form-regras" class="settings-form">
                <h2>Registro da limpeza</h2>
                <label>Fotos obrigatórias para finalizar<input type="number" name="minFotosConclusao" min="0" max="10" step="1" required></label>
                <p class="muted">Quantidade mínima de fotos que a camareira envia ao concluir.</p>
                <button class="btn btn-primary">Salvar regra</button>
            </form>
        </div>
    </details>

    <table class="table responsive-table room-table">
        <thead><tr><th scope="col">Quarto</th><th scope="col">Categoria</th><th scope="col">Situação</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
        <tbody id="lista-quartos"><tr><td colspan="4">Carregando…</td></tr></tbody>
    </table>
</section>

<dialog id="dlg-qr" class="dialog">
    <div class="qr-print">
        <h2>Quarto <span data-qr="numero"></span></h2>
        <img data-qr="img" alt="QR Code" width="260" height="260">
        <p>Precisa de limpeza ou arrumação? Leia o QR Code.</p>
        <small data-qr="url" class="muted"></small>
    </div>
    <div class="dialog-acoes">
        <button class="btn btn-primary" data-acao="imprimir">Imprimir</button>
        <button class="btn btn-link" data-acao="regenerar">Gerar novo QR</button>
        <button class="btn btn-link" data-acao="fechar">Fechar</button>
    </div>
</dialog>
<dialog id="dlg-servico" class="dialog service-request-dialog" aria-labelledby="titulo-pedido-servico">
    <h2 id="titulo-pedido-servico">Solicitar serviço</h2><p class="muted">Quarto <strong id="pedido-quarto-nome"></strong></p>
    <form id="form-pedido-servico">
        <input type="hidden" name="quartoId">
        <label>Serviço<select name="servicoId" required></select></label><p class="muted" id="pedido-servico-descricao"></p>
        <label>Observação (opcional)<input name="observacao" maxlength="300" placeholder="Orientação para a equipe"></label>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Solicitar serviço</button><button class="btn btn-secundario" type="button" id="cancelar-pedido-servico">Cancelar</button></div>
    </form>
</dialog>

<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, toast, esc, badge, STATUS_QUARTO, animateNumber } from '<?= asset('js/app.js') ?>';

    const tbody = document.getElementById('lista-quartos');
    const form = document.getElementById('form-quarto');
    const dlg = document.getElementById('dlg-qr');
    let qrAtual = null;
    let quartosAtuais = [];
    let servicos = [], catalogoCarregado = false, enviandoPedido = false;
    const pedido = document.getElementById('form-pedido-servico'), dlgServico = document.getElementById('dlg-servico');
    const busca = document.getElementById('quartos-busca');
    const situacao = document.getElementById('quartos-status');
    const categoriaCurta = value => String(value || '').replace(/\s*\|\s*Pousada Casa Zanotto\s*$/i, '').replace(/\s*\|\s*/g, ' · ');
    function identidadeQuarto(q) {
        const completo = String(q.numero ?? q.nome ?? '').trim() || 'Quarto';
        const final = completo.match(/\(\s*(\d+)\s*\)\s*$/);
        const numerico = Boolean(final) || /^\d+[A-Za-z]?$/.test(completo);
        const titulo = final ? final[1] : completo;
        const normalizar = value => categoriaCurta(value).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
        let categoria = categoriaCurta(q.tipo || q.nome || (final ? completo.replace(/\s*\(\s*\d+\s*\)\s*$/, '') : ''));
        if (!numerico && normalizar(categoria) === normalizar(completo)) categoria = '';
        return { completo, titulo, categoria, numerico };
    }

    async function carregar() {
        quartosAtuais = await api.get('/quartos');
        animateNumber('quartos-total', quartosAtuais.length, { format: 'integer' });
        renderQuartos();
    }

    function renderQuartos() {
        const termo = busca.value.trim().toLocaleLowerCase('pt-BR');
        const quartos = quartosAtuais.filter(q => (!situacao.value || q.statusLimpeza === situacao.value)
            && `${q.numero} ${q.tipo || ''} ${q.nome || ''}`.toLocaleLowerCase('pt-BR').includes(termo));
        tbody.innerHTML = quartos.length ? quartos.map(q => {
            const nome = identidadeQuarto(q);
            return `
            <tr>
                <td class="room-number" data-label="Quarto" title="${esc(nome.completo)}" aria-label="Quarto ${esc(nome.completo)}"><strong class="${nome.numerico ? 'room-title-number' : 'room-title-name'}">${esc(nome.titulo)}</strong>${q.artaxId ? ' <small class="room-source">Artax</small>' : ''}</td>
                <td class="room-category" data-label="Categoria" title="${esc(q.tipo || '')}">${esc(nome.categoria)}</td>
                <td class="room-state" data-label="Situação">${badge(STATUS_QUARTO, q.statusLimpeza)}</td>
                <td class="acoes room-actions">
                    <button type="button" class="btn btn-link" data-limpeza="${esc(q.id)}" ${q.limpezaAtivaId || !catalogoCarregado || !servicos.length ? 'disabled' : ''}>Solicitar serviço</button>
                    <button type="button" class="btn btn-link" data-qr-id="${esc(q.id)}">Ver QR Code</button>
                </td>
            </tr>`;
        }).join('')
            : `<tr><td colspan="4">${quartosAtuais.length ? 'Nenhum quarto para esta busca. Experimente outro filtro.' : 'Nenhum quarto cadastrado.'}</td></tr>`;
    }
    busca.addEventListener('input', renderQuartos);
    situacao.addEventListener('change', renderQuartos);
    function descreverServico() { document.getElementById('pedido-servico-descricao').textContent = servicos.find(s => s.id === pedido.servicoId.value)?.descricao || ''; }
    pedido.servicoId.addEventListener('change', descreverServico);
    async function carregarServicos() {
        servicos = (await api.get('/servicos')).filter(s => s.ativo); catalogoCarregado = true;
        pedido.servicoId.innerHTML = '<option value="">Escolha o serviço</option>' + servicos.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
        const status = document.getElementById('pedido-servico-status'); status.hidden = servicos.length > 0;
        status.innerHTML = servicos.length ? '' : 'Nenhum serviço disponível. <a href="/servicos">Ative ou cadastre um serviço</a> para solicitar.';
        renderQuartos();
    }
    document.getElementById('cancelar-pedido-servico').addEventListener('click', () => { if (!enviandoPedido) dlgServico.close(); });
    dlgServico.addEventListener('cancel', ev => { if (enviandoPedido) ev.preventDefault(); });
    pedido.addEventListener('submit', async ev => {
        ev.preventDefault(); if (enviandoPedido) return;
        const body = { quartoId: pedido.quartoId.value, servicoId: pedido.servicoId.value, observacao: pedido.observacao.value.trim() };
        enviandoPedido = true; pedido.querySelectorAll('input,select,button').forEach(el => el.disabled = true);
        try { const r = await api.post('/limpezas', body); dlgServico.close(); toast(r.criada === false ? 'Já existe um serviço solicitado para este quarto.' : 'Serviço solicitado'); await carregar(); }
        catch (e) { toast(e.message, true); }
        finally { enviandoPedido = false; pedido.querySelectorAll('input,select,button').forEach(el => el.disabled = false); }
    });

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
                const quarto = quartosAtuais.find(q => q.id === b.dataset.limpeza);
                if (!quarto || !servicos.length) return;
                pedido.reset(); pedido.quartoId.value = quarto.id; pedido.servicoId.value = servicos.some(s => s.id === 'limpeza') ? 'limpeza' : ''; descreverServico();
                document.getElementById('pedido-quarto-nome').textContent = quarto.numero;
                dlgServico.showModal();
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

    onReady(() => Promise.all([carregar(), carregarRegras(), carregarServicos()]).catch(e => { if (!catalogoCarregado) document.getElementById('pedido-servico-status').textContent = 'Não foi possível carregar os serviços. Atualize a página para tentar novamente.'; toast(e.message, true); }));
</script>
