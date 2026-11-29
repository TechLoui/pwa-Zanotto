import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarMarca, MAX_LOGO_BYTES } from '../src/utils/branding.js';
import { accessibleColor, contrastOnWhite } from '../../frontend/public/assets/js/brand.js';

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jN1EAAAAASUVORK5CYII=';
test('marca aceita logo compacta e normaliza a cor', () => {
  assert.deepEqual(validarMarca({ primaryColor: '#B9470B', logoDataUrl: png }), { primaryColor: '#b9470b', logoDataUrl: png });
  assert.deepEqual(validarMarca({ primaryColor: '#234567', logoDataUrl: png }), { primaryColor: '#234567', logoDataUrl: png });
});

test('sem logo descarta a cor anterior e aceita ausência de cor usando laranja padrão', () => {
  for (const logoDataUrl of [null, undefined]) {
    assert.deepEqual(validarMarca({ primaryColor: '#234567', logoDataUrl }), { primaryColor: '#b9470b', logoDataUrl: null });
    assert.deepEqual(validarMarca({ logoDataUrl }), { primaryColor: '#b9470b', logoDataUrl: null });
  }
  assert.deepEqual(validarMarca({}), { primaryColor: '#b9470b', logoDataUrl: null });
});

test('cor inválida fornecida continua rejeitada sem logo e cor é obrigatória com logo', () => {
  for (const primaryColor of [null, '', 123, 'blue', '#123']) {
    assert.throws(() => validarMarca({ primaryColor, logoDataUrl: null }), error => error.status === 400);
  }
  assert.throws(() => validarMarca({ logoDataUrl: png }), error => error.status === 400);
});
test('marca rejeita SVG, conteúdo falso, cor inválida e payload excessivo', () => {
  for (const value of [null, [], { primaryColor: 'red' }, { primaryColor: '#123456', logoDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }, { primaryColor: '#123456', logoDataUrl: 'data:image/png;base64,YWJjZA==' }, { primaryColor: '#123456', logoDataUrl: 'data:image/png;base64,' + Buffer.alloc(MAX_LOGO_BYTES + 1).toString('base64') }]) {
    assert.throws(() => validarMarca(value), e => e.status === 400);
  }
});
test('cores extraídas mantêm contraste suficiente com texto branco', () => {
  for (const hex of ['#ffffff', '#ffff00', '#00ff00', '#ff6600', '#000000', '#5a1b9a', null, 'javascript:alert(1)']) {
    const color = accessibleColor(hex);
    assert.match(color, /^#[\da-f]{6}$/i);
    assert.ok(contrastOnWhite(color) >= 4.5, color);
  }
});
