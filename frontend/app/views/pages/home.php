<!-- Visão da camareira -->
<section id="view-camareira" hidden>
    <div class="page-heading"><div><span class="eyebrow">SEU DIA, ORGANIZADO</span><h1>Olá, <span data-bind="usuario"></span>.</h1><p class="muted">Cada cuidado faz a diferença. Vamos começar?</p></div></div>

    <div class="card turno">
        <div class="turno-status"><span class="ponto" id="ponto-turno"></span><span id="texto-turno">…</span></div>
        <button class="btn" id="btn-turno" disabled>…</button>
    </div>

    <div class="cards-resumo">
        <div class="card resumo"><small>Para limpar</small><strong id="qtd-pendentes">-</strong></div>
        <div class="card resumo"><small>Ganhos no mês</small><strong id="ganhos-mes">-</strong></div>
    </div>

    <div class="section-heading"><h2>Minhas limpezas</h2><span class="muted">Distribuídas por rodízio</span></div>
    <div id="lista-tarefas" class="lista-tarefas"><p class="muted">Carregando…</p></div>
</section>

<!-- Visão do gestor -->
<section id="view-gestor" hidden>
    <div class="page-heading"><div><span class="eyebrow">TUDO PRONTO PARA RECEBER BEM</span><h1>Visão geral da operação</h1><p class="muted">Acompanhe os quartos, a equipe e o cuidado com cada detalhe.</p></div><button class="btn btn-outline" id="btn-atualizar"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5m-3-5a7 7 0 0 1 12-2l2 2M4 17l2 2a7 7 0 0 0 12-2"/></svg>Atualizar painel</button></div>

    <div class="operation-kpis" aria-label="Resumo dos quartos">
        <div class="card kpi"><span class="kpi-label">Total de quartos<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 21V4h16v17M2 21h20M9 21V7h6v14m-3-8h.01"/></svg></span><strong id="kpi-total">—</strong><small>Na propriedade</small></div>
        <div class="card kpi kpi-clean"><span class="kpi-label">Prontos para receber<span class="status-dot st-limpo"></span></span><strong id="kpi-limpos">—</strong><small>Quartos limpos</small></div>
        <div class="card kpi kpi-progress"><span class="kpi-label">Em cuidado<span class="status-dot st-andamento"></span></span><strong id="kpi-andamento">—</strong><small>Limpezas em andamento</small></div>
        <div class="card kpi kpi-dirty"><span class="kpi-label">Aguardando limpeza<span class="status-dot st-sujo"></span></span><strong id="kpi-sujos">—</strong><small>Próximos da operação</small></div>
    </div>

    <div class="card team-card">
        <div class="section-heading"><div><span class="eyebrow">QUEM CUIDA DA CASA</span><h2>Equipe em turno</h2><p class="muted" id="resumo-turno">Carregando equipe…</p></div><a class="text-link" href="/usuarios">Ver equipe <span aria-hidden="true">↗</span></a></div>
        <div class="table-scroll"><table class="table">
            <thead><tr><th>Camareira</th><th>Início do turno</th><th>Limpezas hoje</th><th><span class="sr-only">Ações</span></th></tr></thead>
            <tbody id="lista-turno"><tr><td colspan="4">Carregando…</td></tr></tbody>
        </table></div>
    </div>

    <div class="section-heading rooms-heading"><div><span class="eyebrow">CADA AMBIENTE, UM CUIDADO</span><h2>Mapa de quartos</h2></div><a class="text-link" href="/quartos">Gerenciar quartos <span aria-hidden="true">↗</span></a></div>
    <div class="rooms-toolbar">
        <div class="room-filters" role="group" aria-label="Filtrar quartos por situação"><button type="button" data-room-filter="" aria-pressed="true">Todos</button><button type="button" data-room-filter="limpo" aria-pressed="false"><span class="status-dot st-limpo"></span>Limpos</button><button type="button" data-room-filter="em_limpeza" aria-pressed="false"><span class="status-dot st-andamento"></span>Em limpeza</button><button type="button" data-room-filter="sujo" aria-pressed="false"><span class="status-dot st-sujo"></span>Sujos</button></div>
        <label class="room-search"><span class="sr-only">Buscar quarto</span><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/></svg><input type="search" id="buscar-quarto" placeholder="Buscar quarto…" autocomplete="off"></label>
    </div>
    <div id="grade-quartos" class="grade-quartos"><p class="muted">Carregando…</p></div>
    <p class="dashboard-freshness" id="painel-atualizado" role="status"></p>
</section>

<script type="module">
    import { api } from '/assets/js/api.js';
    import { onReady, state, toast, esc, badge, moeda, dataHora, STATUS_QUARTO, STATUS_LIMPEZA, ORIGEM, inicioDoMesISO, hojeISO } from '/assets/js/app.js';
    import { tirarFoto } from '/assets/js/camera.js';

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
                    📷 Tirar foto do quarto limpo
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
            <button type="button" class="thumb-remover" data-remover="${esc(f.id)}" data-limpeza="${esc(t.id)}" aria-label="Apagar foto">×</button></div>`).join('');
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
        document.getElementById('qtd-pendentes').textContent = tarefas.length;
        document.getElementById('ganhos-mes').textContent = moeda(resumo.totais.total);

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
                <small class="muted">${esc(ORIGEM[t.origem] || t.origem)} · ${dataHora(t.solicitadoEm)}</small>
                ${t.observacao ? `<p class="obs">${esc(t.observacao)}</p>` : ''}
                ${t.status === 'pendente'
                    ? `<button class="btn btn-primary btn-grande" data-acao="iniciar" data-id="${esc(t.id)}">Iniciar limpeza</button>`
                    : blocoFotos(t)}
            </div>`).join('')
            : '<p class="muted">Nenhuma limpeza no momento. Você recebe um WhatsApp quando chegar a sua vez. 🎉</p>';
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
    function cardQuarto(q, extra = '') {
        const st = STATUS_QUARTO[q.statusLimpeza] || {};
        return `<div class="quarto ${st.classe || ''}">
            <span class="room-card-top"><span class="room-prefix">QUARTO</span><span class="status-dot ${st.classe || ''}"></span></span><strong>${esc(q.numero)}</strong>
            <small>${esc(q.tipo || q.nome || '')}</small>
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
                return cardQuarto(q, l ? `<small class="room-assignee">${esc(l.camareiraNome || 'Aguardando equipe')}</small>` : '<small class="room-assignee">Sem limpeza ativa</small>');
            }).join('')
            : `<div class="empty-state"><strong>${quartosAtuais.length ? 'Nenhum quarto encontrado' : 'Sua operação começa aqui'}</strong><p>${quartosAtuais.length ? 'Experimente outro número ou filtro.' : 'Cadastre seus quartos ou conecte o Artax para começar a acompanhar a propriedade.'}</p>${quartosAtuais.length ? '' : '<a class="btn btn-primary" href="/quartos">Cadastrar quartos</a>'}</div>`;
    }
    document.getElementById('buscar-quarto').addEventListener('input', renderQuartos);
    document.querySelectorAll('[data-room-filter]').forEach(btn => btn.addEventListener('click', () => {
        filtroQuarto = btn.dataset.roomFilter;
        document.querySelectorAll('[data-room-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === btn)));
        renderQuartos();
    }));

    async function carregarGestor() {
        const [quartos, ativas, painel] = await Promise.all([
            api.get('/quartos'), api.get('/limpezas/ativas'), api.get('/presenca'),
        ]);
        quartosAtuais = quartos;
        limpezasAtuais = Object.fromEntries(ativas.map(l => [l.quartoId, l]));
        document.getElementById('kpi-total').textContent = quartos.length;
        document.getElementById('kpi-limpos').textContent = quartos.filter(q => q.statusLimpeza === 'limpo').length;
        document.getElementById('kpi-andamento').textContent = quartos.filter(q => q.statusLimpeza === 'em_limpeza').length;
        document.getElementById('kpi-sujos').textContent = quartos.filter(q => q.statusLimpeza === 'sujo').length;
        document.getElementById('resumo-turno').textContent =
            `${painel.emTurno.length} em turno · ${painel.naFila} limpeza(s) aguardando camareira`;
        document.getElementById('lista-turno').innerHTML = painel.emTurno.length
            ? painel.emTurno.map(p => `<tr><td><strong>${esc(p.nome)}</strong></td><td>${dataHora(p.desde)}</td><td>${p.recebidasHoje}</td>
                <td><button class="btn btn-link" data-encerrar="${esc(p.id)}" data-nome="${esc(p.nome)}">Encerrar turno</button></td></tr>`).join('')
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
    document.getElementById('btn-atualizar').addEventListener('click', async ev => {
        ev.currentTarget.disabled = true;
        try { await carregarGestor(); } catch (e) { toast(e.message, true); }
        finally { document.getElementById('btn-atualizar').disabled = false; }
    });

    onReady(({ usuario }) => {
        if (usuario.role === 'camareira') {
            document.getElementById('view-camareira').hidden = false;
            carregarCamareira().catch(e => toast(e.message, true));
            setInterval(() => { if (!document.hidden) carregarCamareira().catch(() => {}); }, 60_000);
        } else {
            document.getElementById('view-gestor').hidden = false;
            carregarGestor().catch(e => toast(e.message, true));
            setInterval(() => { if (!document.hidden) carregarGestor().catch(() => {}); }, 60_000);
        }
    });
</script>
