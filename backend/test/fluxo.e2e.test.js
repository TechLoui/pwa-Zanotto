/**
 * Teste de ponta a ponta do processo da camareira.
 * Roda a API de verdade contra os emuladores do Firebase (Auth, Firestore, Storage),
 * com um Artax falso (formato da documentação v1.1) e um provedor de WhatsApp falso.
 *
 *   npm run test:e2e
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPairSync, createHmac } from 'node:crypto';

// ---------------- Artax falso ----------------
const artax = { chamadas: [], unidades: [], reservas: {}, checkouts: [], ordens: new Set() };
function resetArtax() {
  artax.chamadas = [];
  artax.ordens = new Set();
  artax.unidades = [
    { id: 501, name: '101', floor: 1, status: 'clean', cleaning_time: 30, tipo: 32 },
    { id: 502, name: '102', floor: 1, status: 'dirty', cleaning_time: 30, tipo: 32 },
    { id: 503, name: '103', floor: 1, status: 'clean', cleaning_time: 20, tipo: 33 },
    { id: 504, name: '104', floor: 1, status: 'clean', cleaning_time: 20, tipo: 33 },
    { id: 505, name: '201', floor: 2, status: 'clean', cleaning_time: 20, tipo: 33 },
    { id: 506, name: '203', floor: 2, status: 'clean', cleaning_time: 20, tipo: 33 },
    { id: 507, name: '204', floor: 2, status: 'clean', cleaning_time: 20, tipo: 33 },
  ];
  artax.reservas = { 7: { booking_id: 7, status: 4, checkout: 'hoje', rooms: [{ name: '101', unit_id: 501 }] } };
  artax.checkouts = [];
}
resetArtax();
const TIPOS = { 32: 'Suíte', 33: 'Standard' };
const API_KEY = 'chave-privada-teste';

function servidor(handler) {
  return new Promise((resolve) => {
    const s = http.createServer(async (req, res) => {
      let body = '';
      for await (const c of req) body += c;
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      handler(req, body ? JSON.parse(body) : null, send);
    }).listen(0, '127.0.0.1', () => resolve(s));
  });
}

const artaxServer = await servidor((req, body, send) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname.replace('/pms-api/v1', '');
  artax.chamadas.push({ metodo: req.method, path: p, query: Object.fromEntries(u.searchParams), body });
  if (req.headers.authorization !== `Bearer ${API_KEY}`) return send(401, { error: 'Unauthorized' });

  if (req.method === 'GET' && p === '/housekeeping') {
    const page = Number(u.searchParams.get('page') || 1);
    const porPagina = 2; // força paginação
    const fatia = artax.unidades.slice((page - 1) * porPagina, page * porPagina);
    const data = {};
    for (const x of fatia) {
      data[x.tipo] ||= { room_name: TIPOS[x.tipo], units: [] };
      data[x.tipo].units.push({ id: x.id, name: x.name, floor: x.floor, status: x.status, cleaning_time: x.cleaning_time, next_orders: [] });
    }
    return send(200, { current_page: page, total_pages: Math.ceil(artax.unidades.length / porPagina), data });
  }
  if (req.method === 'PATCH' && p === '/housekeeping/units/status') {
    for (const it of body.units) artax.unidades.find((x) => x.id === it.unit_id).status = it.status;
    return send(200, { message: 'Status updated successfully' });
  }
  if (req.method === 'POST' && p === '/housekeeping') {
    const chave = `${body.units[0]}|${body.start_date}`;
    if (artax.ordens.has(chave)) return send(422, { error: 'There is already a pending housekeeping task' });
    artax.ordens.add(chave);
    return send(200, ['created']);
  }
  const fechar = p.match(/^\/housekeeping\/(\d+)$/);
  if (req.method === 'PUT' && fechar) {
    const id = Number(fechar[1]);
    const chave = `${id}|${body.start_date}`;
    if (!artax.ordens.has(chave)) return send(422, { error: 'already closed' });
    artax.ordens.delete(chave);
    artax.unidades.find((x) => x.id === id).status = 'clean';
    return send(200, ['updated']);
  }
  if (req.method === 'GET' && p === '/bookings') {
    return send(200, { current_page: 1, total_pages: 1, bookings: artax.checkouts.map((id) => ({ booking_id: id })) });
  }
  const reserva = p.match(/^\/booking\/(\d+)$/);
  if (req.method === 'GET' && reserva) {
    const r = artax.reservas[reserva[1]];
    return r ? send(200, r) : send(404, { error: 'Booking not found' });
  }
  send(404, { error: 'not found' });
});

// ---------------- WhatsApp falso ----------------
const whatsapp = [];
const wppServer = await servidor((_req, body, send) => { whatsapp.push(body); send(200, { ok: true }); });

// ---------------- Ambiente + API ----------------
const PROJECT = process.env.GCLOUD_PROJECT || 'demo-camareira';
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
Object.assign(process.env, {
  FIREBASE_SERVICE_ACCOUNT: JSON.stringify({
    type: 'service_account', project_id: PROJECT, client_email: `teste@${PROJECT}.iam.gserviceaccount.com`,
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n'), // como no Railway
  }),
  FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`,
  ENCRYPTION_KEY: 'chave-de-criptografia-teste',
  ARTAX_BASE_URL: `http://127.0.0.1:${artaxServer.address().port}/pms-api/v1`,
  WHATSAPP_DRIVER: 'webhook',
  WHATSAPP_WEBHOOK_URL: `http://127.0.0.1:${wppServer.address().port}/send`,
  PUBLIC_APP_URL: 'https://app.teste',
  API_PUBLIC_URL: 'https://api.teste',
  JOBS_ENABLED: 'false',
});

for (const v of ['FIRESTORE_EMULATOR_HOST', 'FIREBASE_AUTH_EMULATOR_HOST', 'FIREBASE_STORAGE_EMULATOR_HOST']) {
  assert.ok(process.env[v], `${v} não definido — rode com "npm run test:e2e"`);
}

const { createApp } = await import('../src/app.js');
const { criarUsuario } = await import('../src/services/usuarios.service.js');
const { agoraArtax } = await import('../src/services/artax/adapter.js');
const apiServer = createApp().listen(0, '127.0.0.1');
await new Promise((r) => apiServer.once('listening', r));
const API = `http://127.0.0.1:${apiServer.address().port}/api`;
const HOJE = agoraArtax().data;
artax.reservas[7].checkout = HOJE;

async function login(email, senha) {
  const r = await fetch(`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: senha, returnSecureToken: true }),
  });
  const d = await r.json();
  assert.ok(d.idToken, `login falhou para ${email}: ${JSON.stringify(d)}`);
  return d.idToken;
}

function cliente(token, empresaId) {
  const call = async (method, path, body, extraHeaders = {}) => {
    const headers = { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(empresaId ? { 'X-Empresa-Id': empresaId } : {}), ...extraHeaders };
    let payload;
    if (Buffer.isBuffer(body)) payload = body;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(API + path, { method, headers, body: payload });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  return {
    get: (p) => call('GET', p), post: (p, b, h) => call('POST', p, b ?? {}, h),
    patch: (p, b) => call('PATCH', p, b), put: (p, b) => call('PUT', p, b), del: (p) => call('DELETE', p),
  };
}

function assinar(body, chave = API_KEY, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${createHmac('sha256', chave).update(`${t}.${body}`).digest('hex')}`;
}
async function webhook(empresaId, payload, assinatura) {
  const raw = JSON.stringify(payload);
  const res = await fetch(`${API}/webhooks/artax/${empresaId}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Signature': assinatura ?? assinar(raw) }, body: raw,
  });
  await new Promise((r) => setTimeout(r, 1500)); // processamento acontece depois do 200
  return res.status;
}

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2048, 7)]);
const sufixo = Date.now();

test('processo completo da camareira', { timeout: 180_000 }, async (t) => {
  const ctx = {};
  const jpeg = (c, id) => c.post(`/limpezas/${id}/fotos`, JPEG, { 'Content-Type': 'image/jpeg' });
  const painel = async () => (await ctx.gestor.get('/presenca')).body;

  await t.test('super admin cria empresa e gestor', async () => {
    await criarUsuario({ nome: 'Admin', email: `admin${sufixo}@t.com`, senha: 'senha123', role: 'super_admin' });
    const admin = cliente(await login(`admin${sufixo}@t.com`, 'senha123'));
    const emp = await admin.post('/empresas', { nome: 'Hotel Teste' });
    assert.equal(emp.status, 201);
    ctx.empresaId = emp.body.id;
    assert.equal((await admin.get('/usuarios')).status, 400, 'super admin precisa do X-Empresa-Id');

    const g = await cliente(await login(`admin${sufixo}@t.com`, 'senha123'), ctx.empresaId)
      .post('/usuarios', { nome: 'Gestora', email: `gestor${sufixo}@t.com`, senha: 'senha123', role: 'gestor' });
    assert.equal(g.status, 201);
    ctx.gestor = cliente(await login(`gestor${sufixo}@t.com`, 'senha123'));
  });

  await t.test('gestor cadastra camareiras, valores e regra de fotos', async () => {
    const nova = (nome, email, telefone) => ctx.gestor.post('/usuarios', { nome, email: `${email}${sufixo}@t.com`, senha: 'senha123', role: 'camareira', telefone });
    ctx.anaId = (await nova('Ana Souza', 'ana', '(11) 98888-7777')).body.uid;
    ctx.biaId = (await nova('Bia Lima', 'bia', '11977776666')).body.uid;
    ctx.carlaId = (await nova('Carla Dias', 'carla', '11966665555')).body.uid;
    assert.ok(ctx.anaId && ctx.biaId && ctx.carlaId);

    const fin = await ctx.gestor.put('/financeiro/config', { valorPadrao: 25, valoresPorTipo: { 'Suíte': 40 } });
    assert.deepEqual(fin.body, { valorPadrao: 25, valoresPorTipo: { 'Suíte': 40 } });
    assert.equal((await ctx.gestor.put('/limpezas/regras', { minFotosConclusao: 2 })).body.minFotosConclusao, 2);

    ctx.ana = cliente(await login(`ana${sufixo}@t.com`, 'senha123'));
    ctx.bia = cliente(await login(`bia${sufixo}@t.com`, 'senha123'));
    ctx.carla = cliente(await login(`carla${sufixo}@t.com`, 'senha123'));
  });

  await t.test('Artax: importa quartos e cria demandas sem atribuição automática', async () => {
    assert.equal((await ctx.gestor.put('/integracoes/artax', { ativo: true })).status, 400);
    const cfg = await ctx.gestor.put('/integracoes/artax', { apiKey: API_KEY, ativo: true });
    assert.equal(cfg.body.apiKey, '••••••••', 'a chave nunca volta para o navegador');
    assert.equal(cfg.body.webhookUrl, `https://api.teste/api/webhooks/artax/${ctx.empresaId}`);

    const sync = await ctx.gestor.post('/integracoes/artax/sincronizar');
    assert.equal(sync.body.erro, undefined, sync.body.erro);
    assert.deepEqual(sync.body.quartos, { criados: artax.unidades.length, atualizados: 0 });
    assert.equal(sync.body.limpezasSujoArtax, 1, 'quarto 102 já estava sujo no Artax');

    const quartos = (await ctx.gestor.get('/quartos')).body;
    ctx.q = Object.fromEntries(quartos.map((q) => [q.numero, q]));
    assert.equal(ctx.q['101'].tipo, 'Suíte');

    const fila = (await ctx.gestor.get('/limpezas/ativas')).body;
    assert.equal(fila.length, 1);
    assert.equal(fila[0].camareiraId, null, 'ninguém em turno: fica na fila');
    assert.equal((await painel()).naFila, 1);
    assert.equal((await ctx.gestor.post('/integracoes/artax/sincronizar')).body.limpezasSujoArtax, 0, 'não duplica');
  });

  await t.test('a primeira que assume fica responsável, sem turno ou chamada PMS', async () => {
    const before = artax.chamadas.length;
    const claim = await ctx.ana.post('/limpezas/assumir', { quartoId: ctx.q['102'].id });
    assert.equal(claim.status, 200, JSON.stringify(claim.body));
    assert.equal(claim.body.assumida, true); assert.equal(claim.body.limpeza.camareiraId, ctx.anaId);
    assert.equal(claim.body.limpeza.status, 'pendente');
    assert.equal(artax.chamadas.length, before);
    assert.equal((await ctx.ana.post('/limpezas/assumir', { quartoId: ctx.q['102'].id })).body.assumida, false);
    assert.equal((await ctx.bia.post('/limpezas/assumir', { quartoId: ctx.q['102'].id })).status, 409);
    const map = await ctx.bia.get('/quartos'); assert.equal(map.status, 200);
    const room = map.body.find(q=>q.id===ctx.q['102'].id);
    assert.equal(room.limpezaAtiva.camareiraNome, 'Ana Souza'); assert.equal(room.limpezaAtiva.status, 'pendente');
    assert.equal(Object.hasOwn(room, 'qrToken'), false); assert.equal(Object.hasOwn(room, 'artaxId'), false);
    assert.equal((await ctx.ana.get('/presenca')).status, 403);
    assert.equal((await ctx.gestor.post('/presenca/checkin')).status, 403);
  });

  await t.test('checkout e pedidos manuais aguardam a escolha livre das camareiras', async () => {
    await ctx.bia.post('/presenca/checkin');
    await ctx.carla.post('/presenca/checkin');

    // check-out do hóspede pelo webhook (101)
    const payload = { id: 'entrega-1', event: 'booking_checkout', data: { booking_id: 7, timestamp: new Date().toISOString() } };
    assert.equal(await webhook(ctx.empresaId, payload, assinar(JSON.stringify(payload), 'chave-errada')), 401);
    assert.equal(await webhook(ctx.empresaId, payload, assinar(JSON.stringify(payload), API_KEY, Math.floor(Date.now() / 1000) - 600)), 401);
    assert.equal(await webhook(ctx.empresaId, payload), 200);
    assert.equal(await webhook(ctx.empresaId, payload), 200, 'reenvio aceito e ignorado');
    artax.checkouts = [7];
    assert.equal((await ctx.gestor.post('/integracoes/artax/sincronizar')).body.limpezasCheckout, 0, 'rotina não duplica');

    // QR antigo exige validação; pedidos manuais permanecem na fila compartilhada.
    const qr = await ctx.gestor.get(`/quartos/${ctx.q['103'].id}/qr`);
    ctx.token103 = qr.body.url.split('/q/')[1];
    assert.equal((await cliente(null).post(`/publico/quarto/${ctx.token103}/solicitar-limpeza`, { observacao: 'trocar toalhas' })).status, 410);
    for (const n of ['103', '104', '201', '203']) {
      assert.equal((await ctx.gestor.post('/limpezas', { quartoId: ctx.q[n].id })).status, 201);
    }

    const ativas = (await ctx.gestor.get('/limpezas/ativas')).body;
    assert.equal(ativas.length, 6);
    assert.equal(ativas.filter(l=>!l.camareiraId).length, 5, 'novas demandas ficam sem responsável');
    assert.equal(ativas.find((l) => l.quartoNumero === '101').origem, 'checkout');
    for (const [maid, numbers] of [[ctx.ana,['101']],[ctx.bia,['103','104']],[ctx.carla,['201','203']]]) for (const number of numbers) assert.equal((await maid.post('/limpezas/assumir',{quartoId:ctx.q[number].id})).status,200);
    assert.equal((await ctx.gestor.get('/limpezas/ativas')).body.every(l=>Boolean(l.camareiraId)), true);
  });

  await t.test('cada camareira vê só as suas', async () => {
    for (const [c, id] of [[ctx.ana, ctx.anaId], [ctx.bia, ctx.biaId], [ctx.carla, ctx.carlaId]]) {
      const minhas = (await c.get('/limpezas/ativas')).body;
      assert.equal(minhas.length, 2);
      assert.ok(minhas.every((l) => l.camareiraId === id));
    }
    const daAna = (await ctx.ana.get('/limpezas/ativas')).body[0];
    assert.equal((await ctx.bia.post(`/limpezas/${daAna.id}/iniciar`)).status, 403, 'Bia não mexe na da Ana');
    assert.equal((await ctx.ana.get('/usuarios')).status, 403);
    assert.equal((await ctx.ana.put('/limpezas/regras', { minFotosConclusao: 0 })).status, 403);
  });

  await t.test('rotas legadas de presença não atribuem nem repassam demandas', async () => {
    const before = (await ctx.gestor.get('/limpezas/ativas')).body.map(l=>[l.id,l.camareiraId]);
    const co = await ctx.carla.post('/presenca/checkout'); assert.equal(co.status,200); assert.equal(co.body.repassadas,0);
    const ci = await ctx.bia.post('/presenca/checkin'); assert.equal(ci.status,200); assert.equal(ci.body.recebidasDaFila,0);
    assert.deepEqual((await ctx.gestor.get('/limpezas/ativas')).body.map(l=>[l.id,l.camareiraId]),before);
    assert.deepEqual((await ctx.gestor.get('/presenca/turnos')).body,[]);
  });

  await t.test('camareira inicia, tira fotos e finaliza', async () => {
    const [l] = (await ctx.ana.get('/limpezas/ativas')).body;
    ctx.limpezaAna = l;
    assert.equal((await ctx.ana.post(`/limpezas/${l.id}/iniciar`)).body.status, 'em_andamento');
    assert.equal((await ctx.gestor.get(`/quartos/${l.quartoId}`)).body.statusLimpeza, 'em_limpeza');

    const saida = await ctx.ana.post('/presenca/checkout');
    assert.equal(saida.status, 200, 'não existe controle de turno');
    assert.equal(saida.body.repassadas, 0);

    const semFoto = await ctx.ana.post(`/limpezas/${l.id}/concluir`);
    assert.match(semFoto.body.error, /pelo menos 2 foto/);
    assert.equal((await ctx.ana.post(`/limpezas/${l.id}/fotos`, Buffer.from('não é imagem'), { 'Content-Type': 'image/jpeg' })).status, 400);
    assert.equal((await ctx.ana.post(`/limpezas/${l.id}/fotos`, Buffer.concat([JPEG, Buffer.alloc(6 * 1024 * 1024)]), { 'Content-Type': 'image/jpeg' })).status, 413);
    assert.equal((await jpeg(ctx.bia, l.id)).status, 403);

    const f1 = await jpeg(ctx.ana, l.id);
    assert.equal(f1.status, 201, JSON.stringify(f1.body));
    assert.match((await ctx.ana.post(`/limpezas/${l.id}/concluir`)).body.error, /tiradas: 1/);
    const f2 = await jpeg(ctx.ana, l.id);
    const f3 = await jpeg(ctx.ana, l.id);
    assert.equal((await ctx.ana.del(`/limpezas/${l.id}/fotos/${f3.body.id}`)).status, 200);
    const fotos = (await ctx.ana.get(`/limpezas/${l.id}/fotos`)).body;
    assert.deepEqual(fotos.map((f) => f.id), [f1.body.id, f2.body.id]);
    assert.match(fotos[0].url, /^https?:\/\//);

    artax.chamadas = [];
    const fim = await ctx.ana.post(`/limpezas/${l.id}/concluir`);
    assert.equal(fim.status, 200, JSON.stringify(fim.body));
    assert.equal(fim.body.status, 'concluida');
    assert.equal(fim.body.valor, l.quartoTipo === 'Suíte' ? 40 : 25);
    const unidade = artax.unidades.find((u) => u.name === l.quartoNumero);
    assert.equal(unidade.status, 'clean', 'limpo no Artax');
    assert.equal((await ctx.gestor.get(`/quartos/${l.quartoId}`)).body.statusLimpeza, 'limpo');
    assert.equal((await jpeg(ctx.ana, l.id)).status, 400, 'sem fotos depois de finalizar');
  });

  await t.test('gestor troca camareira, devolve para a fila, cancela e finaliza sem foto', async () => {
    const [daBia] = (await ctx.bia.get('/limpezas/ativas')).body;
    const troca = await ctx.gestor.post(`/limpezas/${daBia.id}/atribuir`, { camareiraId: ctx.anaId });
    assert.equal(troca.body.camareiraId, ctx.anaId);
    assert.equal(troca.body.atribuicao, 'manual');

    const fila = await ctx.gestor.post(`/limpezas/${daBia.id}/atribuir`, { camareiraId: null });
    assert.equal(fila.body.camareiraId, null);
    assert.equal((await painel()).naFila, 1);

    const canc = await ctx.gestor.post(`/limpezas/${daBia.id}/cancelar`);
    assert.equal(canc.body.status, 'cancelada');

    const [outra] = (await ctx.bia.get('/limpezas/ativas')).body;
    assert.equal((await ctx.gestor.post(`/limpezas/${outra.id}/concluir`)).status, 400, 'gestor também precisa iniciar');
    assert.equal((await ctx.gestor.post(`/limpezas/${outra.id}/iniciar`)).status, 200);
    const fim = await ctx.gestor.post(`/limpezas/${outra.id}/concluir`);
    assert.equal(fim.body.status, 'concluida', 'gestor finaliza sem foto');
    ctx.limpezaBia = fim.body;
  });

  await t.test('demanda fica disponível até alguém assumir explicitamente', async () => {
    for (const actor of [ctx.ana,ctx.bia,ctx.carla]) for (const l of (await actor.get('/limpezas/ativas')).body) await ctx.gestor.post('/limpezas/'+l.id+'/cancelar');
    const nova = await ctx.gestor.post('/limpezas',{quartoId:ctx.q['204'].id});
    assert.equal(nova.body.limpeza.camareiraId,null);
    assert.equal((await ctx.ana.post('/limpezas/'+nova.body.limpeza.id+'/iniciar')).status,403);
    await ctx.carla.post('/presenca/checkin');
    assert.equal((await ctx.carla.get('/limpezas/ativas')).body.length,0,'check-in legado não escolhe demandas');
    assert.equal((await ctx.carla.post('/limpezas/assumir',{quartoId:ctx.q['204'].id})).status,200);
    assert.equal((await ctx.carla.get('/limpezas/ativas')).body[0].quartoNumero,'204');
  });

  await t.test('hóspede: QR, bloqueio anônimo e QR novo', async () => {
    const publico = cliente(null);
    const info = await publico.get(`/publico/quarto/${ctx.token103}`);
    assert.equal(info.body.empresa, 'Hotel Teste');
    assert.deepEqual(info.body.quarto, { numero: '103', nome: null });
    assert.equal((await publico.post(`/publico/quarto/${ctx.token103}/solicitar-limpeza`, {})).status, 410, 'sem desvio da validação da hospedagem');
    assert.equal((await publico.get('/publico/quarto/token-invalido-123')).status, 404);
    const regen = await ctx.gestor.post(`/quartos/${ctx.q['103'].id}/qr/regenerar`);
    assert.notEqual(regen.body.qrToken, ctx.token103);
    assert.equal((await publico.get(`/publico/quarto/${ctx.token103}`)).status, 404);
  });

  await t.test('financeiro: quanto pagar a cada camareira', async () => {
    const r = (await ctx.gestor.get(`/financeiro/resumo?de=${HOJE}&ate=${HOJE}`)).body;
    const porNome = Object.fromEntries(r.itens.map((i) => [i.camareiraNome, i]));
    assert.equal(porNome['Ana Souza'].quantidade, 1);
    assert.equal(porNome['Ana Souza'].total, ctx.limpezaAna.quartoTipo === 'Suíte' ? 40 : 25);
    assert.equal(porNome['Bia Lima'].total, ctx.limpezaBia.valor);

    const minha = (await ctx.ana.get(`/financeiro/resumo?de=${HOJE}&ate=${HOJE}`)).body;
    assert.deepEqual(minha.itens.map((i) => i.camareiraNome), ['Ana Souza']);

    await ctx.gestor.post('/limpezas/pagamento', { ids: [ctx.limpezaAna.id], pago: true });
    const depois = (await ctx.gestor.get(`/financeiro/resumo?de=${HOJE}&ate=${HOJE}`)).body;
    assert.equal(depois.totais.pago, porNome['Ana Souza'].total);
  });

  await t.test('empresas não enxergam dados umas das outras', async () => {
    const admin = cliente(await login(`admin${sufixo}@t.com`, 'senha123'));
    const emp2 = (await admin.post('/empresas', { nome: 'Outro Hotel' })).body;
    await cliente(await login(`admin${sufixo}@t.com`, 'senha123'), emp2.id)
      .post('/usuarios', { nome: 'Gestor 2', email: `g2${sufixo}@t.com`, senha: 'senha123', role: 'gestor' });
    const g2 = cliente(await login(`g2${sufixo}@t.com`, 'senha123'));
    assert.deepEqual((await g2.get('/quartos')).body, []);
    assert.deepEqual((await g2.get('/presenca')).body.emTurno, []);
    assert.equal((await g2.get(`/quartos/${ctx.q['101'].id}`)).status, 404);
    assert.equal((await g2.post(`/presenca/${ctx.carlaId}/checkout`)).status, 400, 'não encerra turno de outra empresa');
    assert.equal((await g2.patch(`/usuarios/${ctx.anaId}`, { ativo: false })).status, 403);
    const forjado = cliente(await login(`g2${sufixo}@t.com`, 'senha123'), ctx.empresaId);
    assert.deepEqual((await forjado.get('/quartos')).body, []);
  });

  await t.test('camareira desativada perde acesso e libera somente as demandas pendentes', async () => {
    await ctx.gestor.patch(`/usuarios/${ctx.biaId}`, { ativo: false });
    assert.equal((await ctx.bia.get('/limpezas/ativas')).status, 401);

    // Carla assumiu a demanda do 204: a desativação devolve sua pendente à fila.
    await ctx.gestor.patch(`/usuarios/${ctx.carlaId}`, { ativo: false });
    const p = await painel();
    assert.equal(p.emTurno.length, 0);
    assert.equal(p.naFila, 1);
  });

  apiServer.close(); artaxServer.close(); wppServer.close();
});
