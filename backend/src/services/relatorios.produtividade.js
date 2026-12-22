import { badRequest } from '../utils/httpError.js';

const ID = /^[A-Za-z0-9_-]{1,128}$/;
const DAY_MS = 86_400_000;
export const REPORT_LIMIT = 20_000;
export const REPORT_FIELDS = Object.freeze([
  'status', 'camareiraId', 'camareiraNome', 'solicitadoEm', 'iniciadoEm', 'concluidoEm', 'pausadaEm', 'tempoPausadoMs',
  'servicoId', 'servicoNome', 'quartoTipo', 'valor', 'valorAplicado', 'pago', 'tipo',
]);
const STATUS = new Set(['pendente', 'em_andamento', 'concluida', 'cancelada']);
const dateFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });

function dateValue(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw badRequest('Informe um período válido (AAAA-MM-DD)');
  const parsed = new Date(`${value}T12:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw badRequest('Informe um período válido (AAAA-MM-DD)');
  return parsed.getTime();
}

/** Query values are scalar strings; never coerce arrays, objects or booleans. */
export function validarFiltrosProdutividade(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw badRequest('Filtros inválidos');
  const start = dateValue(input.de), end = dateValue(input.ate);
  if (end < start || (end - start) / DAY_MS + 1 > 366) throw badRequest('Escolha um período de até 366 dias');
  const base = input.base === undefined ? 'conclusao' : input.base;
  const tipo = input.tipo === undefined ? 'todos' : input.tipo;
  if (!['conclusao', 'solicitacao'].includes(base)) throw badRequest('Base do período inválida');
  if (!['todos', 'quartos', 'areas', 'avulsas'].includes(tipo)) throw badRequest('Tipo de demanda inválido');
  let camareiraIds = [];
  if (input.camareiraIds !== undefined) {
    if (typeof input.camareiraIds !== 'string') throw badRequest('Seleção de camareiras inválida');
    if (input.camareiraIds) {
      const ids = input.camareiraIds.split(',');
      if (ids.length > 50 || ids.some(id => !ID.test(id))) throw badRequest('Selecione até 50 camareiras válidas');
      camareiraIds = [...new Set(ids)].sort();
    }
  }
  let servicoId = null;
  if (input.servicoId !== undefined && input.servicoId !== '') {
    if (typeof input.servicoId !== 'string' || !ID.test(input.servicoId)) throw badRequest('Serviço inválido');
    servicoId = input.servicoId;
  }
  // Even the empty optional value must not be an array or object.
  if (input.servicoId !== undefined && typeof input.servicoId !== 'string') throw badRequest('Serviço inválido');
  if (['areas','avulsas'].includes(tipo) && servicoId) throw badRequest('O filtro de serviço é exclusivo dos quartos');
  return { de: input.de, ate: input.ate, base, tipo, camareiraIds, servicoId };
}

export function reportTimestamp(value) {
  try {
    if (value == null || typeof value === 'boolean') return null;
    const ms = typeof value?.toMillis === 'function' ? value.toMillis()
      : typeof value?.toDate === 'function' ? value.toDate().getTime()
        : value instanceof Date ? value.getTime()
          : typeof value === 'string' ? Date.parse(value) : NaN;
    return Number.isFinite(ms) ? ms : null;
  } catch { return null; }
}

const safeName = (value, fallback) => typeof value === 'string' && value.trim()
  ? value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 160) || fallback : fallback;
const ownerId = value => typeof value === 'string' && ID.test(value) ? value : null;
const byName = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || String(a.id || '').localeCompare(String(b.id || ''));
function dayInBrasilia(ms) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(ms).map(part => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function emptyMetrics() {
  return { registros: 0, concluidos: 0, pendentes: 0, emAndamento: 0, cancelados: 0, tempoMedioMs: null,
    amostrasTempo: 0, semTempo: 0, valorTotalCentavos: 0, valorPagoCentavos: 0, valorPendenteCentavos: 0, semValor: 0, _duration: 0 };
}
function cents(value) {
  if (!['string', 'number'].includes(typeof value) || String(value).trim() === '') return null;
  const parsed = Number(value), amount = Math.round(parsed * 100);
  return Number.isFinite(parsed) && parsed >= 0 && Number.isSafeInteger(amount) ? amount : null;
}
function increment(metrics, record, nowMs) {
  metrics.registros++;
  if (record.status === 'pendente') metrics.pendentes++;
  if (record.status === 'em_andamento') metrics.emAndamento++;
  if (record.status === 'cancelada') metrics.cancelados++;
  if (record.status !== 'concluida') return;
  metrics.concluidos++;
  const begin = reportTimestamp(record.iniciadoEm), end = reportTimestamp(record.concluidoEm);
  const pausedAt = reportTimestamp(record.pausadaEm), pausedTotal = record.tempoPausadoMs ?? 0;
  const effectiveEnd = Math.min(end, pausedAt ?? Infinity);
  if (begin !== null && end !== null && end <= nowMs && Number.isSafeInteger(pausedTotal) && pausedTotal >= 0 && effectiveEnd >= begin + pausedTotal) {
    metrics.amostrasTempo++; metrics._duration += effectiveEnd - begin - pausedTotal;
  } else metrics.semTempo++;
  const amount = record._tipo === 'areas' ? 0 : cents(record.valor ?? record.valorAplicado);
  if (amount === null) { metrics.semValor++; return; }
  metrics.valorTotalCentavos += amount;
  metrics[record.pago === true ? 'valorPagoCentavos' : 'valorPendenteCentavos'] += amount;
}
function finish(metrics) {
  const { _duration, ...dto } = metrics;
  dto.tempoMedioMs = dto.amostrasTempo ? Math.round(_duration / dto.amostrasTempo) : null;
  return dto;
}

/** Pure aggregation: only explicitly selected output fields may leave this boundary. */
export function agregarProdutividade({ empresaId, empresa = {}, quartos = [], areas = [], usuarios = [], filtros, nowMs = Date.now(), cobertura }) {
  const all = [...quartos.map(record => ({ ...record, _tipo: 'quartos' })), ...areas.map(record => ({ ...record, _tipo: record.tipo === 'avulsa' ? 'avulsas' : 'areas' }))];
  const team = new Map();
  for (const user of usuarios) {
    if (!ownerId(user.id) || user.role !== 'camareira') continue;
    team.set(user.id, { id: user.id, nome: safeName(user.nome, 'Funcionário'), ativo: user.ativo === true,
      tipoFuncionarioId: ownerId(user.tipoFuncionarioId) || 'camareira', tipoFuncionarioNome: safeName(user.tipoFuncionarioNome, 'Camareira') });
  }
  for (const record of all) {
    const id = ownerId(record.camareiraId);
    if (id && !team.has(id)) team.set(id, { id, nome: safeName(record.camareiraNome, 'Camareira anterior'), ativo: false });
  }
  if (filtros.camareiraIds.some(id => !team.has(id))) throw badRequest('Há camareira indisponível nesta propriedade e período');
  const selected = new Set(filtros.camareiraIds);
  const workers = new Map([...team.values()].filter(worker => !selected.size || selected.has(worker.id))
    .map(worker => [worker.id, { ...worker, ...emptyMetrics(), quartos: 0, areas: 0, avulsas: 0 }]));
  const totals = emptyMetrics(), days = new Map(), services = new Map(), suites = new Map();
  for (let day = Date.parse(`${filtros.de}T12:00:00Z`), last = Date.parse(`${filtros.ate}T12:00:00Z`); day <= last; day += DAY_MS) {
    const date = new Date(day).toISOString().slice(0, 10);
    days.set(date, { data: date, registros: 0, concluidos: 0 });
  }
  const dateField = filtros.base === 'conclusao' ? 'concluidoEm' : 'solicitadoEm';
  const begin = Date.parse(`${filtros.de}T00:00:00.000-03:00`), end = Date.parse(`${filtros.ate}T23:59:59.999-03:00`);
  let semResponsavel = 0;
  for (const record of all) {
    if (!STATUS.has(record.status) || (filtros.base === 'conclusao' && record.status !== 'concluida')) continue;
    const when = reportTimestamp(record[dateField]);
    if (when === null || when < begin || when > end) continue;
    if (filtros.tipo !== 'todos' && record._tipo !== filtros.tipo) continue;
    const serviceId = ownerId(record.servicoId) || 'limpeza';
    if (filtros.servicoId && (record._tipo !== 'quartos' || serviceId !== filtros.servicoId)) continue;
    const workerId = ownerId(record.camareiraId);
    if (selected.size && !selected.has(workerId)) continue;
    increment(totals, record, nowMs);
    if (workerId) {
      const worker = workers.get(workerId);
      increment(worker, record, nowMs); worker[record._tipo]++;
    } else semResponsavel++;
    const date = dayInBrasilia(when), day = days.get(date);
    if (day) { day.registros++; if (record.status === 'concluida') day.concluidos++; }
    const serviceName = record._tipo === 'areas' ? 'Áreas adicionais' : record._tipo === 'avulsas' ? 'Tarefas avulsas' : safeName(record.servicoNome, serviceId === 'limpeza' ? 'Limpeza' : serviceId === 'arrumacao' ? 'Arrumação' : 'Serviço');
    const groupedId = record._tipo === 'areas' ? '__areas__' : record._tipo === 'avulsas' ? '__avulsas__' : serviceId;
    const serviceKey = JSON.stringify([groupedId, serviceName]);
    if (!services.has(serviceKey)) services.set(serviceKey, { id: groupedId, nome: serviceName, registros: 0, concluidos: 0 });
    const service = services.get(serviceKey); service.registros++; if (record.status === 'concluida') service.concluidos++;
    if (record._tipo === 'quartos') {
      const name = safeName(record.quartoTipo, 'Categoria não informada');
      if (!suites.has(name)) suites.set(name, { nome: name, registros: 0, concluidos: 0 });
      const suite = suites.get(name); suite.registros++; if (record.status === 'concluida') suite.concluidos++;
    }
  }
  const color = /^#[\da-f]{6}$/i.test(empresa.branding?.primaryColor || '') ? empresa.branding.primaryColor.toLowerCase() : '#b9470b';
  const logo = empresa.branding?.logoDataUrl;
  return {
    empresa: { id: empresaId, nome: safeName(empresa.nome, 'Propriedade'), branding: { primaryColor: color,
      logoDataUrl: typeof logo === 'string' && /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(logo) && logo.length <= 246_000 ? logo : null } },
    geradoEm: new Date(nowMs).toISOString(), filtros: structuredClone(filtros),
    cobertura: cobertura || { completa: true, limitePorColecao: REPORT_LIMIT, lidos: { quartos: quartos.length, areas: areas.length } },
    totais: finish(totals), camareiras: [...workers.values()].map(finish).sort(byName),
    porDia: [...days.values()], porServico: [...services.values()].sort(byName), porSuite: [...suites.values()].sort(byName),
    equipe: [...team.values()].sort(byName), semResponsavel,
  };
}

/** One date index per collection; the extra document only detects an incomplete report. */
export async function readProductivityCollection(collection, filtros, { pageSize = 1000, limit = REPORT_LIMIT } = {}) {
  const field = filtros.base === 'conclusao' ? 'concluidoEm' : 'solicitadoEm';
  const query = collection.where(field, '>=', new Date(`${filtros.de}T00:00:00.000-03:00`))
    .where(field, '<=', new Date(`${filtros.ate}T23:59:59.999-03:00`)).orderBy(field, 'asc').select(...REPORT_FIELDS);
  const records = [];
  let cursor;
  while (records.length <= limit) {
    const count = Math.min(pageSize, limit + 1 - records.length);
    let page = query.limit(count);
    if (cursor) page = page.startAfter(cursor);
    const snapshot = await page.get();
    for (const doc of snapshot.docs) records.push(doc.data());
    if (records.length > limit) return { records: records.slice(0, limit), complete: false };
    if (snapshot.docs.length < count) return { records, complete: true };
    cursor = snapshot.docs.at(-1);
  }
  return { records, complete: true };
}

/** A short, bounded DTO cache; authentication/tenant verification still happens per request. */
export function createProductivityReportReader({ collectionFor, companyFor, usersFor, now = Date.now, ttlMs = 60_000, maxEntries = 100 } = {}) {
  if (![collectionFor, companyFor, usersFor].every(fn => typeof fn === 'function')) throw new TypeError('Report storage readers are required');
  const cache = new Map(), ttl = Math.min(60_000, Math.max(0, ttlMs)), capacity = Math.min(100, Math.max(1, Math.floor(maxEntries)));
  return async function readReport(empresaId, input) {
    if (typeof empresaId !== 'string' || !ID.test(empresaId)) throw badRequest('Propriedade inválida');
    const filtros = validarFiltrosProdutividade(input), key = JSON.stringify([empresaId, filtros]);
    let entry = cache.get(key);
    if (entry?.value && entry.expires > now()) {
      cache.delete(key); cache.set(key, entry);
      return structuredClone(entry.value);
    }
    if (!entry?.pending) {
      entry = { pending: null, value: null, expires: 0 };
      cache.delete(key); cache.set(key, entry);
      while (cache.size > capacity) cache.delete(cache.keys().next().value);
      entry.pending = Promise.resolve().then(async () => {
        const empty = { records: [], complete: true };
        const [rooms, areas, empresa, usuarios] = await Promise.all([
          !['areas','avulsas'].includes(filtros.tipo) ? readProductivityCollection(collectionFor(empresaId, 'limpezas'), filtros) : empty,
          filtros.tipo !== 'quartos' && !filtros.servicoId ? readProductivityCollection(collectionFor(empresaId, 'demandas'), filtros) : empty,
          companyFor(empresaId), usersFor(empresaId),
        ]);
        const value = agregarProdutividade({ empresaId, empresa, quartos: rooms.records, areas: areas.records, usuarios, filtros, nowMs: now(),
          cobertura: { completa: rooms.complete && areas.complete, limitePorColecao: REPORT_LIMIT, lidos: { quartos: rooms.records.length, areas: areas.records.length } } });
        entry.value = value; entry.expires = now() + ttl; return value;
      }).catch(error => { if (cache.get(key) === entry) cache.delete(key); throw error; }).finally(() => { entry.pending = null; });
    }
    return structuredClone(await entry.pending);
  };
}
