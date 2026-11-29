/**
 * Artax de DEMONSTRAÇÃO (só para o ambiente local). Imita a PMS API v1.1:
 *   GET/POST /housekeeping, PUT /housekeeping/:id, PATCH /housekeeping/units/status,
 *   GET /bookings, GET /booking/:id
 *
 * Extra para testar o fluxo de check-out sem a recepção real:
 *   POST /__dev/checkout/:numeroQuarto  → cria a reserva em check-out e dispara o
 *   webhook assinado para a API, como o Artax faria.
 */
import http from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';

const TIPOS = { 10: 'Standard', 20: 'Luxo', 30: 'Suíte' };
const unidades = [
  ...['101', '102', '103', '104'].map((n, i) => ({ id: 1001 + i, name: n, floor: 1, tipo: 10, cleaning_time: 25 })),
  ...['201', '202', '203'].map((n, i) => ({ id: 2001 + i, name: n, floor: 2, tipo: 20, cleaning_time: 35 })),
  ...['301', '302'].map((n, i) => ({ id: 3001 + i, name: n, floor: 3, tipo: 30, cleaning_time: 50 })),
].map((u) => ({ ...u, status: 'clean' }));
unidades.find((u) => u.name === '202').status = 'dirty'; // já começa um sujo
const reservas = {};
const ordens = new Set();
let proximaReserva = 5000;

export function iniciarArtaxFake({ port, apiKey, webhookUrlDe }) {
  const server = http.createServer(async (req, res) => {
    let raw = '';
    for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : null;
    const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    const u = new URL(req.url, 'http://x');
    const p = u.pathname.replace('/pms-api/v1', '');

    // ---- simulador de check-out (sem autenticação; só local) ----
    const sim = p.match(/^\/__dev\/checkout\/(\w+)$/);
    if (sim && req.method === 'POST') {
      const unidade = unidades.find((x) => x.name === sim[1]);
      if (!unidade) return send(404, { error: 'quarto não existe no Artax demo' });
      const id = proximaReserva++;
      const hoje = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
      reservas[id] = { booking_id: id, status: 4, checkout: hoje, rooms: [{ name: unidade.name, unit_id: unidade.id, room_type: TIPOS[unidade.tipo] }] };
      unidade.status = 'dirty';
      const payload = JSON.stringify({ id: randomUUID(), event: 'booking_checkout', data: { booking_id: id, timestamp: new Date().toISOString() } });
      const t = Math.floor(Date.now() / 1000);
      const sig = createHmac('sha256', apiKey).update(`${t}.${payload}`).digest('hex');
      const r = await fetch(webhookUrlDe(body?.empresaId), {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': `t=${t},v1=${sig}`, 'X-Artaxnet-Event': 'booking_checkout' }, body: payload,
      }).catch((e) => ({ status: 0, statusText: e.message }));
      return send(200, { reserva: id, quarto: unidade.name, webhook: r.status });
    }

    if (req.headers.authorization !== `Bearer ${apiKey}`) return send(401, { error: 'Unauthorized' });

    if (req.method === 'GET' && p === '/housekeeping') {
      const page = Number(u.searchParams.get('page') || 1);
      const fatia = unidades.slice((page - 1) * 20, page * 20);
      const data = {};
      for (const x of fatia) {
        data[x.tipo] ||= { room_name: TIPOS[x.tipo], total_dirty: 0, total_clean: 0, units: [] };
        data[x.tipo].units.push({ id: x.id, name: x.name, floor: x.floor, status: x.status, cleaning_time: x.cleaning_time, next_orders: [] });
        data[x.tipo][x.status === 'dirty' ? 'total_dirty' : 'total_clean']++;
      }
      return send(200, { current_page: page, total_pages: Math.max(1, Math.ceil(unidades.length / 20)), total_items: unidades.length, next_page: null, prev_page: null, data });
    }
    if (req.method === 'PATCH' && p === '/housekeeping/units/status') {
      const atualizadas = body.units.map((it) => { const x = unidades.find((y) => y.id === it.unit_id); x.status = it.status; return { unit_id: x.id, unit_name: x.name, status: x.status }; });
      return send(200, { message: 'Status updated successfully', updated_units: atualizadas });
    }
    if (req.method === 'POST' && p === '/housekeeping') {
      const chave = `${body.units[0]}|${body.start_date}`;
      if (ordens.has(chave)) return send(422, { error: 'There is already a pending housekeeping task for one or more units on this date.' });
      ordens.add(chave);
      return send(200, ['created']);
    }
    const fechar = p.match(/^\/housekeeping\/(\d+)$/);
    if (req.method === 'PUT' && fechar) {
      const id = Number(fechar[1]);
      if (!ordens.delete(`${id}|${body.start_date}`)) return send(422, { error: 'The housekeeping order for has already been closed on this date. Please create a new one.' });
      unidades.find((x) => x.id === id).status = 'clean';
      return send(200, ['updated']);
    }
    if (req.method === 'GET' && p === '/bookings') {
      const lista = Object.values(reservas).filter((r) =>
        (!u.searchParams.get('status') || String(r.status) === u.searchParams.get('status'))
        && (!u.searchParams.get('checkout') || r.checkout === u.searchParams.get('checkout')));
      return send(200, { current_page: 1, total_pages: 1, total_bookings: lista.length, bookings: lista.map((r) => ({ booking_id: r.booking_id, status: r.status, checkout: r.checkout })) });
    }
    const reserva = p.match(/^\/booking\/(\d+)$/);
    if (req.method === 'GET' && reserva) {
      return reservas[reserva[1]] ? send(200, reservas[reserva[1]]) : send(404, { error: 'Booking not found' });
    }
    send(404, { error: 'not found' });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve(server)));
}
