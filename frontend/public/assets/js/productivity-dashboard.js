// Historical indicators use the same read-only aggregate as the PDF.
export function createProductivityDashboard({ root, api, toast, getBrand }) {
  let period = 'week', requestVersion = 0, lastLoaded = 0, snapshot = null, report = null, stopped = false;
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  function filters() {
    const ate = today(), date = new Date(`${ate}T12:00:00-03:00`);
    date.setUTCDate(date.getUTCDate() - 6);
    const de = period === 'month' ? `${ate.slice(0, 8)}01` : date.toISOString().slice(0, 10);
    return { de, ate, base: 'conclusao', tipo: 'todos' };
  }
  const number = value => new Intl.NumberFormat('pt-BR').format(Number(value) || 0);
  const duration = ms => ms === null || !Number.isFinite(ms) ? '—' : ms < 60000 ? '< 1 min' : `${number(Math.round(ms / 60000))} min`;
  const text = (selector, value) => { root.querySelector(selector).textContent = value; };
  function render(data) {
    const total = data.totais;
    text('[data-productivity-total]', number(total.concluidos));
    text('[data-productivity-time]', duration(total.tempoMedioMs));
    text('[data-productivity-samples]', total.amostrasTempo ? `${number(total.amostrasTempo)} serviço(s) com duração registrada` : 'Sem duração registrada');
    text('[data-productivity-team]', number(data.camareiras.filter(row => row.concluidos > 0).length));
    const shortDate = date => date.split('-').reverse().slice(0, 2).join('/');
    const generated = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' }).format(new Date(data.geradoEm));
    text('[data-productivity-note]', data.cobertura.completa ? `${shortDate(data.filtros.de)} a ${shortDate(data.filtros.ate)} · conclusões · atualizado às ${generated}` : 'Cobertura parcial. Reduza o período no relatório.');
    const list = root.querySelector('[data-productivity-comparison]'); list.replaceChildren();
    const rows = [...data.camareiras].filter(row => row.concluidos > 0).sort((a, b) => b.concluidos - a.concluidos || a.nome.localeCompare(b.nome, 'pt-BR')).slice(0, 4);
    if (!rows.length) {
      const empty = document.createElement('p'); empty.className = 'muted'; empty.textContent = 'Nenhum serviço concluído neste período.'; list.append(empty); return;
    }
    const max = Math.max(...rows.map(row => row.concluidos));
    for (const row of rows) {
      const item = document.createElement('div'); item.className = 'productivity-mini-row';
      const name = document.createElement('span'); name.textContent = row.nome;
      const bar = document.createElement('span'); bar.className = 'productivity-mini-track'; bar.setAttribute('aria-hidden', 'true');
      const fill = document.createElement('span'); fill.style.width = `${row.concluidos / max * 100}%`; bar.append(fill);
      const count = document.createElement('strong'); count.textContent = number(row.concluidos);
      item.append(name, bar, count); list.append(item);
    }
  }
  async function load({ force = false } = {}) {
    if (document.hidden || stopped || root.closest('[inert]') || (!force && snapshot && Date.now() - lastLoaded < 60000)) return;
    const version = ++requestVersion, query = new URLSearchParams(filters());
    root.setAttribute('aria-busy', 'true'); text('[data-productivity-note]', 'Consultando serviços concluídos…');
    try {
      const data = await api.get(`/relatorios/produtividade?${query}`);
      if (version !== requestVersion || stopped || document.hidden) return;
      snapshot = data; lastLoaded = Date.now(); render(data);
    } catch (error) {
      if (version !== requestVersion || stopped) return;
      text('[data-productivity-note]', 'Não foi possível atualizar os indicadores.');
      if (!snapshot) text('[data-productivity-comparison]', 'Use o relatório para tentar novamente.');
    } finally { if (version === requestVersion) root.setAttribute('aria-busy', 'false'); }
  }
  async function openReport() {
    if (stopped) return;
    const version = requestVersion;
    try {
      if (!report) {
        const { createProductivityReport } = await import(window.APP_CONFIG.productivityReportModuleUrl);
        if (stopped || version !== requestVersion) return;
        report = createProductivityReport({ api, toast, getBrand, getDefaults: filters,
          getUsers: async () => snapshot?.equipe || (await api.get('/usuarios')).filter(row => row.role === 'camareira'),
        });
      }
      if (!stopped) await report.open(filters());
    } catch (error) { if (!stopped) toast(error.message, true); }
  }
  root.querySelectorAll('[data-productivity-period]').forEach(button => button.addEventListener('click', () => {
    if (stopped || period === button.dataset.productivityPeriod) return;
    period = button.dataset.productivityPeriod; snapshot = null;
    text('[data-productivity-comparison]', 'Consultando serviços concluídos…');
    root.querySelectorAll('[data-productivity-period]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
    text('[data-productivity-total]', '—'); text('[data-productivity-time]', '—'); text('[data-productivity-team]', '—');
    void load({ force: true });
  }));
  root.querySelector('[data-productivity-report]').addEventListener('click', openReport);
  // Crossing midnight changes the date range; ordinary minute ticks do not query history.
  const dayTimer = setInterval(() => {
    if (!snapshot || stopped || document.hidden) return;
    const current = filters();
    if (snapshot.filtros.de !== current.de || snapshot.filtros.ate !== current.ate) { snapshot = null; void load({ force: true }); }
  }, 60000);
  return {
    load,
    suspend() { stopped = true; requestVersion++; report?.suspend(); root.setAttribute('aria-busy', 'false'); },
    resume() { stopped = false; void load(); },
    destroy() { stopped = true; requestVersion++; clearInterval(dayTimer); report?.destroy(); },
  };
}
