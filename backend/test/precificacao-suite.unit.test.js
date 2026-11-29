import { test } from 'node:test';
import assert from 'node:assert/strict';
import { tipoSuiteDoQuarto } from '../src/services/precificacaoSuite.js';
import { validarServico, validarRegraPrecificacao, snapshotServico } from '../src/services/servicos.validation.js';

const limpeza = { id: 'limpeza', nome: 'Limpeza', precificacao: 'tipo_suite', valorPadrao: 999,
  valoresPorTipo: { 'Suíte Gold Master | Casal | Pousada Casa Zanotto': 888 },
  valoresPorSuite: { standard_gold: 6, gold_master: 9, presidencial: 12, bangalo_colonial: 18 } };
const arrumacao = { ...limpeza, id: 'arrumacao', nome: 'Arrumação',
  valoresPorSuite: { standard_gold: 3, gold_master: 4.5, presidencial: 6, bangalo_colonial: 9 } };
const invalid = fn => assert.throws(fn, error => error.status === 400);

test('tabela de remuneração aplica os oito valores sem usar padrão ou ocupação', () => {
  for (const [tipo, clean, tidy] of [
    ['Suíte Standard | Casal | Pousada Casa Zanotto', 6, 3],
    ['Suíte Standard | Triplo | Pousada Casa Zanotto', 6, 3],
    ['Suíte Gold | Casal | Pousada Casa Zanotto', 6, 3],
    ['Suíte Gold | Triplo | Pousada Casa Zanotto', 6, 3],
    ['Suíte Gold | Quádruplo | Pousada Casa Zanotto', 6, 3],
    ['Suíte Gold Master | Casal | Pousada Casa Zanotto', 9, 4.5],
    ['Suíte Presidencial', 12, 6],
    ['Bangalô Colonial | Pousada Casa Zanotto', 18, 9],
  ]) {
    assert.equal(snapshotServico(limpeza, { tipo }).valorAplicado, clean, tipo);
    assert.equal(snapshotServico(arrumacao, { tipo }).valorAplicado, tidy, tipo);
  }
});

test('categoria tem comparação integral normalizada e Gold Master nunca cai em Gold', () => {
  assert.equal(tipoSuiteDoQuarto({ tipo: '  SUÍTE   GOLD MASTER | Casal | Casa' }), 'gold_master');
  assert.equal(tipoSuiteDoQuarto({ tipo: 'suite GoldMaster | Casal' }), 'gold_master');
  assert.equal(tipoSuiteDoQuarto({ tipo: 'BANGALO COLONIAL | casa' }), 'bangalo_colonial');
  for (const tipo of ['Suíte Gold Master Premium', 'Suíte Gold Deluxe | Casal', 'Outra | Suíte Gold', 'Presidencial de luxo', 'Bangalô Colonial II']) {
    assert.equal(tipoSuiteDoQuarto({ tipo }), null, tipo);
    invalid(() => snapshotServico(limpeza, { tipo }));
  }
});

test('nome só é fallback para categoria ausente e exige identificação completa', () => {
  assert.equal(tipoSuiteDoQuarto({ tipo: null, numero: 'Suíte GOLD(08)' }), 'standard_gold');
  assert.equal(tipoSuiteDoQuarto({ tipo: '', nome: 'Suíte Gold Master (23)' }), 'gold_master');
  assert.equal(tipoSuiteDoQuarto({ tipo: ' ', numero: 'Bangalô Colonial' }), 'bangalo_colonial');
  assert.equal(tipoSuiteDoQuarto({ tipo: 'Categoria desconhecida', numero: 'Suíte Gold(08)' }), null);
  assert.equal(tipoSuiteDoQuarto({ tipo: null, numero: '08' }), null);
  assert.equal(tipoSuiteDoQuarto({ tipo: null, nome: 'Suíte Gold', numero: 'Suíte Gold Master(23)' }), null);
  assert.equal(tipoSuiteDoQuarto({ tipo: null, nome: 'Quarto que fica ao lado da Suíte Gold' }), null);
});

test('modo por suíte exige quatro remunerações válidas e rejeita famílias inventadas', () => {
  const valid = validarServico({ ...limpeza });
  assert.equal(valid.precificacao, 'tipo_suite');
  assert.deepEqual(valid.valoresPorSuite, limpeza.valoresPorSuite);
  for (const values of [undefined, null, [], {}, { standard_gold: 6 }, { ...limpeza.valoresPorSuite, gold_master: -1 }, { ...limpeza.valoresPorSuite, extra: 50 }]) {
    invalid(() => validarServico({ ...limpeza, valoresPorSuite: values }));
  }
  for (const mode of [null, '', false, 'suite', 'TIPO_SUITE']) invalid(() => validarServico({ nome: 'Teste', precificacao: mode }));
});

test('validação cruzada aceita PATCH de duração mas impede ativar tabela incompleta', () => {
  const duration = validarServico({ tempoMinimoMin: 5 }, { parcial: true });
  assert.doesNotThrow(() => validarRegraPrecificacao({ ...limpeza, ...duration }));
  const mode = validarServico({ precificacao: 'tipo_suite' }, { parcial: true });
  invalid(() => validarRegraPrecificacao({ nome: 'Legado', ...mode }));
  const map = validarServico({ valoresPorSuite: { standard_gold: 6 } }, { parcial: true });
  invalid(() => validarRegraPrecificacao({ ...limpeza, ...map }));
});

test('preço zero é explícito e snapshot não acompanha edição futura da tabela', () => {
  const servico = { ...limpeza, valoresPorSuite: { ...limpeza.valoresPorSuite, gold_master: 0 } };
  const snapshot = snapshotServico(servico, { tipo: 'Suíte Gold Master | Casal' });
  servico.valoresPorSuite.gold_master = 123;
  assert.equal(snapshot.valorAplicado, 0);
  assert.equal(snapshot.servicoNome, 'Limpeza');
});

test('catálogos legados ou padrão mantêm a correspondência exata e o formato anterior', () => {
  const antigo = { id: 'custom', nome: 'Extra', valorPadrao: 15, valoresPorTipo: { 'SUÍTE GOLD': 22 } };
  assert.equal(snapshotServico(antigo, { tipo: 'SUÍTE GOLD' }).valorAplicado, 22);
  assert.equal(snapshotServico(antigo, { tipo: 'Suíte Gold' }).valorAplicado, 15);
  assert.equal(snapshotServico({ ...antigo, precificacao: 'padrao', valoresPorSuite: limpeza.valoresPorSuite }, { tipo: 'Suíte Gold Master' }).valorAplicado, 15);
  assert.equal(Object.hasOwn(validarServico({ nome: 'Legado' }), 'precificacao'), false);
  assert.equal(Object.hasOwn(validarServico({ nome: 'Legado' }), 'valoresPorSuite'), false);
});
