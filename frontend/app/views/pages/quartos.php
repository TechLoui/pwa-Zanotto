<section class="casa-page quarters-page" id="quartos-gestao" hidden>
    <h1 class="sr-only">Quartos da casa</h1>
    <p class="sr-only"><span id="quartos-total">—</span> acomodações na propriedade.</p>

    <div class="room-status-cards" role="group" aria-label="Filtrar quartos por situação">
        <button type="button" class="room-status-card room-status-all" data-room-status="" aria-pressed="true"><span class="room-status-copy"><span>Todos</span><strong id="quartos-status-total">—</strong></span><span class="room-status-icon"><?= icon('rooms') ?></span></button>
        <button type="button" class="room-status-card st-limpo" data-room-status="limpo" aria-pressed="false"><span class="room-status-copy"><span>Limpo</span><strong id="quartos-status-limpo">—</strong></span><span class="room-status-icon"><?= icon('clean') ?></span></button>
        <button type="button" class="room-status-card st-andamento" data-room-status="em_limpeza" aria-pressed="false"><span class="room-status-copy"><span>Limpando</span><strong id="quartos-status-limpando">—</strong></span><span class="room-status-icon"><?= icon('progress') ?></span></button>
        <button type="button" class="room-status-card st-sujo" data-room-status="sujo" aria-pressed="false"><span class="room-status-copy"><span>Sujo</span><strong id="quartos-status-sujo">—</strong></span><span class="room-status-icon"><?= icon('pending') ?></span></button>
        <button type="button" class="room-status-card room-service-filter" data-room-status="servico_quarto" aria-pressed="false"><span class="room-status-copy"><span>Serviço de quarto</span><strong id="quartos-status-servico-quarto">0</strong></span><span class="room-status-icon"><?= icon('room-service') ?></span></button>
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

<section class="casa-page quarters-page maid-quarters-page" id="quartos-camareira" hidden>
    <h1 class="sr-only">Quartos da casa</h1>
    <div class="maid-quarters-tools"><a class="text-link maid-room-service-shortcut" href="/servico-de-quarto">Serviço de quarto</a><div id="maid-quartos-refresh"></div></div>
    <div id="maid-quartos-map"></div>
</section>

<dialog id="dlg-servico" class="dialog service-request-dialog" aria-labelledby="titulo-pedido-servico">
    <h2 id="titulo-pedido-servico">Solicitar serviço</h2><p class="muted">Quarto <strong id="pedido-quarto-nome"></strong></p>
    <form id="form-pedido-servico">
        <input type="hidden" name="quartoId">
        <fieldset class="service-picker" id="pedido-servico-picker"><legend>Serviço</legend><div data-service-options></div><p data-service-empty role="status" hidden></p></fieldset><p class="muted" id="pedido-servico-descricao"></p>
        <fieldset class="maid-assignee-picker" id="pedido-servico-assignee"><legend>Destino do serviço</legend><div data-assignee-control></div></fieldset>
        <label>Observação (opcional)<input name="observacao" maxlength="300" placeholder="Orientação para a equipe"></label>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Solicitar serviço</button><button class="btn btn-secundario" type="button" id="cancelar-pedido-servico">Cancelar</button></div>
    </form>
</dialog>

<dialog id="dlg-disponibilidade" class="dialog room-availability-dialog" aria-labelledby="titulo-disponibilidade">
    <h2 id="titulo-disponibilidade">Disponibilidade para serviços</h2>
    <p class="muted">Quarto <strong id="disponibilidade-quarto-nome"></strong></p>
    <form id="form-disponibilidade">
        <input type="hidden" name="quartoId">
        <fieldset class="room-availability-options">
            <legend class="sr-only">Situação do quarto</legend>
            <label><input type="radio" name="restricao" value="" required><span><?= icon('clean') ?> Liberado</span></label>
            <label><input type="radio" name="restricao" value="manutencao"><span><?= icon('settings') ?> Em manutenção</span></label>
            <label><input type="radio" name="restricao" value="bloqueado"><span><?= icon('integration') ?> Bloqueado</span></label>
        </fieldset>
        <p class="muted">A restrição suspende novos serviços até a liberação do quarto.</p>
        <div class="form-actions"><button type="submit" class="btn btn-primary">Salvar</button><button type="button" class="btn btn-secundario" id="cancelar-disponibilidade">Cancelar</button></div>
    </form>
</dialog>

<script type="module">
    import { api, getServerTimeAnchor } from '<?= asset('js/api.js') ?>';
    import { roomWorkClasses, roomWorkMarkup, roomWaitServerNow, sortRoomsNumerically, roomCheckinMarkup, roomConditionsMarkup, roomCleaningRestriction } from '<?= asset('js/room-wait.js') ?>';
    import { createRoomServiceIndex, roomServiceRequest, roomServiceMarkup } from '<?= asset('js/room-service-priority.js') ?>';
    import { createServicePicker } from '<?= asset('js/service-picker.js') ?>';
    import { createPendingServiceEditor, canEditServiceNotes } from '<?= asset('js/pending-service-editor.js') ?>';
    import { createMaidAssigneePicker } from '<?= asset('js/maid-assignee-picker.js') ?>';
    import { createMaidRoomMap } from '<?= asset('js/maid-rooms.js') ?>';
    import { createOperationRefresh } from '<?= asset('js/operation-live.js') ?>';
    import { onReady, state, toast, esc, badge, STATUS_QUARTO, animateNumber, getRoomServiceFeed, employeeIsManagementView, employeeCanManage } from '<?= asset('js/app.js') ?>';

    const tbody = document.getElementById('lista-quartos');
    let quartosAtuais = [];
    let situacao = '';
    let roomServiceIndex = createRoomServiceIndex([]);
    let servicos = [], catalogoCarregado = false, enviandoPedido = false;
    let editorServico = null, gerenciandoServico = false, salvandoDisponibilidade = false;
    const dlgDisponibilidade = document.getElementById('dlg-disponibilidade');
    const formDisponibilidade = document.getElementById('form-disponibilidade');
    const podeEditarServico = () => ['quartos', 'demandas', 'solicitacoes'].some(aba => employeeCanManage(state.usuario, aba));
    const podeGerenciarServico = () => podeEditarServico() || employeeCanManage(state.usuario, 'servicos');
    const pedido = document.getElementById('form-pedido-servico'), dlgServico = document.getElementById('dlg-servico');
    const seletorServico = createServicePicker(document.getElementById('pedido-servico-picker'));
    const responsavelServico = createMaidAssigneePicker(document.getElementById('pedido-servico-assignee'), { api, contextKey: () => state.usuario?.uid && (state.empresa?.id || state.usuario?.empresaId) ? `${state.usuario.uid}|${state.empresa?.id || state.usuario.empresaId}` : '' });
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

    let carregandoQuartos = null;
    function carregar() {
        if (carregandoQuartos) return carregandoQuartos;
        carregandoQuartos = carregarQuartos().finally(() => { carregandoQuartos = null; window.dispatchEvent(new Event('zanotto:operation-idle')); });
        return carregandoQuartos;
    }
    async function carregarQuartos() {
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
        const quartos = sortRoomsNumerically(quartosAtuais.filter(q => (!situacao || (situacao === 'servico_quarto' ? Boolean(roomServiceRequest(q, roomServiceIndex)) : q.statusLimpeza === situacao))
            && `${q.numero} ${q.tipo || ''} ${q.nome || ''}`.toLocaleLowerCase('pt-BR').includes(termo)));
        document.getElementById('quartos-status-servico-quarto').textContent = quartosAtuais.filter(q => roomServiceRequest(q, roomServiceIndex)).length;
        document.getElementById('quartos-resultados').textContent = `${quartos.length} de ${quartosAtuais.length} acomodações`;
        tbody.innerHTML = quartos.length ? quartos.map(q => {
            const nome = identidadeQuarto(q);
            const request = roomServiceRequest(q, roomServiceIndex);
            return `
            <tr class="${roomWorkClasses(q.limpezaAtiva)} ${request ? `has-room-service${request.status !== 'em_atendimento' ? ' has-room-service-pending' : ''}` : ''}" data-room-card-id="${esc(q.id)}">
                <td class="room-number" data-label="Quarto" title="${esc(nome.completo)}" aria-label="Quarto ${esc(nome.completo)}"><strong class="${nome.numerico ? 'room-title-number' : 'room-title-name'}">${esc(nome.titulo)}</strong>${q.artaxId ? ' <small class="room-source">Artax</small>' : ''}</td>
                <td class="room-category" data-label="Categoria" title="${esc(q.tipo || '')}">${esc(nome.categoria)}</td>
                <td class="room-state" data-label="Situação">${badge(STATUS_QUARTO, q.statusLimpeza)}${roomConditionsMarkup(q, roomWaitServerNow(getServerTimeAnchor()))}${roomCheckinMarkup(q, esc, roomWaitServerNow(getServerTimeAnchor()))}${roomServiceMarkup(q, roomServiceIndex, esc)}${roomWorkMarkup(q.limpezaAtiva, esc, { restricted: Boolean(roomCleaningRestriction(q)) })}</td>
                <td class="acoes room-actions">
                    ${canEditServiceNotes(q.limpezaAtiva) && podeGerenciarServico() ? `<button type="button" class="btn btn-link" data-gerenciar-servico="${esc(q.id)}">Gerenciar serviço</button>` : request ? '<a class="btn btn-link" href="/servico-de-quarto">Ver pedido</a>' : `<button type="button" class="btn btn-link" data-limpeza="${esc(q.id)}" ${q.limpezaAtivaId || roomCleaningRestriction(q) || !catalogoCarregado || !servicos.length ? 'disabled' : ''}>Solicitar serviço</button>`}
                    ${employeeCanManage(state.usuario, 'quartos') ? `<button type="button" class="btn btn-link room-availability-button" data-room-availability="${esc(q.id)}" aria-label="Editar disponibilidade do quarto ${esc(nome.completo)}"><?= icon('settings') ?><span>Disponibilidade</span></button>` : ''}
                </td>
            </tr>`;
        }).join('')
            : `<tr><td colspan="4">${quartosAtuais.length ? 'Nenhum quarto para esta busca. Experimente outro filtro.' : 'Os quartos aparecerão aqui após a sincronização com o Artax.'}</td></tr>`;
    }
    busca.addEventListener('input', renderQuartos);
    tbody.addEventListener('click', event => {
        const button = event.target.closest('[data-room-availability]');
        const quarto = button && quartosAtuais.find(q => q.id === button.dataset.roomAvailability);
        if (!quarto || !employeeCanManage(state.usuario, 'quartos') || salvandoDisponibilidade) return;
        formDisponibilidade.reset();
        formDisponibilidade.elements.quartoId.value = quarto.id;
        formDisponibilidade.elements.restricao.value = roomCleaningRestriction(quarto) || '';
        document.getElementById('disponibilidade-quarto-nome').textContent = quarto.numero;
        dlgDisponibilidade.showModal();
    });
    document.getElementById('cancelar-disponibilidade').addEventListener('click', () => dlgDisponibilidade.close());
    dlgDisponibilidade.addEventListener('cancel', event => { if (salvandoDisponibilidade) event.preventDefault(); });
    formDisponibilidade.addEventListener('submit', async event => {
        event.preventDefault();
        if (salvandoDisponibilidade || !formDisponibilidade.reportValidity()) return;
        const id = formDisponibilidade.elements.quartoId.value;
        const restricaoLimpeza = formDisponibilidade.elements.restricao.value || null;
        salvandoDisponibilidade = true;
        const controls = formDisponibilidade.querySelectorAll('button, input');
        controls.forEach(control => { control.disabled = true; });
        try {
            await api.patch('/quartos/' + encodeURIComponent(id), { restricaoLimpeza });
            dlgDisponibilidade.close();
            toast(restricaoLimpeza ? 'Restrição do quarto atualizada' : 'Restrição removida');
            await carregar();
        } catch (error) { toast(error.message, true); }
        finally {
            salvandoDisponibilidade = false;
            controls.forEach(control => { control.disabled = false; });
            window.dispatchEvent(new Event('zanotto:operation-idle'));
        }
    });
    tbody.addEventListener('click', async event => {
        const button = event.target.closest('[data-gerenciar-servico]');
        if (!button || gerenciandoServico || !podeGerenciarServico()) return;
        const quarto = quartosAtuais.find(q => q.id === button.dataset.gerenciarServico);
        if (!canEditServiceNotes(quarto?.limpezaAtiva)) return;
        gerenciandoServico = true;
        try {
            editorServico ||= createPendingServiceEditor({ root: document.getElementById('quartos-gestao'), api,
                ownId: state.usuario.uid, allowCancel: true, allowComplete: true, allowEdit: podeEditarServico(), allowTeam: ['quartos', 'demandas'].some(aba => employeeCanManage(state.usuario, aba)),
                getAssignees: async () => (await api.get('/limpezas/responsaveis')).itens });
            const updated = await editorServico.open({ ...quarto.limpezaAtiva, quartoNumero: quarto.numero }, servicos);
            if (updated) { toast(updated.status === 'concluida' ? 'Serviço feito · quarto limpo e valor a receber registrado' : updated.status === 'cancelada' ? 'Serviço cancelado' : 'Serviço atualizado'); await carregar(); }
        } catch (error) { toast(error.message || 'Não foi possível atualizar o serviço.', true); }
        finally { gerenciandoServico = false; window.dispatchEvent(new Event('zanotto:operation-idle')); }
    });
    document.querySelectorAll('[data-room-status]').forEach(button => button.addEventListener('click', () => {
        situacao = button.dataset.roomStatus;
        document.querySelectorAll('[data-room-status]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        renderQuartos();
    }));
    function descreverServico() { document.getElementById('pedido-servico-descricao').textContent = servicos.find(s => s.id === seletorServico.value)?.descricao || ''; }
    document.getElementById('pedido-servico-picker').addEventListener('change', descreverServico);
    async function carregarServicos() {
        servicos = (await api.get('/servicos')).filter(s => s.ativo); catalogoCarregado = true;
        seletorServico.setServices(servicos);
        const status = document.getElementById('pedido-servico-status'); status.hidden = servicos.length > 0;
        status.innerHTML = servicos.length ? '' : employeeCanManage(state.usuario, 'configuracoes') ? 'Nenhum serviço disponível. <a href="/configuracoes/servicos">Ative ou cadastre um serviço</a> para solicitar.' : 'Nenhum serviço disponível para solicitar.';
        renderQuartos();
    }
    document.getElementById('cancelar-pedido-servico').addEventListener('click', () => { if (!enviandoPedido) dlgServico.close(); });
    document.getElementById('pedido-servico-assignee').addEventListener('assigneestate', () => { pedido.querySelector('[type=submit]').disabled = enviandoPedido || !servicos.length || !responsavelServico.ready; });
    dlgServico.addEventListener('close', () => responsavelServico.close());
    window.addEventListener('zanotto:suspend', () => { if (!enviandoPedido && dlgServico.open) dlgServico.close(); if (!salvandoDisponibilidade && dlgDisponibilidade.open) dlgDisponibilidade.close(); editorServico?.close(); });
    dlgServico.addEventListener('cancel', ev => { if (enviandoPedido) ev.preventDefault(); });
    pedido.addEventListener('submit', async ev => {
        ev.preventDefault(); if (enviandoPedido || !responsavelServico.ready || !pedido.reportValidity() || !seletorServico.value) return;
        const body = { quartoId: pedido.quartoId.value, servicoId: seletorServico.value, observacao: pedido.observacao.value.trim() };
        if (responsavelServico.value) body.camareiraId = responsavelServico.value;
        seletorServico.disabled = true;
        responsavelServico.disabled = true;
        enviandoPedido = true; pedido.querySelectorAll('input,select,button').forEach(el => el.disabled = true);
        try { const r = await api.post('/limpezas', body); responsavelServico.invalidate(); dlgServico.close(); toast(r.criada === false ? 'Já existe um serviço solicitado para este quarto.' : 'Serviço solicitado'); await carregar(); }
        catch (e) { toast(e.message, true); }
        finally { enviandoPedido = false; pedido.querySelectorAll('input,select,button').forEach(el => el.disabled = false); seletorServico.disabled = false; responsavelServico.disabled = false; }
    });

    tbody.addEventListener('click', async (ev) => {
        const b = ev.target.closest('button');
        if (!b) return;
        try {
            if (b.dataset.limpeza) {
                const quarto = quartosAtuais.find(q => q.id === b.dataset.limpeza);
                if (!quarto || roomCleaningRestriction(quarto) || !servicos.length) return;
                pedido.reset(); pedido.quartoId.value = quarto.id; seletorServico.value = servicos.some(s => s.id === 'limpeza') ? 'limpeza' : ''; descreverServico();
                document.getElementById('pedido-quarto-nome').textContent = quarto.numero;
                pedido.querySelector('[type=submit]').disabled = true;
                dlgServico.showModal();
                await responsavelServico.load({ reset: true });
            }
        } catch (e) { toast(e.message, true); }
    });

    onReady(({ usuario }) => {
        if (usuario.role === 'camareira' && !employeeIsManagementView(usuario)) {
            document.getElementById('quartos-camareira').hidden = false;
            const map = createMaidRoomMap({ root: document.getElementById('maid-quartos-map'), usuarioId: usuario.uid, api, esc, toast, animateNumber, compact: true, refreshHost: document.getElementById('maid-quartos-refresh'),
                getServerTimeAnchor, preview: false, roomServiceFeed: getRoomServiceFeed(),
                onChanged: async ({ action }) => { await map.refresh({ forcar: true }); if (action === 'start') location.href = '/#meus-servicos'; },
                onOpenOwn: () => { location.href = '/#meus-servicos'; },
            });
            map.refresh();
            createOperationRefresh({ reload: () => map.refresh(), blocked: () => map.busy, collections: ['quartos', 'limpezas', 'pedidos_quarto', 'proximos_checkins'] });
            return;
        }
        document.getElementById('quartos-gestao').hidden = false;
        createOperationRefresh({ reload: carregar, blocked: () => enviandoPedido || gerenciandoServico || salvandoDisponibilidade || Boolean(carregandoQuartos), collections: ['quartos', 'limpezas', 'pedidos_quarto', 'proximos_checkins'] });
        getRoomServiceFeed().then(feed => feed?.subscribe(response => {
            if (document.hidden || document.getElementById('conteudo').inert) return;
            roomServiceIndex = createRoomServiceIndex(response.itens);
            renderQuartos();
        })).catch(() => {});
        window.addEventListener('zanotto:suspend', () => { roomServiceIndex = createRoomServiceIndex([]); renderQuartos(); });
        return Promise.all([carregar(), carregarServicos()]).catch(e => { if (!catalogoCarregado) document.getElementById('pedido-servico-status').textContent = 'Não foi possível carregar os serviços. Atualize a página para tentar novamente.'; toast(e.message, true); });
    });
</script>
