import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtaxMonitoring, artaxMonitoring } from '../src/services/artax/monitoring.js';

const HOUR = 3_600_000;
function fixture(options = {}) {
  let time = Date.parse('2026-11-29T12:34:56.000Z');
  return { monitor: createArtaxMonitoring({ now: () => time, ...options }), set(value) { time = value; }, advance(ms) { time += ms; }, now: () => time };
}

test('snapshot vazio contém 24 horas alinhadas e início constante da criação, sem efeitos de configuração', () => {
  const f = fixture(), initial = f.monitor.snapshot('unknown');
  assert.equal(initial.inicioEm, '2026-11-29T12:34:56.000Z');
  assert.equal(initial.janelaInicioEm, '2026-11-28T13:00:00.000Z');
  assert.equal(initial.serie.length, 24);
  assert.equal(initial.serie[23].inicioEm, '2026-11-29T12:00:00.000Z');
  assert.equal(initial.janelaHoras, 24); assert.equal(initial.escopo, 'processo_pwa'); assert.equal(initial.armazenamento, 'memoria'); assert.equal(initial.reiniciaAoReiniciar, true);
  assert.equal(initial.totais.requisicoes, 0); assert.equal(initial.totais.latenciaMediaMs, null); assert.equal(initial.totais.latenciaMaxMs, null); assert.deepEqual(initial.logs, []);
  f.advance(HOUR); assert.equal(f.monitor.snapshot('unknown').inicioEm, initial.inicioEm);
  assert.equal(typeof artaxMonitoring.recordHttp, 'function');
});

test('conta HTTP 2xx, falhas, 429, retries e latência sem confundir status nulo com sucesso', () => {
  const f = fixture();
  for (const [status, durationMs, attempt] of [[200, 0, 1], [204, 10, 1], [302, 20, 1], [429, null, 2], [500, 30, 1], [null, 40, 1]]) {
    f.monitor.recordHttp('a', { method: 'GET', path: '/bookings', status, durationMs, attempt }); f.advance(100);
  }
  const snapshot = f.monitor.snapshot('a');
  assert.deepEqual(snapshot.totais, { requisicoes: 6, sucessos: 2, falhas: 4, limite429: 1, retries: 1, cacheHits: 0, deduplicadas: 0, economizadas: 0, bloqueadasLocalmente: 0, latenciaMediaMs: 20, latenciaMaxMs: 40 });
  assert.equal(snapshot.serie[23].latenciaMediaMs, 20); assert.equal(snapshot.logs[0].status, null); assert.equal(snapshot.logs[2].status, 429); assert.equal(snapshot.logs[2].tentativa, 2);
});

test('cache e deduplicação contam economia; bloqueio local não vira chamada HTTP', () => {
  const f = fixture();
  f.monitor.recordSaving('a', { path: '/bookings', tipo: 'cache' });
  f.monitor.recordSaving('a', { method: 'get', path: '/booking/private-id', tipo: 'cache' });
  f.monitor.recordSaving('a', { path: '/housekeeping', tipo: 'deduplicacao' });
  f.monitor.recordBlocked('a', { method: 'PATCH', path: '/housekeeping/private-id' });
  f.monitor.recordSaving('a', { path: '/bookings', tipo: 'inventado' });
  const s = f.monitor.snapshot('a');
  assert.equal(s.totais.requisicoes, 0); assert.equal(s.totais.sucessos, 0); assert.equal(s.totais.falhas, 0);
  assert.equal(s.totais.cacheHits, 2); assert.equal(s.totais.deduplicadas, 1); assert.equal(s.totais.economizadas, 3); assert.equal(s.totais.bloqueadasLocalmente, 1);
  assert.deepEqual(s.logs.map(log => log.tipo), ['bloqueio_local', 'deduplicacao', 'cache', 'cache']);
  assert.ok(s.logs.every(log => log.status === null && log.latenciaMs === null && log.tentativa === null));
  assert.equal(s.logs[3].metodo, 'GET');
});

test('logs só retêm rotas permitidas normalizadas e mensagens locais, sem query, IDs ou propriedades extras', () => {
  const f = fixture();
  const paths = ['/housekeeping?key=SECRET', '/housekeeping/units/status?token=SECRET', '/housekeeping/IDSECRET#fragment', '/bookings?cpf=SECRET', '/booking/IDSECRET?apiKey=SECRET', '/unknown/IDSECRET?key=SECRET', 'https://user:SECRET@example.com/booking/IDSECRET'];
  for (const path of paths) f.monitor.recordHttp('a', { method: 'delete SECRET', path, status: 500, durationMs: null, attempt: 'SECRET', errorType: new Error('SECRET'), body: { secret: 'SECRET' }, headers: { Authorization: 'SECRET' }, apiKey: 'SECRET' });
  const s = f.monitor.snapshot('a');
  assert.deepEqual([...s.logs].reverse().map(log => log.rota), ['/housekeeping', '/housekeeping/units/status', '/housekeeping/:id', '/bookings', '/booking/:id', '/outro', '/outro']);
  assert.ok(s.logs.every(log => log.metodo === 'OUTRO'));
  assert.doesNotMatch(JSON.stringify(s), /SECRET|Authorization|apiKey|headers|fragment|cpf|example\.com/);
  assert.deepEqual(Object.keys(s.logs[0]).sort(), ['em', 'tipo', 'metodo', 'rota', 'status', 'latenciaMs', 'tentativa', 'mensagem'].sort());
});

test('50 logs recentes são retornados em ordem inversa e snapshots não compartilham objetos mutáveis', () => {
  const f = fixture();
  for (let i = 0; i < 57; i++) { f.monitor.recordHttp('a', { method: 'POST', path: '/housekeeping', status: 201, durationMs: i }); f.advance(1000); }
  const s = f.monitor.snapshot('a'); assert.equal(s.logs.length, 50); assert.equal(s.logs[0].latenciaMs, 56); assert.equal(s.logs[49].latenciaMs, 7); assert.equal(s.totais.requisicoes, 57);
  s.logs[0].rota = 'changed'; s.totais.requisicoes = -1; s.serie[23].requisicoes = -1;
  const again = f.monitor.snapshot('a'); assert.equal(again.logs[0].rota, '/housekeeping'); assert.equal(again.totais.requisicoes, 57); assert.equal(again.serie[23].requisicoes, 57);
});

test('janela inclui hora atual mais 23 anteriores e expira métricas e logs antigos', () => {
  const f = fixture(); f.set(Date.parse('2026-01-01T00:10:00.000Z'));
  f.monitor.recordHttp('a', { method: 'GET', path: '/bookings', status: 200, durationMs: 5 });
  f.advance(23 * HOUR);let s = f.monitor.snapshot('a'); assert.equal(s.totais.requisicoes, 1); assert.equal(s.serie[0].requisicoes, 1);
  f.advance(HOUR);s = f.monitor.snapshot('a'); assert.equal(s.totais.requisicoes, 0); assert.equal(s.logs.length, 0); assert.equal(s.serie.length, 24);
  f.monitor.recordSaving('b', { path: '/bookings', tipo: 'cache' });
  f.monitor.recordHttp('a', { method: 'GET', path: '/bookings', status: 200, durationMs: 9 });
  assert.equal(f.monitor.snapshot('a').totais.requisicoes, 1); assert.equal(f.monitor.snapshot('a').totais.latenciaMaxMs, 9);
});

test('limite de tenants remove o menos recentemente registrado, sem criar estado nos snapshots desconhecidos', () => {
  const f = fixture({ maxTenants: 2 });
  const record = id => f.monitor.recordHttp(id, { method: 'GET', path: '/bookings', status: 200 });
  record('a'); record('b'); record('a');
  for (let i = 0; i < 300; i++) f.monitor.snapshot('unknown-' + i);
  record('c');
  assert.equal(f.monitor.snapshot('a').totais.requisicoes, 2); assert.equal(f.monitor.snapshot('b').totais.requisicoes, 0); assert.equal(f.monitor.snapshot('c').totais.requisicoes, 1);
  f.advance(24 * HOUR);record('d');assert.equal(f.monitor.snapshot('a').totais.requisicoes, 0);assert.equal(f.monitor.snapshot('d').totais.requisicoes, 1);
});

test('latência desconhecida fica nula, zero é amostra válida e média combina horas por amostras', () => {
  const f = fixture();
  f.monitor.recordHttp('a', { status: null, durationMs: null });
  assert.equal(f.monitor.snapshot('a').totais.latenciaMediaMs, null); assert.equal(f.monitor.snapshot('a').logs[0].latenciaMs, null);
  f.monitor.recordHttp('a', { status: 200, durationMs: 100 });f.advance(HOUR);
  f.monitor.recordHttp('a', { status: 200, durationMs: 0 });f.monitor.recordHttp('a', { status: 200, durationMs: undefined });
  const s = f.monitor.snapshot('a');assert.equal(s.totais.latenciaMediaMs, 50);assert.equal(s.totais.latenciaMaxMs, 100);assert.equal(s.logs[1].latenciaMs, 0);assert.equal(s.serie.at(-1).latenciaMediaMs, 0);
});

test('limites opcionais são efetivos e valores inválidos não criam tenants nem vazam erros', () => {
  const f = fixture({ maxLogs: 1, windowHours: 2 });
  f.monitor.recordHttp('../private', { status: 200 }); f.monitor.recordHttp(null, { status: 200 });
  f.monitor.recordHttp('a', { method: 'get', path: 'housekeeping', status: 200, durationMs: -10 });
  f.monitor.recordHttp('a', { method: 'get', path: '/bookings', status: '200', durationMs: NaN, errorType: 'raw SECRET' });
  const s = f.monitor.snapshot('a');assert.equal(s.serie.length, 2);assert.equal(s.janelaHoras, 2);assert.equal(s.logs.length, 1);assert.equal(s.logs[0].status, null);assert.equal(s.logs[0].latenciaMs, null);assert.doesNotMatch(JSON.stringify(s), /SECRET|private/);
  assert.throws(() => createArtaxMonitoring({ maxTenants: 0 }));assert.throws(() => createArtaxMonitoring({ maxLogs: 51 }));assert.throws(() => createArtaxMonitoring({ windowHours: 25 }));
});
