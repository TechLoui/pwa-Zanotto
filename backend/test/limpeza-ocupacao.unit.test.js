import test from 'node:test';
import assert from 'node:assert/strict';
import { avaliarLimpezaOcupacao, exigirLimpezaLivre, exigirServicoDuranteHospedagem } from '../src/services/limpezaOcupacao.js';

const now = Date.parse('2026-12-01T16:00:00Z');
const imported = { id: '17', artaxId: '501', statusLimpeza: 'sujo' };
const proof = estado => ({ completa: true, observadoEm: new Date(now - 1000), atualizadoEm: new Date(now),
  dia: '2026-12-01', unidades: { '17': '501' }, quartos: { '17': { estado, saidaPrevista: estado === 'ocupado' ? '2026-12-02' : null } } });

test('dirty is not vacancy proof; occupied and unknown imported suites reject canonical Limpeza', () => {
  for (const service of [{ servicoId: 'limpeza' }, {}]) {
    assert.equal(avaliarLimpezaOcupacao(imported, service, proof('ocupado'), now).permitida, false);
    assert.throws(() => exigirLimpezaLivre(imported, service, proof('ocupado'), now), error => error.status === 409 && error.details.codigo === 'LIMPEZA_QUARTO_OCUPADO');
    for (const value of [null, { ...proof('livre'), completa: false }, { ...proof('livre'), observadoEm: new Date(now - 90000) }, { ...proof('livre'), quartos: {} }]) {
      assert.throws(() => exigirLimpezaLivre(imported, service, value, now), error => error.status === 503);
    }
    assert.doesNotThrow(() => exigirLimpezaLivre(imported, service, proof('livre'), now));
  }
});

test('explicit Arrumação and independent services preserve current occupied service workflows', () => {
  for (const servicoId of ['arrumacao', 'outro']) {
    assert.doesNotThrow(() => exigirLimpezaLivre(imported, { servicoId }, null, now));
    assert.doesNotThrow(() => exigirServicoDuranteHospedagem(imported, { servicoId }));
  }
  assert.throws(() => exigirServicoDuranteHospedagem(imported, { servicoId: 'limpeza' }), error => error.status === 409);
  assert.doesNotThrow(() => exigirLimpezaLivre({ ...imported, artaxId: null }, {}, null, now));
});

test('only a persisted management request authorizes cleaning during a stay', () => {
  const authorized = { servicoId: 'limpeza', origem: 'manual', solicitadoPor: 'manager', autorizadaDuranteHospedagem: true };
  for (const snapshot of [proof('ocupado'), null]) assert.equal(avaliarLimpezaOcupacao(imported, authorized, snapshot, now).permitida, true);
  for (const record of [
    { ...authorized, autorizadaDuranteHospedagem: false }, { ...authorized, origem: 'artax' }, { ...authorized, origem: 'checkout' },
    { ...authorized, origem: 'hospede' }, { ...authorized, solicitadoPor: null }, { ...authorized, pedidoQuartoId: 'guest' },
    { ...authorized, solicitacaoHospedeId: 'guest' },
  ]) assert.equal(avaliarLimpezaOcupacao(imported, record, proof('ocupado'), now).permitida, false);
});
