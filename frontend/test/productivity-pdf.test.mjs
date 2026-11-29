import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { jsPDF } = require('../public/assets/vendor/jspdf.umd.min.js');
const source = await fs.readFile(new URL('../public/assets/js/productivity-pdf.js', import.meta.url));
const { createProductivityPdf, productivityDuration } = await import('data:text/javascript;base64,' + source.toString('base64'));

const counts = { registros: 3, concluidos: 2, pendentes: 1, emAndamento: 0, cancelados: 0, tempoMedioMs: 600_000, amostrasTempo: 2, semTempo: 0, valorTotalCentavos: 1200, valorPagoCentavos: 600, valorPendenteCentavos: 600, semValor: 0 };
const fixture = () => ({
    empresa: { id: 'test', nome: 'Propriedade de validação', branding: { primaryColor: '#b94708' } },
    geradoEm: '2026-11-29T12:30:00Z', filtros: { de: '2026-11-01', ate: '2026-11-29', base: 'solicitacao', tipo: 'todos', camareiraIds: ['one'], servicoId: '' },
    cobertura: { completa: true, limitePorColecao: 20000, lidos: { quartos: 3, areas: 0 } }, totais: { ...counts },
    camareiras: [{ id: 'one', nome: 'Nome de validação', ativo: true, ...counts, quartos: 3, areas: 0 }],
    porDia: [{ data: '2026-11-01', registros: 2, concluidos: 2 }], porServico: [{ id: 'clean', nome: 'Limpeza', registros: 3, concluidos: 2 }],
    porSuite: [{ nome: 'Suíte Gold', registros: 3, concluidos: 2 }], equipe: [], semResponsavel: 0,
});

function recorder() {
    const calls = [], documents = [];
    class RecordedPDF extends jsPDF {
        constructor(...args) {
            super(...args); documents.push(this);
            const original = this.text;
            this.text = (value, x, y, options = {}) => {
                const width = this.getTextWidth(String(value));
                const left = x - (options.align === 'right' ? width : options.align === 'center' ? width / 2 : 0);
                calls.push({ value: String(value), x: left, right: left + width, y, page: this.getCurrentPageInfo().pageNumber });
                return original.call(this, value, x, y, options);
            };
        }
    }
    return { calls, documents, RecordedPDF };
}

test('duration preserves unavailable values and formats real minutes without a fake zero', () => {
    assert.equal(productivityDuration(null), '-'); assert.equal(productivityDuration(undefined), '-'); assert.equal(productivityDuration(NaN), '-');
    assert.equal(productivityDuration(-1), '-'); assert.equal(productivityDuration(0), '< 1 min'); assert.equal(productivityDuration(300000), '5 min');
    assert.equal(productivityDuration(4500000), '1h 15 min');
});

test('incomplete coverage is rejected before loading a library or creating a file', async () => {
    await assert.rejects(createProductivityPdf({ ...fixture(), cobertura: { completa: false } }), /período menor/);
    await assert.rejects(createProductivityPdf({ ...fixture(), totais: undefined }), /incompletos/);
});

test('generates a real PDF with explicit dates, criterion and samples; finance stays optional', async () => {
    const snapshot = fixture(), before = JSON.stringify(snapshot), { calls, RecordedPDF } = recorder();
    const blob = await createProductivityPdf(snapshot, { jsPDF: RecordedPDF });
    assert.equal(blob.type, 'application/pdf'); assert.match(Buffer.from(await blob.arrayBuffer()).subarray(0, 8).toString(), /^%PDF-/);
    assert.equal(JSON.stringify(snapshot), before);
    const body = calls.map(call => call.value).join('\n');
    assert.match(body, /01\/11\/2026 a 29\/11\/2026/); assert.match(body, /Data de solicitação/);
    assert.match(body, /10 min \/ 2 serviços/); assert.match(body, /Quartos\nÁreas\nAvulsas/); assert.match(body, /Contexto das acomodações/);
    assert.doesNotMatch(body, /Valores dos serviços concluídos/);
    for (const call of calls) { assert.ok(call.x >= 15.5, JSON.stringify(call)); assert.ok(call.right <= 194.5, JSON.stringify(call)); assert.ok(call.y <= 287.1, JSON.stringify(call)); }
});

test('zero-data report shows unavailable duration and contains no invented activity chart', async () => {
    const snapshot = fixture();
    snapshot.totais = { ...counts, registros: 0, concluidos: 0, pendentes: 0, amostrasTempo: 0, tempoMedioMs: null };
    snapshot.camareiras = []; snapshot.porDia = []; snapshot.porServico = []; snapshot.porSuite = [];
    const { calls, RecordedPDF } = recorder();
    await createProductivityPdf(snapshot, { jsPDF: RecordedPDF });
    const body = calls.map(call => call.value).join('\n');
    assert.match(body, /Nenhum serviço neste recorte/); assert.match(body, /Sem amostras válidas/); assert.doesNotMatch(body, /Evolução das conclusões/);
});

test('large comparison paginates all 50 workers and long names within the page', async () => {
    const snapshot = fixture(); snapshot.filtros.de = '2025-11-29'; snapshot.filtros.ate = '2026-11-29';
    snapshot.camareiras = Array.from({ length: 50 }, (_, index) => ({ ...snapshot.camareiras[0], id: `worker${index}`, nome: `Camareira ${index + 1} com nome completo e sobrenomes extensos para verificar a quebra das linhas no relatório`, valorTotalCentavos: 12345678900 }));
    snapshot.filtros.camareiraIds = snapshot.camareiras.map(worker => worker.id);
    const { calls, documents, RecordedPDF } = recorder();
    const blob = await createProductivityPdf(snapshot, { jsPDF: RecordedPDF, includeFinance: true, title: 'Relatório de validação com um título personalizado extenso e comparativo da operação da propriedade' });
    assert.ok(documents[0].getNumberOfPages() >= 4); assert.ok(blob.size < 1_000_000);
    assert.ok(calls.some(call => call.value.includes('Camareira 50')));
    const body = calls.map(call => call.value).join(' '); assert.match(body, /não representam pagamentos realizados durante o período/);
    for (const call of calls) { assert.ok(call.x >= 15.5, JSON.stringify(call)); assert.ok(call.right <= 194.5, JSON.stringify(call)); assert.ok(call.y <= 287.1, JSON.stringify(call)); }
});

test('content switches omit comparisons and charts without dropping service and suite context', async () => {
    const { calls, RecordedPDF } = recorder();
    const snapshot = fixture(); snapshot.filtros.servicoId = 'clean';
    await createProductivityPdf(snapshot, { jsPDF: RecordedPDF, includeCharts: false, includeComparison: false, includeFinance: true });
    const body = calls.map(call => call.value).join('\n');
    assert.doesNotMatch(body, /Resumo do funcionário|Comparativo da equipe|Evolução das conclusões/);
    assert.match(body, /Tipos de serviço/); assert.match(body, /Contexto das acomodações/); assert.match(body, /Valores dos serviços concluídos/);
    assert.match(body, /Pessoas selecionadas: Nome de validação/); assert.match(body, /Serviço selecionado: Limpeza/); assert.match(body, /Data de solicitação \| Serviços dos quartos/);
});

test('selected service remains identifiable in a zero-record report using catalog name or ID', async () => {
    const snapshot = fixture(); snapshot.filtros.servicoId = 'empty-service'; snapshot.porServico = [];
    for (const [serviceName, expected] of [['Arrumação cadastrada', 'Serviço selecionado: Arrumação cadastrada.'], [undefined, 'Serviço selecionado: ID empty-service.']]) {
        const { calls, RecordedPDF } = recorder();
        await createProductivityPdf(snapshot, { jsPDF: RecordedPDF, includeCharts: false, includeComparison: false, serviceName });
        assert.ok(calls.some(call => call.value === expected));
    }
});
