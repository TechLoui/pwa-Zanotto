import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const source = await fs.readFile(new URL('../public/assets/js/work-help.js', import.meta.url), 'utf8');
const { cancellationReasonError } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));

test('cancellation requires five meaningful characters after trimming and preserves the maximum', () => {
  for (const reason of ['', '    ', 'abcd', '  abcd  ', null]) assert.match(cancellationReasonError(reason), /pelo menos 5 caracteres/);
  for (const reason of ['abcde', '  abcde  ', 'Quarto ocupado', 'a'.repeat(1000)]) assert.equal(cancellationReasonError(reason), '');
  assert.match(cancellationReasonError('a'.repeat(1001)), /até 1000 caracteres/);
});
