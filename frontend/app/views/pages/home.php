<!-- Visão da camareira -->
<section id="view-camareira" class="casa-page casa-dashboard" hidden>
    <div class="page-heading casa-heading"><div><span class="eyebrow">A ROTINA DA CASA</span><h1>Olá, <span data-bind="usuario"></span>.</h1><p class="muted">Seu cuidado faz a casa acontecer.</p></div></div>

    <div class="turno duty-strip">
        <div class="turno-status"><span class="ponto" id="ponto-turno"></span><span id="texto-turno">…</span></div>
        <button class="btn" id="btn-turno" disabled>…</button>
    </div>

    <div class="cards-resumo">
        <div class="resumo"><small>Para limpar</small><strong id="qtd-pendentes">—</strong></div>
        <div class="resumo"><small>Ganhos no mês</small><strong id="ganhos-mes">—</strong></div>
    </div>

    <div class="section-heading"><h2>Minhas limpezas</h2><span class="muted">Distribuídas por rodízio</span></div>
    <div id="lista-tarefas" class="lista-tarefas"><p class="muted">Carregando…</p></div>
</section>

<!-- Visão do gestor -->
<section id="view-gestor" class="casa-page casa-dashboard" hidden>
    <div class="page-heading casa-heading"><div><span class="eyebrow">A ROTINA DA CASA</span><h1>Visão geral</h1><p class="muted">Quartos e equipe em um só lugar.</p></div><button type="button" class="btn btn-outline" id="btn-atualizar" disabled>Atualizar</button></div>

    <div class="operation-kpis casa-summary" aria-label="Resumo dos quartos">
        <div class="kpi kpi-featured"><span class="kpi-label">Quartos da casa<span class="kpi-icon"><?= icon('rooms') ?></span></span><strong id="kpi-total">—</strong><small>Na propriedade</small></div>
        <div class="kpi kpi-clean"><span class="kpi-label">Limpo<span class="kpi-icon"><?= icon('clean') ?></span></span><strong id="kpi-limpos">—</strong><small>Prontos para receber</small></div>
        <div class="kpi kpi-progress"><span class="kpi-label">Limpando<span class="kpi-icon"><?= icon('progress') ?></span></span><strong id="kpi-andamento">—</strong><small>Cuidados em andamento</small></div>
        <div class="kpi kpi-dirty"><span class="kpi-label">Sujo<span class="kpi-icon"><?= icon('pending') ?></span></span><strong id="kpi-sujos">—</strong><small>Aguardando cuidado</small></div>
    </div>

    <div class="dashboard-layout">
    <div class="dashboard-primary">
    <section class="dashboard-panel room-map-panel" aria-labelledby="titulo-mapa">
    <div class="section-heading rooms-heading"><div><h2 id="titulo-mapa">Mapa de quartos</h2></div><a class="text-link" href="/quartos">Gerenciar</a></div>
    <div class="rooms-toolbar">
        <div class="room-filters" role="group" aria-label="Filtrar quartos por situação"><button type="button" data-room-filter="" aria-pressed="true">Todos</button><button type="button" data-room-filter="limpo" aria-pressed="false"><span class="status-dot st-limpo"></span>Limpo</button><button type="button" data-room-filter="em_limpeza" aria-pressed="false"><span class="status-dot st-andamento"></span>Limpando</button><button type="button" data-room-filter="sujo" aria-pressed="false"><span class="status-dot st-sujo"></span>Sujo</button></div>
        <label class="room-search"><span class="sr-only">Buscar quarto ou categoria</span><input type="search" id="buscar-quarto" placeholder="Buscar quarto ou categoria" autocomplete="off"></label>
    </div>
    <div id="grade-quartos" class="grade-quartos"><p class="muted">Carregando…</p></div>
    <p class="dashboard-freshness" id="painel-atualizado" role="status"></p>
    </section>
    </div>

    <aside class="dashboard-aside" aria-label="Resumo da operação">
    <section class="dashboard-panel distribution-panel" aria-labelledby="titulo-distribuicao">
        <div class="section-heading"><h2 id="titulo-distribuicao">Situação dos quartos</h2><img class="topic-illustration" src="<?= asset('img/icons-modern/overview.png') ?>" width="36" height="36" alt="" aria-hidden="true"></div>
        <div class="room-distribution" id="room-distribution" role="img" aria-label="Aguardando dados da distribuição dos quartos">
            <div class="distribution-ring" aria-hidden="true"><div class="distribution-center"><strong id="distribution-percent">—</strong><span>limpo</span></div></div>
        </div>
        <dl class="distribution-key">
            <div class="st-limpo"><dt><span class="status-dot st-limpo"></span>Limpo</dt><dd id="distribution-clean">—</dd></div>
            <div class="st-andamento"><dt><span class="status-dot st-andamento"></span>Limpando</dt><dd id="distribution-progress">—</dd></div>
            <div class="st-sujo"><dt><span class="status-dot st-sujo"></span>Sujo</dt><dd id="distribution-dirty">—</dd></div>
        </dl>
    </section>

    <section class="operation-team dashboard-panel" id="equipe-em-turno" aria-labelledby="titulo-equipe-turno">
        <div class="section-heading"><h2 id="titulo-equipe-turno">Equipe em turno</h2><img class="topic-illustration" src="<?= asset('img/icons-modern/team.png') ?>" width="36" height="36" alt="" aria-hidden="true"></div>
        <p class="muted" id="resumo-turno">Carregando equipe…</p>
        <div class="table-scroll"><table class="table responsive-table team-table">
            <thead><tr><th scope="col">Camareira</th><th scope="col">Início do turno</th><th scope="col">Limpezas hoje</th><th scope="col"><span class="sr-only">Ações</span></th></tr></thead>
            <tbody id="lista-turno"><tr><td colspan="4">Carregando…</td></tr></tbody>
        </table></div>
        <a class="text-link panel-link" href="/usuarios">Ver equipe</a>
    </section>
    <section class="dashboard-panel active-cleanings-panel" aria-labelledby="titulo-limpezas-abertas">
        <div class="section-heading"><h2 id="titulo-limpezas-abertas">Limpezas em aberto</h2><span class="count-pill" id="dashboard-ativas-count">—</span></div>
        <div id="dashboard-ativas" class="active-cleanings-list"><p class="muted">Carregando limpezas…</p></div>
        <a class="text-link panel-link" href="/limpezas">Ver limpezas</a>
    </section>
    </aside>
    </div>
</section>

<dialog id="dlg-room-service" class="dialog service-request-dialog" aria-labelledby="room-service-title">
    <h2 id="room-service-title">Solicitar serviço</h2><p class="muted">Quarto <strong id="room-service-name"></strong></p>
    <form id="form-room-service" method="post" action="/">
        <input type="hidden" name="quartoId">
        <label>Serviço<select name="servicoId" required disabled></select></label>
        <p class="muted" id="room-service-description" role="status"></p>
        <label>Observação (opcional)<input name="observacao" maxlength="300" placeholder="Orientação para a equipe"></label>
        <p class="erro" id="room-service-error" role="alert" hidden></p>
        <div class="form-actions"><button class="btn btn-primary" type="submit" disabled>Solicitar serviço</button><button class="btn btn-secundario" type="button" data-close-room-dialog>Cancelar</button></div>
    </form>
</dialog>
<dialog id="dlg-room-active" class="dialog service-request-dialog" aria-labelledby="room-active-title">
    <h2 id="room-active-title">Serviço do quarto</h2><div id="room-active-content"></div>
    <div class="form-actions"><a class="btn btn-primary" id="room-manage-service" href="/limpezas">Gerenciar serviço</a><button type="button" class="btn btn-secundario" data-close-room-dialog>Fechar</button></div>
</dialog>
<dialog id="dlg-room-qr" class="dialog room-quick-qr" aria-labelledby="room-qr-title">
    <div class="qr-print"><h2 id="room-qr-title">QR do quarto <span id="room-qr-name"></span></h2>
        <p id="room-qr-status" class="muted" role="status">Carregando QR Code…</p>
        <img id="room-qr-image" alt="QR Code do quarto para solicitar limpeza ou arrumação" width="260" height="260" hidden>
        <p>Precisa de limpeza ou arrumação? Leia o QR Code.</p><small class="muted" id="room-qr-url"></small>
    </div>
    <div class="dialog-acoes"><button type="button" class="btn btn-primary" id="room-qr-print" disabled>Imprimir QR</button><button type="button" class="btn btn-secundario" data-close-room-dialog>Fechar</button></div>
</dialog>

<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, state, toast, esc, badge, moeda, dataHora, STATUS_QUARTO, STATUS_LIMPEZA, ORIGEM, inicioDoMesISO, hojeISO, animateNumber } from '<?= asset('js/app.js') ?>';
    import { tirarFoto } from <?= json_encode(asset('js/camera.js'), JSON_UNESCAPED_SLASHES) ?>;

    // =================== Camareira ===================
    let minFotos = 0;
    let emTurno = false;
    let ocupada = false; // não recarrega a lista enquanto a câmera/envio está em uso

    function blocoFotos(t) {
        const qtd = (t.fotos || []).length;
        const falta = Math.max(0, minFotos - qtd);
        return `
            <div class="fotos" data-fotos="${esc(t.id)}">
                <div class="fotos-thumbs"></div>
                <button type="button" class="btn btn-secundario btn-grande" data-foto="${esc(t.id)}" data-quarto="${esc(t.quartoNumero)}">
                    Tirar foto do quarto limpo
                </button>
                <small class="muted">${qtd} foto(s)${minFotos ? ` · mínimo ${minFotos}` : ''}</small>
            </div>
            <button class="btn btn-sucesso btn-grande" data-acao="concluir" data-id="${esc(t.id)}" ${falta ? 'disabled' : ''}>
                ${falta ? `Tire mais ${falta} foto(s) para finalizar` : 'Finalizar limpeza'}
            </button>`;
    }

    async function carregarMiniaturas(t) {
        if (!(t.fotos || []).length) return;
        const fotos = await api.get(`/limpezas/${t.id}/fotos`);
        const box = document.querySelector(`[data-fotos="${CSS.escape(t.id)}"] .fotos-thumbs`);
        if (!box) return;
        box.innerHTML = fotos.map(f => `
            <div class="thumb"><img src="${esc(f.url)}" alt="Foto da limpeza" loading="lazy">
            <button type="button" class="thumb-remover" data-remover="${esc(f.id)}" data-limpeza="${esc(t.id)}" aria-label="Apagar foto">Remover</button></div>`).join('');
    }

    function mostrarTurno(p) {
        emTurno = Boolean(p.disponivel);
        document.getElementById('ponto-turno').classList.toggle('on', emTurno);
        document.getElementById('texto-turno').textContent = emTurno
            ? `Em turno desde ${dataHora(p.desde)}` : 'Fora do turno';
        const btn = document.getElementById('btn-turno');
        btn.disabled = false;
        btn.className = `btn ${emTurno ? 'btn-perigo' : 'btn-primary'}`;
        btn.textContent = emTurno ? 'Encerrar turno' : 'Iniciar turno';
    }

    async function carregarCamareira({ forcar = false } = {}) {
        if (ocupada && !forcar) return;
        const [presenca, tarefas, resumo, regras] = await Promise.all([
            api.get('/presenca/eu'),
            api.get('/limpezas/ativas'),
            api.get(`/financeiro/resumo?de=${inicioDoMesISO()}&ate=${hojeISO()}`),
            api.get('/limpezas/regras'),
        ]);
        mostrarTurno(presenca);
        minFotos = regras.minFotosConclusao || 0;
        animateNumber('qtd-pendentes', tarefas.length, { format: 'integer' });
        animateNumber('ganhos-mes', resumo.totais.total, { format: 'currency', decimals: 2 });

        const el = document.getElementById('lista-tarefas');
        if (!emTurno && !tarefas.length) {
            el.innerHTML = '<div class="card fora-turno"><p>Toque em <strong>Iniciar turno</strong> quando chegar.<br>As limpezas são divididas por rodízio entre quem está em turno.</p></div>';
            return;
        }
        el.innerHTML = tarefas.length ? tarefas.map(t => `
            <div class="card tarefa">
                <div class="tarefa-topo">
                    <strong>Quarto ${esc(t.quartoNumero)}</strong>
                    ${badge(STATUS_LIMPEZA, t.status)}
                </div>
                <span class="service-label">${esc(t.servicoNome || 'Limpeza')}</span>
                <small class="muted">${esc(ORIGEM[t.origem] || t.origem)} · ${dataHora(t.solicitadoEm)}</small>
                ${t.observacao ? `<p class="obs">${esc(t.observacao)}</p>` : ''}
                ${t.status === 'pendente'
                    ? `<button class="btn btn-primary btn-grande" data-acao="iniciar" data-id="${esc(t.id)}">Iniciar limpeza</button>`
                    : blocoFotos(t)}
            </div>`).join('')
            : '<p class="muted">Tudo em dia por aqui. As próximas limpezas aparecem nesta tela.</p>';
        tarefas.filter(t => t.status === 'em_andamento').forEach(t => carregarMiniaturas(t).catch(() => {}));
    }

    document.getElementById('btn-turno').addEventListener('click', async (ev) => {
        const sair = emTurno;
        if (sair && !confirm('Encerrar o turno? As limpezas que você ainda não começou vão para outra camareira.')) return;
        ev.target.disabled = true;
        try {
            const r = await api.post(sair ? '/presenca/checkout' : '/presenca/checkin', {});
            toast(sair
                ? `Turno encerrado${r.repassadas ? ` · ${r.repassadas} limpeza(s) repassada(s)` : ''}`
                : `Turno iniciado${r.recebidasDaFila ? ` · você recebeu ${r.recebidasDaFila} limpeza(s)` : ''}`);
        } catch (e) { toast(e.message, true); }
        carregarCamareira({ forcar: true });
    });

    const lista = document.getElementById('lista-tarefas');
    lista.addEventListener('click', async (ev) => {
        const foto = ev.target.closest('[data-foto]');
        if (foto) {
            ocupada = true;
            try {
                const blob = await tirarFoto({ legenda: `${state.empresa?.nome || ''} · Quarto ${foto.dataset.quarto}` });
                if (blob) {
                    toast('Enviando foto…');
                    await api.post(`/limpezas/${foto.dataset.foto}/fotos`, blob);
                    toast('Foto enviada');
                }
            } catch (e) { toast(e.message, true); }
            ocupada = false;
            return carregarCamareira({ forcar: true });
        }

        const rem = ev.target.closest('[data-remover]');
        if (rem) {
            if (!confirm('Apagar esta foto?')) return;
            try {
                await api.del(`/limpezas/${rem.dataset.limpeza}/fotos/${rem.dataset.remover}`);
                await carregarCamareira({ forcar: true });
            } catch (e) { toast(e.message, true); }
            return;
        }

        const btn = ev.target.closest('[data-acao]');
        if (!btn) return;
        if (btn.dataset.acao === 'concluir' && !confirm('Confirmar que a limpeza foi finalizada?')) return;
        btn.disabled = true;
        try {
            await api.post(`/limpezas/${btn.dataset.id}/${btn.dataset.acao}`, {});
            toast(btn.dataset.acao === 'iniciar' ? 'Limpeza iniciada' : 'Limpeza finalizada!');
            carregarCamareira({ forcar: true });
        } catch (e) { toast(e.message, true); btn.disabled = false; }
    });

    // =================== Gestor ===================
    let quartosAtuais = [];
    let limpezasAtuais = {};
    let filtroQuarto = '';
    let servicosRapidos = null, carregandoServicos = null, enviandoServico = false;
    let versaoDialogo = 0, versaoQr = 0;
    const qrCache = new Map(), qrPendentes = new Map();
    const pedidoRapido = document.getElementById('form-room-service');
    const pedidoDialogo = document.getElementById('dlg-room-service');
    const ativoDialogo = document.getElementById('dlg-room-active');
    const qrDialogo = document.getElementById('dlg-room-qr');
    const ROOM_ART = <?= json_encode(['limpo' => asset('img/icons-modern/clean.png'), 'em_limpeza' => asset('img/icons-modern/progress.png'), 'sujo' => asset('img/icons-modern/pending.png')], JSON_UNESCAPED_SLASHES | JSON_HEX_TAG) ?>;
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
    function cardQuarto(q, extra = '') {
        const st = STATUS_QUARTO[q.statusLimpeza] || {};
        const nome = identidadeQuarto(q);
        return `<div class="quarto ${st.classe || ''}" role="group" aria-label="Quarto ${esc(nome.completo)}">
            <span class="room-card-top"><span class="room-prefix">QUARTO</span><img class="room-status-art" src="${esc(ROOM_ART[q.statusLimpeza] || ROOM_ART.sujo)}" width="26" height="26" alt="" aria-hidden="true"></span><strong class="${nome.numerico ? 'room-title-number' : 'room-title-name'}" title="${esc(nome.completo)}">${esc(nome.titulo)}</strong>
            ${nome.categoria ? `<small class="room-category" title="${esc(q.tipo || q.nome || nome.completo)}">${esc(nome.categoria)}</small>` : ''}
            ${badge(STATUS_QUARTO, q.statusLimpeza)}
            ${extra}
        </div>`;
    }

    function renderQuartos() {
        const busca = document.getElementById('buscar-quarto').value.trim().toLocaleLowerCase('pt-BR');
        const quartos = quartosAtuais.filter(q => (!filtroQuarto || q.statusLimpeza === filtroQuarto)
            && `${q.numero} ${q.tipo || ''} ${q.nome || ''}`.toLocaleLowerCase('pt-BR').includes(busca));
        document.getElementById('grade-quartos').innerHTML = quartos.length
            ? quartos.map(q => {
                const l = limpezasAtuais[q.id];
                const ativo = Boolean(l || q.limpezaAtivaId);
                const resumo = l ? `${esc(l.servicoNome || 'Limpeza')} · ${esc(l.camareiraNome || 'Aguardando equipe')}` : ativo ? 'Serviço em aberto' : 'Sem serviço ativo';
                const acoes = `<div class="room-quick-actions"><button type="button" class="room-quick-primary" data-room-action="${ativo ? 'active' : 'request'}" data-room-id="${esc(q.id)}" aria-label="${ativo ? 'Ver serviço' : 'Solicitar serviço'} do quarto ${esc(q.numero)}">${ativo ? 'Ver serviço' : 'Solicitar'}</button><button type="button" data-room-action="qr" data-room-id="${esc(q.id)}" aria-label="Ver QR Code do quarto ${esc(q.numero)}">QR Code</button></div>`;
                return cardQuarto(q, `<small class="room-assignee">${resumo}</small>${acoes}`);
            }).join('')
            : `<div class="empty-state"><strong>${quartosAtuais.length ? 'Nenhum quarto encontrado' : 'Sua operação começa aqui'}</strong><p>${quartosAtuais.length ? 'Experimente outro número ou filtro.' : 'Cadastre seus quartos ou conecte o Artax para começar a acompanhar a propriedade.'}</p>${quartosAtuais.length ? '' : '<a class="btn btn-primary" href="/quartos">Cadastrar quartos</a>'}</div>`;
    }
    function mostrarDistribuicao(quartos) {
        const total = quartos.length;
        const limpos = quartos.filter(q => q.statusLimpeza === 'limpo').length;
        const andamento = quartos.filter(q => q.statusLimpeza === 'em_limpeza').length;
        const sujos = quartos.filter(q => q.statusLimpeza === 'sujo').length;
        const desconhecidos = total - limpos - andamento - sujos;
        const chart = document.getElementById('room-distribution');
        const percentual = valor => total ? valor / total * 100 : 0;
        chart.style.setProperty('--clean-end', `${percentual(limpos)}%`);
        chart.style.setProperty('--progress-end', `${percentual(limpos + andamento)}%`);
        chart.style.setProperty('--dirty-end', `${percentual(limpos + andamento + sujos)}%`);
        chart.setAttribute('aria-label', `${total} quartos: ${limpos} limpos, ${andamento} limpando, ${sujos} sujos${desconhecidos ? `, ${desconhecidos} sem situação informada` : ''}.`);
        animateNumber('distribution-percent', Math.round(percentual(limpos)), { format: 'percent' });
        animateNumber('distribution-clean', limpos, { format: 'integer' });
        animateNumber('distribution-progress', andamento, { format: 'integer' });
        animateNumber('distribution-dirty', sujos, { format: 'integer' });
    }
    document.getElementById('buscar-quarto').addEventListener('input', renderQuartos);
    document.querySelectorAll('[data-room-filter]').forEach(btn => btn.addEventListener('click', () => {
        filtroQuarto = btn.dataset.roomFilter;
        document.querySelectorAll('[data-room-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === btn)));
        renderQuartos();
    }));

    function descricaoRapida() {
        document.getElementById('room-service-description').textContent = servicosRapidos?.find(s => s.id === pedidoRapido.servicoId.value)?.descricao || '';
    }
    function carregarServicosRapidos() {
        if (servicosRapidos) return Promise.resolve(servicosRapidos);
        if (!carregandoServicos) carregandoServicos = api.get('/servicos').then(lista => {
            servicosRapidos = lista.filter(s => s.ativo); return servicosRapidos;
        }).finally(() => { carregandoServicos = null; });
        return carregandoServicos;
    }
    async function abrirPedidoRapido(quarto) {
        const ticket = ++versaoDialogo;
        pedidoRapido.reset(); pedidoRapido.quartoId.value = quarto.id;
        pedidoRapido.servicoId.disabled = true; pedidoRapido.servicoId.innerHTML = '<option value="">Carregando serviços…</option>';
        pedidoRapido.querySelector('[type=submit]').disabled = true;
        document.getElementById('room-service-error').hidden = true;
        document.getElementById('room-service-description').textContent = '';
        document.getElementById('room-service-name').textContent = quarto.numero;
        pedidoDialogo.showModal();
        try {
            const lista = await carregarServicosRapidos();
            if (ticket !== versaoDialogo || !pedidoDialogo.open) return;
            pedidoRapido.servicoId.innerHTML = '<option value="">Escolha o serviço</option>' + lista.map(s => `<option value="${esc(s.id)}">${esc(s.nome)}</option>`).join('');
            pedidoRapido.servicoId.value = lista.some(s => s.id === 'limpeza') ? 'limpeza' : '';
            pedidoRapido.servicoId.disabled = !lista.length;
            pedidoRapido.querySelector('[type=submit]').disabled = !lista.length;
            if (!lista.length) document.getElementById('room-service-description').innerHTML = 'Nenhum serviço disponível. <a href="/servicos">Gerenciar serviços</a>.';
            else descricaoRapida();
        } catch (e) {
            if (ticket !== versaoDialogo || !pedidoDialogo.open) return;
            const erro = document.getElementById('room-service-error'); erro.textContent = e.message; erro.hidden = false;
        }
    }
    pedidoRapido.servicoId.addEventListener('change', descricaoRapida);
    pedidoDialogo.addEventListener('close', () => { versaoDialogo++; });
    pedidoDialogo.addEventListener('cancel', ev => { if (enviandoServico) ev.preventDefault(); });
    pedidoRapido.addEventListener('submit', async ev => {
        ev.preventDefault(); if (enviandoServico || pedidoRapido.querySelector('[type=submit]').disabled) return;
        const body = { quartoId: pedidoRapido.quartoId.value, servicoId: pedidoRapido.servicoId.value, observacao: pedidoRapido.observacao.value.trim() };
        enviandoServico = true; pedidoRapido.setAttribute('aria-busy', 'true');
        pedidoRapido.querySelectorAll('input,select,button').forEach(el => el.disabled = true);
        const erro = document.getElementById('room-service-error'); erro.hidden = true;
        try {
            const resposta = await api.post('/limpezas', body);
            pedidoDialogo.close();
            toast(resposta.criada === false ? 'Já existe um serviço solicitado para este quarto.' : 'Serviço solicitado');
            await carregarGestor().catch(() => toast('Serviço registrado. Atualize o painel para conferir.'));
        } catch (e) { erro.textContent = e.message; erro.hidden = false; }
        finally {
            enviandoServico = false; pedidoRapido.removeAttribute('aria-busy');
            pedidoRapido.querySelectorAll('input,select,button').forEach(el => el.disabled = false);
        }
    });
    async function abrirServicoAtivo(quarto) {
        let servico = limpezasAtuais[quarto.id];
        const ticket = ++versaoDialogo;
        document.getElementById('room-active-title').textContent = `Quarto ${quarto.numero}`;
        document.getElementById('room-active-content').textContent = 'Carregando atendimento…';
        document.getElementById('room-manage-service').href = `/limpezas?quartoId=${encodeURIComponent(quarto.id)}`;
        ativoDialogo.showModal();
        try {
            if (!servico) {
                const lista = await api.get('/limpezas/ativas');
                limpezasAtuais = Object.fromEntries(lista.map(l => [l.quartoId, l])); servico = limpezasAtuais[quarto.id];
            }
            if (ticket !== versaoDialogo || !ativoDialogo.open) return;
            document.getElementById('room-active-content').innerHTML = servico
                ? `<div class="room-active-summary"><h3>${esc(servico.servicoNome || 'Limpeza')}</h3>${badge(STATUS_LIMPEZA, servico.status)}<dl><div><dt>Responsável</dt><dd>${esc(servico.camareiraNome || 'Aguardando equipe')}</dd></div><div><dt>Solicitado em</dt><dd>${dataHora(servico.solicitadoEm)}</dd></div></dl>${servico.observacao ? `<p class="room-active-note">${esc(servico.observacao)}</p>` : ''}</div>`
                : '<p class="muted">Não há mais um serviço ativo neste quarto. Você pode consultar o histórico.</p>';
        } catch (e) { if (ticket === versaoDialogo && ativoDialogo.open) document.getElementById('room-active-content').textContent = e.message; }
    }
    ativoDialogo.addEventListener('close', () => { versaoDialogo++; });
    async function abrirQrRapido(quarto) {
        const ticket = ++versaoQr;
        const imagem = document.getElementById('room-qr-image'), status = document.getElementById('room-qr-status');
        imagem.hidden = true; imagem.removeAttribute('src');
        status.hidden = false; status.textContent = 'Carregando QR Code…';
        document.getElementById('room-qr-print').disabled = true;
        document.getElementById('room-qr-name').textContent = quarto.numero;
        document.getElementById('room-qr-url').textContent = '';
        qrDialogo.showModal();
        try {
            if (!qrCache.has(quarto.id) && !qrPendentes.has(quarto.id)) {
                const pending = api.get(`/quartos/${encodeURIComponent(quarto.id)}/qr`).then(qr => { qrCache.set(quarto.id, qr); return qr; }).finally(() => qrPendentes.delete(quarto.id));
                qrPendentes.set(quarto.id, pending);
            }
            const qr = qrCache.get(quarto.id) || await qrPendentes.get(quarto.id);
            if (ticket !== versaoQr || !qrDialogo.open) return;
            imagem.src = qr.dataUrl; imagem.hidden = false; status.hidden = true;
            document.getElementById('room-qr-url').textContent = qr.url;
            document.getElementById('room-qr-print').disabled = false;
        } catch (e) { if (ticket === versaoQr && qrDialogo.open) status.textContent = e.message; }
    }
    qrDialogo.addEventListener('close', () => { versaoQr++; });
    document.getElementById('room-qr-print').addEventListener('click', () => window.print());
    document.querySelectorAll('[data-close-room-dialog]').forEach(button => button.addEventListener('click', () => button.closest('dialog').close()));
    document.getElementById('grade-quartos').addEventListener('click', ev => {
        const button = ev.target.closest('[data-room-action]'); if (!button || enviandoServico) return;
        const quarto = quartosAtuais.find(q => q.id === button.dataset.roomId); if (!quarto) return;
        if (button.dataset.roomAction === 'qr') void abrirQrRapido(quarto);
        else if (button.dataset.roomAction === 'active' || quarto.limpezaAtivaId || limpezasAtuais[quarto.id]) void abrirServicoAtivo(quarto);
        else void abrirPedidoRapido(quarto);
    });

    async function carregarGestor() {
        const [quartos, ativas, painel] = await Promise.all([
            api.get('/quartos'), api.get('/limpezas/ativas'), api.get('/presenca'),
        ]);
        quartosAtuais = quartos;
        limpezasAtuais = Object.fromEntries(ativas.map(l => [l.quartoId, l]));
        animateNumber('kpi-total', quartos.length, { format: 'integer' });
        animateNumber('kpi-limpos', quartos.filter(q => q.statusLimpeza === 'limpo').length, { format: 'integer' });
        animateNumber('kpi-andamento', quartos.filter(q => q.statusLimpeza === 'em_limpeza').length, { format: 'integer' });
        animateNumber('kpi-sujos', quartos.filter(q => q.statusLimpeza === 'sujo').length, { format: 'integer' });
        mostrarDistribuicao(quartos);
        animateNumber('dashboard-ativas-count', ativas.length, { format: 'integer' });
        document.getElementById('dashboard-ativas').innerHTML = ativas.length
            ? ativas.slice(0, 4).map(l => {
                const nome = identidadeQuarto({ numero: l.quartoNumero });
                return `<div class="active-cleaning"><div><strong title="${esc(nome.completo)}">${nome.numerico ? 'Quarto ' : ''}${esc(nome.titulo)}</strong><small>${esc(l.servicoNome || 'Limpeza')} · ${esc(l.camareiraNome || 'Aguardando equipe')}</small></div>${badge(STATUS_LIMPEZA, l.status)}</div>`;
            }).join('')
            : '<p class="muted">Nenhuma limpeza em aberto no momento.</p>';
        document.getElementById('resumo-turno').textContent =
            `${painel.emTurno.length} em turno · ${painel.naFila} limpeza(s) aguardando camareira`;
        document.getElementById('lista-turno').innerHTML = painel.emTurno.length
            ? painel.emTurno.map(p => `<tr><td class="cell-title" data-label="Camareira"><strong>${esc(p.nome)}</strong></td><td data-label="Início do turno">${dataHora(p.desde)}</td><td data-label="Limpezas hoje">${p.recebidasHoje}</td>
                <td class="cell-actions"><button class="btn btn-link" data-encerrar="${esc(p.id)}" data-nome="${esc(p.nome)}">Encerrar turno</button></td></tr>`).join('')
            : '<tr><td colspan="4">Ninguém em turno agora. As novas limpezas ficam na fila.</td></tr>';

        renderQuartos();
        document.getElementById('painel-atualizado').textContent = `Atualizado às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })} · atualização automática a cada minuto`;
    }

    document.getElementById('lista-turno').addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-encerrar]');
        if (!b || !confirm(`Encerrar o turno de ${b.dataset.nome}? As limpezas não iniciadas vão para outra camareira.`)) return;
        try {
            const r = await api.post(`/presenca/${b.dataset.encerrar}/checkout`, {});
            toast(`Turno encerrado · ${r.repassadas} limpeza(s) repassada(s)`);
            carregarGestor().catch(e => toast(e.message, true));
        } catch (e) { toast(e.message, true); }
    });
    const atualizarButton = document.getElementById('btn-atualizar');
    const MANUAL_REFRESH_INTERVAL = 180_000;
    let manualRefreshKey = null, nextManualRefresh = 0, monotonicRefreshEnd = 0;
    let manualRefreshBusy = false, refreshTimer = 0, refreshStorageAvailable = true;
    function syncManualRefresh() {
        if (!manualRefreshKey || !refreshStorageAvailable) return;
        try {
            const stored = Number(localStorage.getItem(manualRefreshKey));
            const deadline = Number.isFinite(stored) && stored > 0 ? stored : 0;
            if (deadline !== nextManualRefresh) {
                nextManualRefresh = deadline;
                monotonicRefreshEnd = performance.now() + Math.max(0, Math.min(MANUAL_REFRESH_INTERVAL, deadline - Date.now()));
            }
        } catch { refreshStorageAvailable = false; }
    }
    function manualRefreshRemaining() {
        syncManualRefresh();
        return Math.max(0, Math.ceil((monotonicRefreshEnd - performance.now()) / 1000));
    }
    function renderManualRefresh() {
        const remaining = manualRefreshRemaining();
        atualizarButton.disabled = !manualRefreshKey || manualRefreshBusy || remaining > 0;
        atualizarButton.setAttribute('aria-busy', String(manualRefreshBusy));
        const time = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;
        atualizarButton.textContent = manualRefreshBusy ? 'Atualizando…' : remaining ? `Atualizar · ${time}` : 'Atualizar';
        atualizarButton.title = remaining ? `Nova atualização manual disponível em ${time}` : 'Atualizar o painel';
        if ((remaining > 0 || manualRefreshBusy) && !refreshTimer) refreshTimer = setInterval(renderManualRefresh, 1000);
        else if (!remaining && !manualRefreshBusy && refreshTimer) { clearInterval(refreshTimer); refreshTimer = 0; }
    }
    async function refreshManually() {
        // Recheck inside the origin-scoped lock: another tab may have refreshed.
        if (!manualRefreshKey || manualRefreshBusy || manualRefreshRemaining()) { renderManualRefresh(); return; }
        nextManualRefresh = Date.now() + MANUAL_REFRESH_INTERVAL;
        monotonicRefreshEnd = performance.now() + MANUAL_REFRESH_INTERVAL;
        try { localStorage.setItem(manualRefreshKey, String(nextManualRefresh)); }
        catch { refreshStorageAvailable = false; }
        manualRefreshBusy = true; renderManualRefresh(); qrCache.clear();
        try { await carregarGestor(); } catch (e) { toast(e.message, true); }
        finally { manualRefreshBusy = false; renderManualRefresh(); }
    }
    atualizarButton.addEventListener('click', async () => {
        if (!manualRefreshKey || manualRefreshBusy || manualRefreshRemaining()) { renderManualRefresh(); return; }
        try {
            if (navigator.locks?.request) {
                await navigator.locks.request(manualRefreshKey, { ifAvailable: true }, lock => lock ? refreshManually() : renderManualRefresh());
            } else await refreshManually();
        } catch { toast('Não foi possível iniciar a atualização. Tente novamente.', true); renderManualRefresh(); }
    });
    window.addEventListener('storage', event => { if (event.key === manualRefreshKey || event.key === null) renderManualRefresh(); });
    window.addEventListener('focus', renderManualRefresh);
    window.addEventListener('pageshow', renderManualRefresh);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) renderManualRefresh(); });
    window.addEventListener('pagehide', () => { clearInterval(refreshTimer); refreshTimer = 0; });

    onReady(({ usuario }) => {
        if (usuario.role === 'camareira') {
            document.getElementById('view-camareira').hidden = false;
            carregarCamareira().catch(e => toast(e.message, true));
            setInterval(() => { if (!document.hidden) carregarCamareira().catch(() => {}); }, 60_000);
        } else {
            if (usuario.uid && state.empresa?.id) manualRefreshKey = `zanotto:manual-refresh:${usuario.uid}:${state.empresa.id}`;
            renderManualRefresh();
            document.getElementById('view-gestor').hidden = false;
            carregarGestor().catch(e => toast(e.message, true));
            setInterval(() => { if (!document.hidden) carregarGestor().catch(() => {}); }, 60_000);
        }
    });
</script>
