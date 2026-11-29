<!-- Visão da camareira -->
<section id="view-camareira" hidden>
    <h1>Olá, <span data-bind="usuario"></span></h1>

    <div class="card turno">
        <div class="turno-status"><span class="ponto" id="ponto-turno"></span><span id="texto-turno">…</span></div>
        <button class="btn" id="btn-turno" disabled>…</button>
    </div>

    <div class="cards-resumo">
        <div class="card resumo"><small>Para limpar</small><strong id="qtd-pendentes">-</strong></div>
        <div class="card resumo"><small>Ganhos no mês</small><strong id="ganhos-mes">-</strong></div>
    </div>

    <h2>Minhas limpezas</h2>
    <div id="lista-tarefas" class="lista-tarefas"><p class="muted">Carregando…</p></div>
</section>

<!-- Visão do gestor -->
<section id="view-gestor" hidden>
    <h1>Painel</h1>

    <div class="card">
        <h2 style="margin-top:0">Camareiras em turno</h2>
        <p class="muted" id="resumo-turno"></p>
        <table class="table">
            <thead><tr><th>Camareira</th><th>Em turno desde</th><th>Limpezas recebidas hoje</th><th></th></tr></thead>
            <tbody id="lista-turno"><tr><td colspan="4">Carregando…</td></tr></tbody>
        </table>
    </div>

    <h2>Quartos</h2>
    <div class="legenda">
        <span class="badge st-sujo">Sujo</span>
        <span class="badge st-andamento">Em limpeza</span>
        <span class="badge st-limpo">Limpo</span>
        <button class="btn btn-link" id="btn-atualizar">Atualizar</button>
    </div>
    <div id="grade-quartos" class="grade-quartos"><p class="muted">Carregando…</p></div>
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
    function cardQuarto(q, extra = '') {
        const st = STATUS_QUARTO[q.statusLimpeza] || {};
        return `<div class="quarto ${st.classe || ''}">
            <strong>${esc(q.numero)}</strong>
            <small>${esc(q.tipo || q.nome || '')}</small>
            ${badge(STATUS_QUARTO, q.statusLimpeza)}
            ${extra}
        </div>`;
    }

    async function carregarGestor() {
        const [quartos, ativas, painel] = await Promise.all([
            api.get('/quartos'), api.get('/limpezas/ativas'), api.get('/presenca'),
        ]);
        document.getElementById('resumo-turno').textContent =
            `${painel.emTurno.length} em turno · ${painel.naFila} limpeza(s) aguardando camareira`;
        document.getElementById('lista-turno').innerHTML = painel.emTurno.length
            ? painel.emTurno.map(p => `<tr><td><strong>${esc(p.nome)}</strong></td><td>${dataHora(p.desde)}</td><td>${p.recebidasHoje}</td>
                <td><button class="btn btn-link" data-encerrar="${esc(p.id)}" data-nome="${esc(p.nome)}">Encerrar turno</button></td></tr>`).join('')
            : '<tr><td colspan="4">Ninguém em turno agora. As novas limpezas ficam na fila.</td></tr>';

        const porQuarto = Object.fromEntries(ativas.map(l => [l.quartoId, l]));
        document.getElementById('grade-quartos').innerHTML = quartos.length
            ? quartos.map(q => {
                const l = porQuarto[q.id];
                return cardQuarto(q, l ? `<small>${esc(l.camareiraNome || 'Na fila')}</small>` : '');
            }).join('')
            : '<p class="muted">Nenhum quarto. Cadastre em <a href="/quartos">Quartos</a> ou conecte o Artax.</p>';
    }

    document.getElementById('lista-turno').addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-encerrar]');
        if (!b || !confirm(`Encerrar o turno de ${b.dataset.nome}? As limpezas não iniciadas vão para outra camareira.`)) return;
        try {
            const r = await api.post(`/presenca/${b.dataset.encerrar}/checkout`, {});
            toast(`Turno encerrado · ${r.repassadas} limpeza(s) repassada(s)`);
            carregarGestor();
        } catch (e) { toast(e.message, true); }
    });
    document.getElementById('btn-atualizar').addEventListener('click', carregarGestor);

    onReady(({ usuario }) => {
        if (usuario.role === 'camareira') {
            document.getElementById('view-camareira').hidden = false;
            carregarCamareira().catch(e => toast(e.message, true));
            setInterval(() => carregarCamareira().catch(() => {}), 60_000);
        } else {
            document.getElementById('view-gestor').hidden = false;
            carregarGestor().catch(e => toast(e.message, true));
            setInterval(() => carregarGestor().catch(() => {}), 60_000);
        }
    });
</script>
