// One read-only snapshot supplies both the dashboard and this printable report.
// All artwork is vector based; the only raster asset is the property's own logo.
let libraryPromise;
const COLORS = { ink: '#292723', muted: '#746c64', paper: '#f8f5f0', line: '#e9e1d7', green: '#32794f', yellow: '#b48324' };
const number = value => new Intl.NumberFormat('pt-BR').format(Math.max(0, Number(value) || 0));
const amount = value => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(value) || 0) / 100);
const clean = value => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[\u2010-\u2015\u2212]/g, '-').replace(/\s+/g, ' ').trim();
const date = value => /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? String(value).split('-').reverse().join('/') : '-';
const color = value => /^#[0-9a-f]{6}$/i.test(String(value)) ? value : '#b94708';
const rgb = hex => [1, 3, 5].map(index => parseInt(hex.slice(index, index + 2), 16));
const mix = (hex, white = .9) => '#' + rgb(hex).map(part => Math.round(part * (1 - white) + 255 * white).toString(16).padStart(2, '0')).join('');

export function productivityDuration(value) {
    if (value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0) return '-';
    const minutes = Math.round(Number(value) / 60000);
    if (minutes === 0) return '< 1 min';
    if (minutes < 60) return `${number(minutes)} min`;
    const hours = Math.floor(minutes / 60), rest = minutes % 60;
    return `${number(hours)}h${rest ? ` ${rest} min` : ''}`;
}

async function loadLibrary() {
    if (globalThis.jspdf?.jsPDF) return globalThis.jspdf.jsPDF;
    if (!libraryPromise) {
        libraryPromise = new Promise((resolve, reject) => {
            const url = globalThis.APP_CONFIG?.pdfLibraryUrl;
            if (!url || typeof document === 'undefined') return reject(new Error('Biblioteca do relatório indisponível. Recarregue a página.'));
            // Only the application's locally vendored library may be loaded here.
            const parsed = new URL(url, document.baseURI);
            if (parsed.origin !== location.origin) return reject(new Error('Endereço da biblioteca de relatório inválido.'));
            const script = document.createElement('script'); script.src = parsed.href; script.async = true;
            script.onload = () => globalThis.jspdf?.jsPDF ? resolve(globalThis.jspdf.jsPDF) : reject(new Error('Não foi possível preparar o PDF.'));
            script.onerror = () => { script.remove(); reject(new Error('Não foi possível carregar o PDF. Tente novamente.')); };
            document.head.append(script);
        }).catch(error => { libraryPromise = null; throw error; });
    }
    return libraryPromise;
}

function dailySeries(snapshot) {
    const start = Date.parse(`${snapshot.filtros.de}T12:00:00Z`), end = Date.parse(`${snapshot.filtros.ate}T12:00:00Z`);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || (end - start) / 86400000 > 366) return [];
    const values = new Map((snapshot.porDia || []).map(item => [item.data, Number(item.concluidos) || 0]));
    const rows = [];
    for (let day = start; day <= end; day += 86400000) {
        const key = new Date(day).toISOString().slice(0, 10);
        rows.push({ data: key, value: Math.max(0, values.get(key) || 0) });
    }
    return rows;
}

/** Generate a real PDF Blob, without downloading or making any API requests. */
export async function createProductivityPdf(snapshot, options = {}) {
    if (!snapshot?.cobertura?.completa) throw new Error('O período ultrapassa a cobertura do relatório. Escolha um período menor para gerar um PDF completo.');
    if (!snapshot.empresa?.nome || !snapshot.filtros?.de || !snapshot.filtros?.ate || !snapshot.totais) throw new Error('Os dados do relatório estão incompletos. Gere o relatório novamente.');
    const JsPDF = options.jsPDF || await loadLibrary();
    const doc = new JsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true, putOnlyUsedFonts: true });
    const primary = color(options.primaryColor || snapshot.empresa.branding?.primaryColor);
    const pale = mix(primary), totals = snapshot.totais, workers = Array.isArray(snapshot.camareiras) ? snapshot.camareiras : [];
    const title = clean(options.title || 'Relatório de produtividade').slice(0, 100);
    const company = clean(snapshot.empresa.nome).slice(0, 160);
    const logo = options.logoDataUrl || snapshot.empresa.branding?.logoDataUrl;
    const includeCharts = options.includeCharts !== false, includeComparison = options.includeComparison !== false;
    const basis = snapshot.filtros.base === 'solicitacao' ? 'Data de solicitação' : 'Data de conclusão';
    const scope = snapshot.filtros.servicoId ? 'Serviços dos quartos' : ({ todos: 'Quartos, áreas e tarefas avulsas', quartos: 'Serviços dos quartos', areas: 'Áreas adicionais', avulsas: 'Tarefas avulsas' })[snapshot.filtros.tipo] || 'Todos os atendimentos';
    const generated = new Date(snapshot.geradoEm);
    const generatedText = Number.isFinite(generated.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(generated) : '-';
    const M = 16, W = 178, BOTTOM = 276;
    let y = 0, firstPage = true;
    const setFill = value => doc.setFillColor(...rgb(value));
    const setDraw = value => doc.setDrawColor(...rgb(value));
    const setText = value => doc.setTextColor(...rgb(value));
    function font(size = 10, weight = 'normal', ink = COLORS.ink) { doc.setFont('helvetica', weight); doc.setFontSize(size); setText(ink); }
    function text(value, x, baseline, size = 10, weight = 'normal', ink = COLORS.ink, more = {}) {
        font(size, weight, ink); doc.text(clean(value), x, baseline, more);
    }
    function lines(value, width, size = 10, weight = 'normal') {
        font(size, weight); return doc.splitTextToSize(clean(value), width);
    }
    function paragraph(value, width = W, size = 9, ink = COLORS.muted, lineHeight = 4.4, x = M) {
        const wrapped = lines(value, width, size);
        for (const row of wrapped) { need(lineHeight + 1); text(row, x, y + 3, size, 'normal', ink); y += lineHeight; }
    }
    function brandHeader() {
        let hasLogo = false;
        if (typeof logo === 'string' && /^data:image\/(?:png|jpeg|jpg);base64,/i.test(logo) && logo.length < 3_000_000) {
            try {
                const props = doc.getImageProperties(logo), ratio = props.width / props.height;
                if (Number.isFinite(ratio) && ratio > 0) {
                    const width = Math.min(51, 14 * ratio), height = width / ratio;
                    doc.addImage(logo, /image\/png/i.test(logo) ? 'PNG' : 'JPEG', M, 12 + (14 - height) / 2, width, height, 'property-logo', 'FAST');
                    hasLogo = true;
                }
            } catch { /* A malformed optional logo must not hide the report itself. */ }
        }
        if (!hasLogo) {
            const companyLines = lines(company, 82, 12, 'bold').slice(0, 2);
            companyLines.forEach((row, index) => text(row, M, 18 + index * 5, 12, 'bold', primary));
        }
        text('RELATÓRIO DE OPERAÇÃO', 194, 17, 8, 'bold', primary, { align: 'right' });
        text(`Gerado em ${generatedText}`, 194, 23, 8, 'normal', COLORS.muted, { align: 'right' });
        setDraw(COLORS.line); doc.setLineWidth(.3); doc.line(M, 32, 194, 32);
        y = 40;
    }
    function newPage() { if (!firstPage) doc.addPage(); firstPage = false; brandHeader(); }
    function need(height) { if (y + height > BOTTOM) newPage(); }
    function heading(label, description = '', reserve = 30) {
        const descriptionLines = description ? lines(description, W, 9) : [];
        need(9 + descriptionLines.length * 4.4 + (description ? 3 : 0) + reserve);
        text(label, M, y + 4, 13, 'bold'); y += 9;
        if (description) { paragraph(description); y += 3; }
    }
    function box(x, top, width, height, fill = COLORS.paper, stroke = null, radius = 3) {
        setFill(fill); if (stroke) setDraw(stroke);
        doc.roundedRect(x, top, width, height, radius, radius, stroke ? 'FD' : 'F');
    }
    function metric(label, value, note, x, width = 56) {
        box(x, y, width, 30);
        text(label, x + 4, y + 7, 8, 'normal', COLORS.muted);
        font(20, 'bold');
        const valueSize = Math.min(20, 20 * (width - 8) / Math.max(1, doc.getTextWidth(clean(value))));
        text(value, x + 4, y + 17, valueSize, 'bold', primary);
        text(note, x + 4, y + 25, 7.5, 'normal', COLORS.muted);
    }
    function table(columns, rows, settings = {}) {
        const rowFont = settings.font || 8.5, lineHeight = 4.2;
        const firstRowHeight = rows.length ? Math.max(...rows[0].map((value, column) => lines(value, columns[column].width - 6, rowFont).length)) * lineHeight + 5 : 8;
        need(10 + firstRowHeight);
        function header() {
            need(10); box(M, y, W, 9, pale, null, 1.7);
            let left = M;
            for (const column of columns) {
                text(column.label, left + 3, y + 5.8, 7.7, 'bold', primary);
                left += column.width;
            }
            y += 10;
        }
        header();
        if (!rows.length) { paragraph(settings.empty || 'Sem registros neste período.'); y += 5; return; }
        rows.forEach((row, index) => {
            const wrapped = row.map((value, column) => lines(value, columns[column].width - 6, rowFont));
            const height = Math.max(...wrapped.map(value => value.length)) * lineHeight + 5;
            if (y + height > BOTTOM) { newPage(); header(); }
            if (index % 2 === 0) box(M, y, W, height, COLORS.paper, null, 1);
            let left = M;
            wrapped.forEach((cell, column) => {
                cell.forEach((line, lineIndex) => text(line, left + 3, y + 5 + lineIndex * lineHeight, rowFont, column === 0 ? 'bold' : 'normal'));
                left += columns[column].width;
            });
            y += height;
        });
        y += 7;
    }
    function bars(rows, { label = 'nome', value = 'concluidos', width = W, empty = 'Sem serviços concluídos no período.' } = {}) {
        if (!rows.length || rows.every(row => !(Number(row[value]) > 0))) { paragraph(empty); y += 5; return; }
        const max = Math.max(1, ...rows.map(row => Number(row[value]) || 0));
        for (const row of rows) {
            const name = lines(row[label] || 'Sem identificação', width - 20, 8.5);
            const height = name.length * 4 + 7;
            need(height + 2);
            name.forEach((part, index) => text(part, M, y + 3.2 + index * 4, 8.5));
            text(number(row[value]), M + width, y + 3.2, 9, 'bold', primary, { align: 'right' });
            const barY = y + name.length * 4 + 1;
            box(M, barY, width, 2.4, COLORS.paper, null, 1.1);
            if (Number(row[value]) > 0) box(M, barY, Math.max(2.4, width * Number(row[value]) / max), 2.4, primary, null, 1.1);
            y += height;
        }
        y += 5;
    }

    newPage();
    const titleLines = lines(title || 'Relatório de produtividade', W, 22, 'bold');
    titleLines.forEach(row => { text(row, M, y + 7, 22, 'bold'); y += 9; });
    y += 4;
    box(M, y, W, 25, pale);
    text(`${date(snapshot.filtros.de)} a ${date(snapshot.filtros.ate)}`, M + 5, y + 8, 12, 'bold', primary);
    text(`${basis}  |  ${scope}`, M + 5, y + 15, 8.5, 'normal');
    const selection = snapshot.filtros.camareiraIds?.length ? `${number(workers.length)} funcionário(s) selecionado(s)` : 'Toda a equipe';
    text(selection, M + 5, y + 21, 8, 'normal', COLORS.muted); y += 32;
    if (snapshot.filtros.camareiraIds?.length) {
        paragraph(`Pessoas selecionadas: ${workers.map(worker => clean(worker.nome) || 'Sem nome').join('; ')}.`, W, 8.5);
        y += 4;
    }
    if (snapshot.filtros.servicoId) {
        const selectedService = options.serviceName || (snapshot.porServico || []).find(item => item.id === snapshot.filtros.servicoId)?.nome || `ID ${clean(snapshot.filtros.servicoId)}`;
        paragraph(`Serviço selecionado: ${clean(selectedService).slice(0, 200)}.`, W, 8.5);
        y += 4;
    }

    const activeWorkers = workers.filter(worker => Number(worker.concluidos) > 0).length;
    need(37);
    metric('Serviços concluídos', number(totals.concluidos), `${number(totals.registros)} registros no recorte`, M);
    metric('Tempo médio real', productivityDuration(totals.tempoMedioMs), `${number(totals.amostrasTempo)} conclusões com duração`, M + 61);
    metric('Pessoas com conclusão', number(activeWorkers), `${number(workers.length)} na equipe do relatório`, M + 122);
    y += 37;

    if (snapshot.filtros.base === 'solicitacao') {
        paragraph(`Situação atual dos serviços solicitados no período: ${number(totals.pendentes)} pendentes, ${number(totals.emAndamento)} em andamento e ${number(totals.cancelados)} cancelados. Os concluídos deste recorte podem ter sido finalizados após o período selecionado.`);
        y += 4;
    }
    if (!(Number(totals.registros) > 0)) {
        box(M, y, W, 24);
        text('Nenhum serviço neste recorte', M + 5, y + 9, 12, 'bold');
        text('Ajuste o período ou a seleção da equipe para consultar outros registros.', M + 5, y + 17, 8.5, 'normal', COLORS.muted);
        y += 32;
    }
    if (includeCharts && Number(totals.registros) > 0) {
        need(79);
        heading('Evolução das conclusões', snapshot.filtros.base === 'solicitacao' ? 'Serviços do recorte agrupados pela data em que foram solicitados.' : 'Serviços finalizados em cada dia do período, incluindo quartos, áreas e tarefas selecionados.', 58);
        need(58);
        const series = dailySeries(snapshot), max = Math.ceil(Math.max(2, ...series.map(row => row.value)) / 2) * 2, top = y + 2, height = 35, chartW = W - 12, left = M + 10;
        for (let index = 0; index <= 2; index++) {
            const tickY = top + height - index * height / 2;
            setDraw(COLORS.line); doc.setLineWidth(.2); doc.line(left, tickY, left + chartW, tickY);
            text(number(Math.round(max * index / 2)), left - 3, tickY + 1, 7, 'normal', COLORS.muted, { align: 'right' });
        }
        if (series.length === 1) {
            box(left + chartW / 2 - 3, top + height - height * series[0].value / max, 6, Math.max(.5, height * series[0].value / max), primary, null, .2);
        } else if (series.length > 1) {
            setDraw(primary); doc.setLineWidth(.8);
            series.slice(1).forEach((row, index) => doc.line(left + chartW * index / (series.length - 1), top + height - height * series[index].value / max, left + chartW * (index + 1) / (series.length - 1), top + height - height * row.value / max));
        }
        const indexes = [...new Set([0, Math.round((series.length - 1) / 3), Math.round(2 * (series.length - 1) / 3), series.length - 1])].filter(index => index >= 0);
        indexes.forEach(index => text(date(series[index]?.data).slice(0, 5), left + (series.length > 1 ? chartW * index / (series.length - 1) : chartW / 2), top + height + 6, 7.5, 'normal', COLORS.muted, { align: series.length === 1 ? 'center' : index === 0 ? 'left' : index === series.length - 1 ? 'right' : 'center' }));
        y = top + height + 15;
        heading('Composição por serviço', 'Quantidade de serviços concluídos em cada tipo cadastrado.');
        bars(snapshot.porServico || []);
    }

    if (includeComparison && workers.length) {
        heading(workers.length === 1 ? 'Resumo do funcionário' : 'Comparativo da equipe', Number(totals.concluidos) > 0 ? 'Volumes e duração real devem ser lidos junto ao tipo de serviço e de suíte. Não representam, isoladamente, uma avaliação de desempenho.' : '');
        if (includeCharts && workers.length > 1 && Number(totals.concluidos) > 0) {
            const chartRows = [...workers].filter(worker => Number(worker.concluidos) > 0).sort((a, b) => Number(b.concluidos) - Number(a.concluidos) || clean(a.nome).localeCompare(clean(b.nome), 'pt-BR')).slice(0, 10);
            bars(chartRows);
            if (workers.length > 10 && chartRows.length) { paragraph('Gráfico: até 10 pessoas com maior quantidade de conclusões. A tabela abaixo inclui toda a seleção.', W, 8); y += 4; }
        }
        table([
            { label: 'Funcionário', width: 46 }, { label: 'Concluídos', width: 22 }, { label: 'Quartos', width: 18 }, { label: 'Áreas', width: 18 }, { label: 'Avulsas', width: 18 }, { label: 'Média real / amostra', width: 56 },
        ], workers.map(worker => [clean(worker.nome) || 'Sem nome', number(worker.concluidos), number(worker.quartos), number(worker.areas), number(worker.avulsas), worker.tempoMedioMs === null || worker.tempoMedioMs === undefined ? 'Sem duração registrada' : `${productivityDuration(worker.tempoMedioMs)} / ${number(worker.amostrasTempo)} serviços`]));
        if (snapshot.filtros.base === 'solicitacao') {
            heading('Situação por funcionário');
            table([{ label: 'Funcionário', width: 73 }, { label: 'Pendentes', width: 35 }, { label: 'Em andamento', width: 35 }, { label: 'Cancelados', width: 35 }], workers.map(worker => [worker.nome, number(worker.pendentes), number(worker.emAndamento), number(worker.cancelados)]));
        }
    }

    if (Number(totals.registros) > 0) {
        heading('Contexto das acomodações', 'Tipo de suíte registrado no momento do serviço. Áreas adicionais ficam fora desta distribuição.');
        table([{ label: 'Tipo de suíte', width: 114 }, { label: 'Registros', width: 32 }, { label: 'Concluídos', width: 32 }], (snapshot.porSuite || []).map(row => [row.nome || 'Tipo não registrado', number(row.registros), number(row.concluidos)]), { empty: 'Nenhum serviço de quarto neste recorte.' });
        if (!includeCharts) {
            heading('Tipos de serviço');
            table([{ label: 'Serviço', width: 114 }, { label: 'Registros', width: 32 }, { label: 'Concluídos', width: 32 }], (snapshot.porServico || []).map(row => [row.nome, number(row.registros), number(row.concluidos)]));
        }
    }

    if (options.includeFinance === true) {
        heading('Valores dos serviços concluídos', 'Valores históricos dos serviços incluídos no recorte. Pago e a pagar representam a situação atual destes serviços; não representam pagamentos realizados durante o período.', 38);
        need(36);
        metric('Valor histórico', amount(totals.valorTotalCentavos), 'Somente serviços concluídos', M);
        metric('Pago atualmente', amount(totals.valorPagoCentavos), 'Situação na geração do relatório', M + 61);
        metric('A pagar atualmente', amount(totals.valorPendenteCentavos), 'Situação na geração do relatório', M + 122);
        y += 37;
        if (includeComparison && workers.length) table([{ label: 'Funcionário', width: 73 }, { label: 'Valor histórico', width: 35 }, { label: 'Pago', width: 35 }, { label: 'A pagar', width: 35 }], workers.map(worker => [worker.nome, amount(worker.valorTotalCentavos), amount(worker.valorPagoCentavos), amount(worker.valorPendenteCentavos)]));
    }

    heading('Como ler os dados');
    const notes = [
        `Período e agrupamento de dias no horário de Brasília. Critério deste relatório: ${basis.toLocaleLowerCase('pt-BR')}.`,
        `Duração média calculada entre início e conclusão, somente com datas válidas. ${number(totals.amostrasTempo)} serviços com duração e ${number(totals.semTempo)} conclusões sem duração válida. O tempo mínimo configurado não substitui a duração real.`,
        'Pedidos de hóspedes são contados pela execução, sem duplicar o pedido. Áreas adicionais têm valor zero. Tarefas avulsas usam o valor histórico da atribuição e são contadas separadamente.',
    ];
    if (Number(snapshot.semResponsavel) > 0) notes.push(`${number(snapshot.semResponsavel)} registros não têm responsável identificado. Eles entram no total geral, mas não são atribuídos a uma pessoa no comparativo.`);
    if (options.includeFinance && Number(totals.semValor) > 0) notes.push(`${number(totals.semValor)} conclusões não têm valor histórico válido e não entram nos totais monetários.`);
    if (!Number(totals.amostrasTempo)) notes.push('Sem amostras válidas de duração neste recorte. Um traço indica dado indisponível, e não duração zero.');
    notes.forEach(note => { paragraph(note, W, 8, COLORS.muted, 4.1); y += 2.3; });

    const pages = doc.getNumberOfPages();
    for (let page = 1; page <= pages; page++) {
        doc.setPage(page); setDraw(COLORS.line); doc.setLineWidth(.25); doc.line(M, 282, 194, 282);
        const footerName = lines(company, W - 32, 7.5).slice(0, 1)[0] || '';
        text(footerName, M, 287, 7.5, 'normal', COLORS.muted);
        text(`${page} / ${pages}`, 194, 287, 7.5, 'normal', COLORS.muted, { align: 'right' });
    }
    doc.setProperties({ title: title || 'Relatório de produtividade', subject: `${company} | ${date(snapshot.filtros.de)} a ${date(snapshot.filtros.ate)} | ${basis}`, author: company, creator: 'Grupo Zanotto' });
    return doc.output('blob');
}
