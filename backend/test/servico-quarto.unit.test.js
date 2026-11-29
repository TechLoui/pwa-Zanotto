import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configAtual, validarConfig, validarAgendamento, normalizarIdentificador, horaLocal } from '../src/services/servicoQuarto.validation.js';
const invalid = fn => assert.throws(fn, error => error.status === 400);

test('serviço de quarto inicia fechado, com telefone real, agenda e lembrete de quinze minutos', () => {
  const config = configAtual();
  assert.equal(config.habilitado, false); assert.equal(config.identificacaoModo, 'telefone'); assert.equal(config.identificacaoLabel, 'Telefone da reserva');
  assert.equal(config.lembreteAntecedenciaMin, 15); assert.equal(config.aceiteAntecedenciaMin, 15); assert.equal(config.fuso, 'America/Sao_Paulo');
  assert.equal(validarConfig({ identificacaoModo: 'email', identificacaoLabel: 'CPF falso' }).identificacaoLabel, 'E-mail da reserva');
  invalid(() => validarConfig({ identificacaoModo: 'cpf' }));
  invalid(() => validarConfig({ habilitado: 'true' }));
  invalid(() => validarConfig({ agenda: { inicio: '17:00', fim: '08:00' } }));
  invalid(() => validarConfig({ agenda: { intervaloMin: 0 } }));
  invalid(() => validarConfig({ lembreteAntecedenciaMin: 0 }));
  for (const value of [0, 121, 1.5, '15', null]) invalid(() => validarConfig({ aceiteAntecedenciaMin: value }));
  assert.equal(validarConfig({ aceiteAntecedenciaMin: 1 }).aceiteAntecedenciaMin, 1);
  assert.equal(validarConfig({ aceiteAntecedenciaMin: 120 }).aceiteAntecedenciaMin, 120);
});

test('agenda valida Brasília, calendário, intervalos, antecedência, checkout e fim exclusivo', () => {
  const now = Date.parse('2026-11-29T10:00:00-03:00'), checkout = Date.parse('2026-12-02T12:00:00-03:00');
  const config = configAtual();
  assert.equal(validarAgendamento('2026-11-29T10:30', config, now, checkout).toISOString(), '2026-11-29T13:30:00.000Z');
  assert.equal(horaLocal(new Date('2026-11-30T02:30:00Z')), '2026-11-29T23:30');
  for (const value of ['2026-11-29T10:00', '2026-11-29T10:15', '2026-11-29T17:00', '2026-12-02T12:00', '2026-02-31T11:00', '2026-11-29T10:30Z']) invalid(() => validarAgendamento(value, config, now, checkout));
  invalid(() => validarAgendamento('2026-11-30T10:00', validarConfig({ agenda: { diasAntecedenciaMax: 0 } }), now, checkout));
});

test('identificação aceita somente telefone ou email e não inventa fonte CPF', () => {
  assert.equal(normalizarIdentificador('  Pessoa@Example.com ', 'email'), 'pessoa@example.com');
  assert.equal(normalizarIdentificador(' +55 (11) 99999-9999 ', 'telefone'), '+55 (11) 99999-9999');
  for (const [value, mode] of [['a@b', 'email'], ['phone secret', 'telefone'], ['123', 'telefone'], ['11144477735', 'cpf'], [null, 'telefone']]) invalid(() => normalizarIdentificador(value, mode));
});
