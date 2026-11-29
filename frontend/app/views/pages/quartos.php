<section class="casa-page quarters-page">
    <div class="page-heading casa-heading"><div><span class="eyebrow">ACOMODAÇÕES</span><h1>Quartos da casa</h1><p class="muted"><span id="quartos-total">—</span> acomodações, cada uma com seu cuidado.</p></div></div>

    <div class="room-status-cards" role="group" aria-label="Filtrar quartos por situação">
        <button type="button" class="room-status-card room-status-all" data-room-status="" aria-pressed="true"><span class="room-status-copy"><span>Todos</span><strong id="quartos-status-total">—</strong></span><span class="room-status-icon"><?= icon('rooms') ?></span></button>
        <button type="button" class="room-status-card st-limpo" data-room-status="limpo" aria-pressed="false"><span class="room-status-copy"><span>Limpo</span><strong id="quartos-status-limpo">—</strong></span><span class="room-status-icon"><?= icon('clean') ?></span></button>
        <button type="button" class="room-status-card st-andamento" data-room-status="em_limpeza" aria-pressed="false"><span class="room-status-copy"><span>Limpando</span><strong id="quartos-status-limpando">—</strong></span><span class="room-status-icon"><?= icon('progress') ?></span></button>
        <button type="button" class="room-status-card st-sujo" data-room-status="sujo" aria-pressed="false"><span class="room-status-copy"><span>Sujo</span><strong id="quartos-status-sujo">—</strong></span><span class="room-status-icon"><?= icon('pending') ?></span></button>
    </div>
    <div class="list-toolbar room-search-toolbar">
        <label class="list-search"><span class="sr-only">Buscar quarto ou categoria</span><input id="quartos-busca" type="search" placeholder="Buscar quarto ou categoria" autocomplete="off"></label>
    </div>
    <p id="pedido-servico-status" class="page-note" role="status">Carregando serviços disponíveis…</p>
    <p class="list-caption" id="quartos-resultados" role="status">Carregando quartos…</p>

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
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, toast, esc, badge, STATUS_QUARTO, animateNumber } from '<?= asset('js/app.js') ?>';

    const tbody = document.getElementById('lista-quartos');
    const dlg = document.getElementById('dlg-qr');
    let qrAtual = null;
    let quartosAtuais = [];
    let situacao = '';
    let servicos = [], catalogoCarregado = false, enviandoPedido = false;
    const pedido = document.getElementById('form-pedido-servico'), dlgServico = document.getElementById('dlg-servico');
    const busca = document.getElementById('quartos-busca');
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
        animateNumber('quartos-status-total', quartosAtuais.length, { format: 'integer' });
        animateNumber('quartos-status-limpo', quartosAtuais.filter(q => q.statusLimpeza === 'limpo').length, { format: 'integer' });
        animateNumber('quartos-status-limpando', quartosAtuais.filter(q => q.statusLimpeza === 'em_limpeza').length, { format: 'integer' });
        animateNumber('quartos-status-sujo', quartosAtuais.filter(q => q.statusLimpeza === 'sujo').length, { format: 'integer' });
        renderQuartos();
    }

    function renderQuartos() {
        const termo = busca.value.trim().toLocaleLowerCase('pt-BR');
        const quartos = quartosAtuais.filter(q => (!situacao || q.statusLimpeza === situacao)
            && `${q.numero} ${q.tipo || ''} ${q.nome || ''}`.toLocaleLowerCase('pt-BR').includes(termo));
        document.getElementById('quartos-resultados').textContent = `${quartos.length} de ${quartosAtuais.length} acomodações`;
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
            : `<tr><td colspan="4">${quartosAtuais.length ? 'Nenhum quarto para esta busca. Experimente outro filtro.' : 'Os quartos aparecerão aqui após a sincronização com o Artax.'}</td></tr>`;
    }
    busca.addEventListener('input', renderQuartos);
    document.querySelectorAll('[data-room-status]').forEach(button => button.addEventListener('click', () => {
        situacao = button.dataset.roomStatus;
        document.querySelectorAll('[data-room-status]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        renderQuartos();
    }));
    function descreverServico() { document.getElementById('pedido-servico-descricao').textContent = servicos.find(s => s.id === pedido.servicoId.value)?.descricao || ''; }
    pedido.servicoId.addEventListener('change', descreverServico);
    async function carregarServicos() {
        servicos = (await api.get('/servicos')).filter(s => s.ativo); catalogoCarregado = true;
        pedido.servicoId.innerHTML = '<option value="">Escolha o serviço</option>' + servicos.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
        const status = document.getElementById('pedido-servico-status'); status.hidden = servicos.length > 0;
        status.innerHTML = servicos.length ? '' : 'Nenhum serviço disponível. <a href="/configuracoes/servicos">Ative ou cadastre um serviço</a> para solicitar.';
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

    onReady(() => Promise.all([carregar(), carregarServicos()]).catch(e => { if (!catalogoCarregado) document.getElementById('pedido-servico-status').textContent = 'Não foi possível carregar os serviços. Atualize a página para tentar novamente.'; toast(e.message, true); }));
</script>
