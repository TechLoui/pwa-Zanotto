<section class="casa-page artax-monitor">
    <h1 class="sr-only">Integração Artax</h1>
    <div class="page-actions"><button type="button" class="btn btn-primary" id="atualizar-artax" disabled>Atualizar painel</button></div>
    <p id="artax-atualizado" class="artax-observed">Aguardando a primeira leitura do painel.</p>
    <p id="artax-monitor-feedback" class="artax-feedback" role="status" hidden></p>
    <div id="artax-loading" class="artax-panel artax-loading" role="status"><span class="artax-loading-line" aria-hidden="true"></span><p>Carregando o monitoramento da propriedade…</p></div>
    <div id="artax-dashboard" hidden>
        <section class="artax-panel artax-connection" aria-labelledby="artax-status-title">
            <div class="section-heading"><h2 id="artax-status-title">Sincronização da propriedade</h2><span id="artax-estado-geral" class="badge st-neutro">—</span></div>
            <dl class="artax-state-grid"><div><dt>Configuração</dt><dd id="artax-configurado">—</dd></div><div><dt>Integração</dt><dd id="artax-ativo">—</dd></div><div><dt>Rotina automática</dt><dd id="artax-rotina">—</dd></div></dl>
            <p id="artax-rotina-note" class="muted"></p>
            <div class="artax-last-run"><div><span id="artax-ultima-leitura-label">Última tentativa</span><strong id="artax-ultimo-sync">—</strong></div><div><span>Resultado observado</span><strong id="artax-ultimo-resultado">—</strong></div></div>
            <p id="artax-ultimo-erro" class="artax-inline-error" hidden></p>
        </section>
        <section class="artax-metrics" aria-labelledby="artax-metrics-title">
            <div class="section-heading"><div><h2 id="artax-metrics-title">Requisições do PWA</h2><p id="artax-janela" class="muted"></p></div></div>
            <div class="artax-metric-grid">
                <article class="artax-metric artax-metric-featured"><span>Requisições enviadas</span><strong id="artax-requisicoes">—</strong><small>Chamadas HTTP feitas pelo PWA</small></article>
                <article class="artax-metric"><span>Respostas sem erro</span><strong id="artax-sucessos">—</strong><small>Respostas HTTP 2xx</small></article>
                <article class="artax-metric"><span>Falhas</span><strong id="artax-falhas">—</strong><small>Respostas com erro ou falhas de rede</small></article>
                <article class="artax-metric"><span>Requisições economizadas</span><strong id="artax-economizadas">—</strong><small id="artax-economia-detalhe">—</small></article>
            </div>
            <dl class="artax-secondary-metrics"><div><dt>Respostas 429</dt><dd id="artax-429">—</dd></div><div><dt>Novas tentativas</dt><dd id="artax-retries">—</dd></div><div><dt>Bloqueios locais</dt><dd id="artax-bloqueadas">—</dd></div><div><dt>Latência média</dt><dd id="artax-latencia">—</dd></div></dl>
            <p class="artax-scope">Somente chamadas feitas pelo PWA entram nestas métricas. Os dados ficam na memória do backend e recomeçam quando ele reinicia. <span id="artax-processo-inicio"></span> Contagens zeradas não comprovam comunicação com a Artax.</p>
        </section>
        <section class="artax-panel artax-chart-panel" aria-labelledby="artax-serie-title">
            <div class="section-heading"><div><h2 id="artax-serie-title">Volume por hora</h2><p class="muted">Últimas 24 horas. A hora atual ainda está em andamento.</p></div><div class="artax-chart-legend"><span><i class="artax-key-total" aria-hidden="true"></i>Requisições</span><span><i class="artax-key-error" aria-hidden="true"></i>Falhas incluídas</span></div></div>
            <p id="artax-serie-vazia" class="artax-empty" hidden>Nenhuma requisição PWA registrada nesta janela.</p>
            <ol id="artax-serie" class="artax-series" aria-label="Requisições e falhas por hora"></ol>
        </section>
        <section class="artax-panel artax-logs-panel" aria-labelledby="artax-logs-title">
            <div class="artax-logs-heading"><div><h2 id="artax-logs-title">Eventos recentes</h2><p id="artax-logs-contagem" class="muted"></p></div><label>Exibir eventos<select id="artax-log-filtro"><option value="todos">Todos</option><option value="sucessos">Respostas sem erro</option><option value="falhas">Falhas HTTP e de rede</option><option value="429">Respostas 429</option><option value="economia">Cache e consultas compartilhadas</option><option value="bloqueios">Bloqueios locais</option></select></label></div>
            <p class="artax-log-caption">Até 50 eventos recentes da janela. O filtro altera somente esta lista.</p>
            <div class="artax-table-wrap" role="region" aria-label="Eventos de requisições do PWA" tabindex="0"><table class="table responsive-table artax-log-table"><thead><tr><th scope="col">Data e hora</th><th scope="col">Atividade</th><th scope="col">Método e rota</th><th scope="col">Resultado</th><th scope="col">Tempo</th></tr></thead><tbody id="artax-logs"></tbody></table></div>
        </section>
    </div>
</section>
<script type="module">
    import { api } from '<?= asset('js/api.js') ?>';
    import { onReady, esc, animateNumber, employeeCanManage } from '<?= asset('js/app.js') ?>';
    const button = document.getElementById('atualizar-artax'), feedback = document.getElementById('artax-monitor-feedback');
    const logFilter = document.getElementById('artax-log-filtro'), table = document.getElementById('artax-logs');
    const INTERVAL = 180_000, timeZone = 'America/Sao_Paulo';
    let snapshot = null, observedAt = null, busy = false, refreshKey = null, deadline = 0, monotonicEnd = 0, timer = 0, storageAvailable = true;
    const count = value => Number.isFinite(Number(value)) && Number(value) >= 0 ? Math.floor(Number(value)) : 0;
    const date = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone, dateStyle: 'short', timeStyle: 'medium' }).format(d) : 'Não registrada'; };
    const hour = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(d) + 'h' : '—'; };
    const text = (id, value) => document.getElementById(id).textContent = value;
    function showFeedback(message, error = false) { feedback.textContent = message; feedback.hidden = !message; feedback.classList.toggle('is-error', error); }
    function renderLogs() {
        const all = Array.isArray(snapshot?.telemetria?.logs) ? snapshot.telemetria.logs : [];
        const list = all.filter(log => {
            const success = log.tipo === 'http' && log.status != null && Number(log.status) >= 200 && Number(log.status) < 300;
            return logFilter.value === 'todos' || (logFilter.value === 'sucessos' && success) || (logFilter.value === 'falhas' && log.tipo === 'http' && !success) || (logFilter.value === '429' && Number(log.status) === 429) || (logFilter.value === 'economia' && ['cache', 'deduplicacao'].includes(log.tipo)) || (logFilter.value === 'bloqueios' && log.tipo === 'bloqueio_local');
        });
        text('artax-logs-contagem', `${list.length} de ${all.length} evento(s) nesta leitura`);
        table.innerHTML = list.length ? list.map(log => {
            const http = log.tipo === 'http', success = http && log.status != null && Number(log.status) >= 200 && Number(log.status) < 300;
            const activity = { http: 'Requisição HTTP', cache: 'Resposta em cache', deduplicacao: 'Consulta compartilhada', bloqueio_local: 'Limite local' }[log.tipo] || 'Evento';
            const result = http ? log.status == null ? 'Falha de rede' : `HTTP ${log.status}` : log.tipo === 'bloqueio_local' ? 'Bloqueada no PWA' : 'Economizada';
            const badgeClass = http ? success ? 'st-limpo' : 'st-sujo' : log.tipo === 'bloqueio_local' ? 'st-andamento' : 'st-neutro';
            const latency = log.latenciaMs != null && Number.isFinite(Number(log.latenciaMs)) ? `${Math.round(Number(log.latenciaMs))} ms` : '—';
            return `<tr><td data-label="Data e hora">${esc(date(log.em))}</td><td class="cell-title" data-label="Atividade"><strong>${esc(activity)}</strong><small>${esc(log.mensagem || '')}</small></td><td data-label="Método e rota"><code>${esc(log.metodo || '—')} ${esc(log.rota || '—')}</code>${log.tentativa != null ? `<small>Tentativa ${count(log.tentativa)}</small>` : ''}</td><td data-label="Resultado"><span class="badge ${badgeClass}">${esc(result)}</span></td><td data-label="Tempo">${esc(latency)}</td></tr>`;
        }).join('') : `<tr><td colspan="5" class="artax-empty">${all.length ? 'Nenhum evento corresponde a este filtro.' : 'Nenhum evento registrado nesta janela.'}</td></tr>`;
    }
    function renderSeries(telemetry) {
        const series = Array.isArray(telemetry.serie) ? telemetry.serie : [], max = Math.max(1, ...series.map(item => count(item.requisicoes)));
        document.getElementById('artax-serie-vazia').hidden = series.some(item => count(item.requisicoes) > 0);
        document.getElementById('artax-serie').innerHTML = series.map(item => {
            const requests = count(item.requisicoes), failures = count(item.falhas), height = requests / max * 100, errorHeight = requests ? Math.min(100, failures / requests * 100) : 0;
            const label = `${date(item.inicioEm)}: ${requests} requisição(ões), ${failures} falha(s)`;
            return `<li aria-label="${esc(label)}" title="${esc(label)}"><div class="artax-series-track" aria-hidden="true"><span class="artax-series-bar" style="height:${height}%"><i style="height:${errorHeight}%"></i></span></div><span class="artax-hour" aria-hidden="true">${esc(hour(item.inicioEm))}</span></li>`;
        }).join('');
    }
    function render(data) {
        const telemetry = data.telemetria || {}, totals = telemetry.totais || {};
        const operacao = data.operacaoCompartilhada;
        text('artax-configurado', data.configurado ? 'Pronta' : 'Incompleta');
        text('artax-ativo', data.ativo ? 'Habilitada' : 'Pausada');
        text('artax-rotina', data.sincronizacaoAutomatica ? 'Ativa' : 'Pausada');
        const status = document.getElementById('artax-estado-geral');
        status.textContent = !data.configurado ? 'Configuração incompleta' : data.sincronizacaoAutomatica ? 'Rotina ativa' : 'Rotina pausada';
        status.className = `badge ${data.sincronizacaoAutomatica ? 'st-limpo' : 'st-neutro'}`;
        text('artax-rotina-note', !data.configurado ? 'A configuração da propriedade ainda precisa ser concluída.' : !data.ativo ? 'A integração está pausada para esta propriedade.' : !data.jobsEnabled ? 'A rotina automática está desativada no ambiente do backend.' : data.sincronizacaoAutomatica ? `Rotina programada a cada ${count(data.intervaloSyncMin)} minuto(s). Limite do PWA: ${count(data.limiteReqMin)} requisições por minuto.` : 'A rotina automática está pausada.');
        text('artax-ultimo-sync', date(data.ultimoSyncEm));
        text('artax-ultimo-resultado', !data.ultimoSyncEm ? 'Sem execução registrada' : data.ultimoErro ? 'Erro na última tentativa' : 'Sem erro registrado na última tentativa');
        const error = document.getElementById('artax-ultimo-erro'); error.textContent = data.ultimoErro || ''; error.hidden = !data.ultimoErro;
        if (operacao) {
            text('artax-rotina', operacao.habilitada ? 'A cada 30 segundos' : 'Pausada');
            status.textContent = !data.configurado ? 'Configuração incompleta' : !operacao.habilitada ? 'Integração pausada' : operacao.erro ? 'Aguardando nova tentativa' : 'Atualização compartilhada';
            status.className = `badge ${operacao.habilitada && !operacao.erro ? 'st-limpo' : 'st-neutro'}`;
            text('artax-rotina-note', operacao.habilitada ? 'O backend acompanha os status mesmo com todos os painéis fechados. A consulta é compartilhada pela propriedade.' : 'A integração precisa estar habilitada para acompanhar os status.');
            text('artax-ultima-leitura-label', 'Última consulta de status');
            text('artax-ultimo-sync', date(operacao.atualizadoEm));
            text('artax-ultimo-resultado', !operacao.atualizadoEm ? 'Aguardando a primeira consulta' : operacao.erro ? 'Consulta não concluída' : operacao.completa ? 'Todas as páginas consultadas' : 'Consulta parcial');
            error.textContent = operacao.erro || ''; error.hidden = !operacao.erro;
        }
        for (const [id, key] of [['artax-requisicoes','requisicoes'],['artax-sucessos','sucessos'],['artax-falhas','falhas'],['artax-economizadas','economizadas'],['artax-429','limite429'],['artax-retries','retries'],['artax-bloqueadas','bloqueadasLocalmente']]) animateNumber(id, count(totals[key]), { format: 'integer' });
        const latency = totals.latenciaMediaMs; text('artax-latencia', latency != null && Number.isFinite(Number(latency)) ? `${Math.round(Number(latency))} ms` : 'Sem medição');
        text('artax-economia-detalhe', `${count(totals.cacheHits)} em cache · ${count(totals.deduplicadas)} compartilhadas`);
        text('artax-janela', `Janela de ${count(telemetry.janelaHoras)} horas, iniciada em ${date(telemetry.janelaInicioEm)}.`);
        text('artax-processo-inicio', `Processo iniciado em ${date(telemetry.inicioEm)}.`);
        text('artax-atualizado', `Painel lido em ${date(observedAt)} · horários de Brasília · sem atualização automática deste painel`);
        renderSeries(telemetry); renderLogs(); document.getElementById('artax-dashboard').hidden = false;
    }
    function syncCooldown() {
        if (!refreshKey || !storageAvailable) return;
        try { const stored = Number(localStorage.getItem(refreshKey)), next = Number.isFinite(stored) && stored > 0 ? stored : 0; if (next !== deadline) { deadline = next; monotonicEnd = performance.now() + Math.max(0, Math.min(INTERVAL, next - Date.now())); } } catch { storageAvailable = false; }
    }
    function remaining() { syncCooldown(); return Math.max(0, Math.ceil((monotonicEnd - performance.now()) / 1000)); }
    function renderButton() {
        const seconds = remaining(), time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
        button.disabled = !refreshKey || busy || seconds > 0; button.setAttribute('aria-busy', String(busy));
        button.textContent = busy ? 'Atualizando…' : seconds ? `Atualizar painel · ${time}` : 'Atualizar painel';
        button.title = seconds ? `Nova leitura manual disponível em ${time}` : 'Ler o monitoramento do PWA';
        logFilter.disabled = busy;
        if (seconds > 0 && !document.hidden && !timer) timer = setInterval(renderButton, 1000);
        else if ((!seconds || document.hidden) && timer) { clearInterval(timer); timer = 0; }
    }
    async function carregar() {
        busy = true; renderButton(); if (snapshot) showFeedback('Atualizando a leitura do painel…');
        try { const data = await api.get('/integracoes/artax/monitoramento'); snapshot = data; observedAt = new Date().toISOString(); render(data); showFeedback(''); }
        catch (e) { showFeedback(`Painel não atualizado. ${snapshot ? `Mantidos os dados observados em ${date(observedAt)}. ` : 'Ainda não há dados observados nesta página. '}${e.message}`, true); }
        finally { busy = false; document.getElementById('artax-loading').hidden = true; renderButton(); }
    }
    async function manualRefresh() {
        if (!refreshKey || busy || remaining()) return renderButton();
        deadline = Date.now() + INTERVAL; monotonicEnd = performance.now() + INTERVAL;
        try { localStorage.setItem(refreshKey, String(deadline)); } catch { storageAvailable = false; }
        await carregar();
    }
    button.addEventListener('click', async () => {
        if (!refreshKey || busy || remaining()) return renderButton();
        try { if (navigator.locks?.request) await navigator.locks.request(refreshKey, { ifAvailable: true }, lock => lock ? manualRefresh() : renderButton()); else await manualRefresh(); }
        catch { showFeedback('Não foi possível iniciar a leitura. Tente novamente.', true); renderButton(); }
    });
    logFilter.addEventListener('change', renderLogs);
    window.addEventListener('storage', event => { if (event.key === refreshKey || event.key === null) renderButton(); });
    window.addEventListener('focus', renderButton); window.addEventListener('pageshow', renderButton);
    document.addEventListener('visibilitychange', renderButton);
    window.addEventListener('pagehide', () => { clearInterval(timer); timer = 0; });
    onReady(({ usuario, empresa }) => {
        if (!employeeCanManage(usuario, 'integracao')) { location.replace('/'); return; }
        if (usuario.uid && empresa?.id) refreshKey = `zanotto:artax-monitor-refresh:${usuario.uid}:${empresa.id}`;
        renderButton(); carregar();
    });
</script>
