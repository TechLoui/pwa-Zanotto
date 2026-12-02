import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizarMotivoCancelamento } from '../src/services/cancelamento.validation.js';

test('cancellation requires five meaningful trimmed characters and caps the saved reason', () => {
  for (const value of [undefined, null, 1, {}, '', '    ', 'abcd', '  abcd  ', '\n abc \t', 'x'.repeat(1001)]) {
    assert.throws(() => normalizarMotivoCancelamento(value), error => error.status === 400 && error.message.includes('5'));
  }
  assert.equal(normalizarMotivoCancelamento('abcde'), 'abcde');
  assert.equal(normalizarMotivoCancelamento('  Não consegui acessar o quarto.\n'), 'Não consegui acessar o quarto.');
  assert.equal(normalizarMotivoCancelamento('x'.repeat(1000)).length, 1000);
});
