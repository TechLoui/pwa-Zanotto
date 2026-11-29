import test from 'node:test';
import assert from 'node:assert/strict';
import { abrirEspera, confirmarCheckoutEspera, esperaDoQuarto, isoEspera, preservarEspera } from '../src/services/esperaLimpeza.js';

const now = Date.parse('2026-11-29T15:00:00Z'), since = '2026-11-29T12:00:00.000Z';
test('timestamps require an actual instant; booking date and invalid/future values stay unknown', () => {
  for (const value of ['2026-11-29', 'wrong', {}, { toMillis: 'invalid' }, { toMillis() { throw Error('Invalid timestamp'); } }, NaN, -1, now + 1, null]) assert.equal(isoEspera(value, now), null);
  assert.equal(isoEspera({ toMillis: () => Date.parse(since) }, now), since);
  assert.equal(isoEspera(new Date(since), now), since);
});
test('legacy dirty room stays unknown; metadata creation/last sync never become its start', () => {
  const room = { statusLimpeza: 'sujo', criadoEm: since, sincronizadoEm: since };
  assert.deepEqual(esperaDoQuarto(room, null, now), { aguardando: true, desde: null, origem: null, referencia: null });
  assert.deepEqual(preservarEspera(room, null, now), { desde: null, origem: null, referencia: null });
});
test('checkout request is identified as detected, without treating scheduled date as real exit', () => {
  const room = { statusLimpeza: 'sujo' }, task = { status: 'pendente', origem: 'checkout', solicitadoEm: since, checkout: '2026-11-29' };
  assert.deepEqual(esperaDoQuarto(room, task, now), { aguardando: true, desde: since, origem: 'checkout', referencia: 'deteccao' });
});
test('owned pending still waits; running, inactive and clean rooms do not', () => {
  const room = { statusLimpeza: 'sujo', esperaLimpeza: { desde: since, origem: 'checkout', referencia: 'deteccao' } };
  assert.equal(esperaDoQuarto(room, { status: 'pendente', camareiraId: 'maid' }, now).aguardando, true);
  for (const [r, task] of [[room, { status: 'em_andamento' }], [{ ...room, ativo: false }, null], [{ ...room, statusLimpeza: 'limpo' }, null]]) assert.equal(esperaDoQuarto(r, task, now).aguardando, false);
});
test('explicit unknown cycle survives a new claim timestamp', () => {
  const room = { statusLimpeza: 'sujo', esperaLimpeza: { desde: null, origem: null, referencia: null } };
  assert.equal(esperaDoQuarto(room, { status: 'pendente', origem: 'manual', solicitadoEm: since }, now).desde, null);
});
test('repeated observations and checkout confirmation preserve the dirty-cycle start', () => {
  const room = { statusLimpeza: 'sujo', esperaLimpeza: { desde: since, origem: 'artax', referencia: 'deteccao' } };
  assert.equal(abrirEspera(room, 'artax', now).desde, since);
  assert.deepEqual(confirmarCheckoutEspera(room, null, now), { desde: since, origem: 'checkout', referencia: 'deteccao' });
});
test('a clean new cycle does not inherit a closed marker or previous creation date', () => {
  assert.deepEqual(abrirEspera({ statusLimpeza: 'limpo', statusArtax: 'clean', esperaLimpeza: { desde: since, origem: 'checkout', referencia: 'deteccao' } }, 'manual', now), { desde: new Date(now).toISOString(), origem: 'manual', referencia: 'solicitacao' });
});
test('the first dirty import can precede creation of its task without losing that observation', () => {
  const room = { statusLimpeza: 'limpo', statusArtax: 'dirty', esperaLimpeza: { desde: since, origem: 'artax', referencia: 'deteccao' } };
  assert.deepEqual(abrirEspera(room, 'checkout', now), { desde: since, origem: 'checkout', referencia: 'deteccao' });
});
