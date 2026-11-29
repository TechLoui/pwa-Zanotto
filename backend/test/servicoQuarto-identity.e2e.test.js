import test from 'node:test';
import assert from 'node:assert/strict';
import { ArtaxClient } from '../src/services/artax/client.js';
import { createArtaxMonitoring } from '../src/services/artax/monitoring.js';
import { createServicoQuartoIdentity } from '../src/services/servicoQuarto.identity.js';

test('provider usa cliente Artax real, orçamento/cache existentes e transporte falso, sem chamadas externas', async () => {
  let at = Date.parse('2026-11-29T12:00:00.000Z'); const requests = [];
  const booking = { booking_id: 987, status: 3, checkin: '2026-11-28', checkout: '2026-11-30', holder_guest: { name: 'Titular de teste', email: 'holder@example.test', phones: ['+5562999990000'] }, rooms: [{ unit_id: '501', name: '101' }] };
  const monitoring = createArtaxMonitoring({ now: () => at });
  const client = new ArtaxClient({ empresaId: 'identity-fake', apiKey: 'identity-test-fake-only', baseUrl: 'https://pms.invalid/v1', budgets: new Map(), now: () => at, sleep: async ms => { at += ms; }, monitoring,
    fetchImpl: async (input, options) => {
      const url = new URL(input); assert.equal(url.origin, 'https://pms.invalid'); assert.equal(options.method, 'GET');
      requests.push({ path: url.pathname, query: [...url.searchParams] });
      if (url.pathname === '/v1/bookings') {
        assert.equal(url.searchParams.get('status'), '3'); assert.equal(url.searchParams.get('per_page'), '100'); assert.equal(url.searchParams.get('page'), '1');
        return Response.json({ current_page: 1, total_pages: 1, total_bookings: 1, bookings: [booking] });
      }
      assert.equal(url.pathname, '/v1/booking/987'); return Response.json(booking);
    },
  });
  const identity = createServicoQuartoIdentity({ now: () => at, getSecret: () => 'identity-e2e-fake-secret-only', obterArtax: async () => ({ config: { ativo: true }, client }) });
  const quarto = { id: 'room-101', numero: '101', artaxId: '501', ativo: true };
  await assert.rejects(identity.verificarHospedagem({ empresaId: 'identity-fake', quarto, identificador: 'unknown@example.test', modo: 'email' }), error => error.status === 403);
  assert.equal(requests.length, 1, 'Tentativa inválida não procura detalhes');
  const confirmed = await identity.verificarHospedagem({ empresaId: 'identity-fake', quarto, identificador: 'holder@example.test', modo: 'email' });
  assert.equal(requests.length, 2); assert.equal(monitoring.snapshot('identity-fake').totais.requisicoes, 2);
  assert.equal(await identity.verificarVinculo({ empresaId: 'identity-fake', quarto, ...confirmed }), true); assert.equal(requests.length, 2);
  booking.status = 4; at += 40_001;
  assert.equal(await identity.verificarVinculo({ empresaId: 'identity-fake', quarto, ...confirmed }), false);
  assert.equal(requests.length, 3, 'Lista atualizada revoga checkout sem novo detalhe');
});
