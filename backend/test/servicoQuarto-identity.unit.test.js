import test from 'node:test';
import assert from 'node:assert/strict';
import { createServicoQuartoIdentity } from '../src/services/servicoQuarto.identity.js';

const room = { id: 'room-101', artaxId: '501', numero: '101', ativo: true };
const holder = { name: 'Titular de teste', email: 'holder@example.test', phones: ['+55 (62) 99999-0000'] };
const reservation = (id = 123, fields = {}) => ({ booking_id: id, status: 3, checkin: '2026-11-28', checkout: '2026-11-30', holder_guest: structuredClone(holder), guests: [{ name: 'Acompanhante de teste', email: 'companion@example.test', phones: ['+55 (62) 98888-0000'] }], rooms: [{ unit_id: '501', name: '101' }], ...fields });
function fixture(options = {}) {
  let at = Date.parse('2026-11-29T12:00:00.000Z');
  const calls = [], tenants = new Map();
  const tenant = id => { if (!tenants.has(id)) tenants.set(id, { active: true, configVersion: 'one', records: new Map([['123', reservation()]]) }); return tenants.get(id); };
  const identity = createServicoQuartoIdentity({ now: () => at, getSecret: () => 'identity-unit-test-only-secret',
    obterArtax: async empresaId => {
      const state = tenant(empresaId);
      if (!state.active) return null;
      return { config: { ativo: true, authMode: 'legacy', atualizadoEm: state.configVersion }, client: { get: async (path, query) => {
        calls.push({ empresaId, path, query });
        if (state.fail) throw Object.assign(new Error('PRIVATE backend body email secret'), { status: 429 });
        if (path === '/bookings') {
          assert.equal(query.status, 3); assert.equal(query.per_page, 100);
          const all = [...state.records.values()].map(({ booking_id, status, checkin, checkout, holder_guest, guests }) => ({ booking_id, status, checkin, checkout, holder_guest, guests, units: 'Nome não usado para autorizar' }));
          return structuredClone(state.listOverride || { current_page: query.page, total_pages: Math.max(1, Math.ceil(all.length / 100)), total_bookings: all.length, bookings: all.slice((query.page - 1) * 100, query.page * 100) });
        }
        const id = path.match(/^\/booking\/(\d+)$/)?.[1];
        if (!id || !state.records.has(id) || state.detailFail) throw new Error('PRIVATE unknown booking or upstream failure');
        return structuredClone(state.records.get(id));
      } } };
    }, ...options });
  const verify = (input = {}) => identity.verificarHospedagem({ empresaId: 'tenant-a', quarto: room, identificador: '62999990000', modo: 'telefone', ...input });
  return { identity, verify, calls, tenant, advance(ms) { at += ms; }, setTime(value) { at = Date.parse(value); } };
}
const status = expected => error => error.status === expected && !/PRIVATE|holder@|99999|Titular|companion/.test(error.message);

test('telefone completo do titular e email normalizado autenticam com uma lista e um detalhe, sem PII no resultado', async () => {
  const f = fixture(), first = await f.verify();
  assert.deepEqual(Object.keys(first).sort(), ['hospedagemId', 'checkoutEm', 'ocupacaoVersao'].sort());
  assert.match(first.hospedagemId, /^[A-Za-z0-9_-]{43}$/); assert.match(first.ocupacaoVersao, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(first.checkoutEm, '2026-12-01T03:00:00.000Z');
  assert.doesNotMatch(JSON.stringify(first), /holder@example\.test|62999990000|Titular de teste/);
  assert.equal(f.calls.length, 2);
  assert.deepEqual(await f.verify({ identificador: ' HOLDER@EXAMPLE.TEST ', modo: 'email' }), first);
  assert.equal(f.calls.length, 2);
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, ...first }), true);
});

test('identificador inválido/CPF não consulta PMS; identificador desconhecido e acompanhante não buscam detalhes', async () => {
  const f = fixture();
  await assert.rejects(f.verify({ identificador: '12345678900', modo: 'cpf' }), status(400));
  await assert.rejects(f.verify({ identificador: '0000' }), status(400)); assert.equal(f.calls.length, 0);
  await assert.rejects(f.verify({ identificador: '62888887777' }), status(403));
  await assert.rejects(f.verify({ identificador: 'companion@example.test', modo: 'email' }), status(403));
  await assert.rejects(f.verify({ identificador: '62988880000' }), status(403));
  assert.deepEqual(f.calls.map(call => call.path), ['/bookings']);
});

test('DDD brasileiro e número internacional são comparados completos, sem sufixos ou alternativas de email', async () => {
  const f = fixture();
  await f.verify({ identificador: '+55 62 99999-0000' });
  await assert.rejects(f.verify({ identificador: '999990000' }), status(403));
  await assert.rejects(f.verify({ identificador: 'holder+tag@example.test', modo: 'email' }), status(403));
  f.tenant('tenant-a').records.get('123').holder_guest.phones = ['+1 (202) 555-0123']; f.advance(30_001);
  await f.verify({ identificador: '+1 202 555 0123' });
  await assert.rejects(f.verify({ identificador: '2025550123' }), status(403));
});

test('status/datas atuais e unit_id do detalhe são obrigatórios; nomes iguais não autorizam outro quarto', async () => {
  const f = fixture();
  await assert.rejects(f.verify({ quarto: { ...room, artaxId: '999' } }), status(403));
  f.tenant('tenant-a').records.get('123').status = 4; f.advance(30_001); await assert.rejects(f.verify(), status(403));
  f.tenant('tenant-a').records.set('123', reservation(123, { checkin: '2026-12-02', checkout: '2026-12-05' })); f.advance(30_001); await assert.rejects(f.verify(), status(403));
  f.tenant('tenant-a').records.set('123', reservation(123, { checkin: '2026-11-26', checkout: '2026-11-28' })); f.advance(30_001); await assert.rejects(f.verify(), status(403));
});

test('dia inclusivo de checkout usa Brasília e termina no limite técnico seguinte, sem horário inventado', async () => {
  const f = fixture(); f.tenant('tenant-a').records.set('123', reservation(123, { checkout: '2026-11-29' }));
  f.setTime('2026-11-30T02:59:59.000Z'); const result = await f.verify(); assert.equal(result.checkoutEm, '2026-11-30T03:00:00.000Z');
  f.setTime('2026-11-30T03:00:00.000Z'); await assert.rejects(f.verify(), status(403));
});

test('requisições concorrentes são coalescidas e caches expiram em30s sem mudar tokens estáveis', async () => {
  const f = fixture(); const results = await Promise.all(Array.from({ length: 12 }, () => f.verify()));
  assert.ok(results.every(result => result.hospedagemId === results[0].hospedagemId)); assert.equal(f.calls.length, 2);
  f.advance(29_999); await f.verify(); assert.equal(f.calls.length, 2);
  f.advance(2); assert.deepEqual(await f.verify(), results[0]); assert.equal(f.calls.length, 4);
});

test('vínculo opaco isola tenant/quarto e muda ao trocar titular, unidade, datas ou status', async () => {
  const f = fixture(), first = await f.verify(); const other = await f.verify({ empresaId: 'tenant-b' });
  assert.notEqual(first.hospedagemId, other.hospedagemId);
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-b', quarto: room, ...first }), false);
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: { ...room, id: 'another-room' }, ...first }), false);
  f.tenant('tenant-a').records.get('123').holder_guest.name = 'Titular alterado'; f.advance(30_001);
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, ...first }), false);
  const second = await f.verify(); f.tenant('tenant-a').records.get('123').rooms = [{ unit_id: '999', name: '101' }]; f.advance(30_001);
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, ...second }), false);
});

test('telefone compartilhado tem teto de5detalhes e reserva ambígua não autoriza', async () => {
  const f = fixture();
  f.tenant('tenant-a').records.set('124', reservation(124));
  await assert.rejects(f.verify(), status(403)); assert.equal(f.calls.filter(call => call.path.startsWith('/booking/')).length, 2);
  const capped = fixture(); for (let i = 124; i <= 128; i++) capped.tenant('tenant-a').records.set(String(i), reservation(i));
  await assert.rejects(capped.verify(), status(403)); assert.equal(capped.calls.filter(call => call.path.startsWith('/booking/')).length, 0);
  const distinct = fixture(); distinct.tenant('tenant-a').records.set('124', reservation(124, { rooms: [{ unit_id: '999' }] }));
  await distinct.verify(); assert.equal(distinct.calls.filter(call => call.path.startsWith('/booking/')).length, 2);
});

test('empresa/integração inativa é checada mesmo no cache; falha transitória do vínculo retorna503, nãofalse', async () => {
  const f = fixture(), result = await f.verify(); f.tenant('tenant-a').active = false;
  await assert.rejects(f.verify(), status(503)); await assert.rejects(f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, ...result }), status(503)); assert.equal(f.calls.length, 2);
  f.tenant('tenant-a').active = true; f.tenant('tenant-a').fail = true; f.advance(30_001);
  await assert.rejects(f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, ...result }), status(503));
  const attempted = f.calls.length; await assert.rejects(f.verify(), status(503)); assert.equal(f.calls.length, attempted, 'Falha é resguardada por um prazo curto, sem martelar PMS');
  assert.equal(await f.identity.verificarVinculo({ empresaId: 'tenant-a', quarto: room, hospedagemId: 'invalid', ocupacaoVersao: 'invalid' }), false);
});

test('schema incompleto, datas nãoISO e paginação truncada falham fechados sem ecoar upstream', async () => {
  for (const mutate of [state => { state.records.get('123').checkin = '28/11/2026'; }, state => { state.records.get('123').checkout = '2026-02-31'; }, state => { state.records.get('123').holder_guest = null; }, state => { state.listOverride = { current_page: 1, total_pages: 11, total_bookings: 1001, bookings: [] }; }, state => { state.listOverride = { current_page: 1, total_pages: 1, total_bookings: 1, bookings: [] }; }, state => { state.detailFail = true; }]) {
    const f = fixture(); mutate(f.tenant('tenant-a')); await assert.rejects(f.verify(), status(503));
  }
});

test('limites LRU por tenant/detalhe e mudança de configuração impedem reutilizar dados de outra conexão', async () => {
  const f = fixture({ maxTenants: 2 }); await f.verify(); await f.verify({ empresaId: 'tenant-b' }); await f.verify({ empresaId: 'tenant-c' });
  const count = f.calls.length; await f.verify(); assert.equal(f.calls.length, count + 2);
  f.tenant('tenant-a').configVersion = 'changed'; await f.verify(); assert.equal(f.calls.length, count + 4);
  assert.throws(() => createServicoQuartoIdentity({ listTtlMs: 30_001 }));
});
