import test from 'node:test';
import assert from 'node:assert/strict';
import { mensagemLembretePedido } from '../src/services/servicoQuarto.reminders.js';

test('lembrete resume quarto/serviço/horário de Brasília sem identificação do hóspede', () => {
  const text = mensagemLembretePedido({ id: 'pedido-a', quartoNumero: '23', servicoNome: 'Arrumação', agendadoPara: new Date('2026-11-29T12:00:00Z'), observacao: 'Trocar toalhas', cpf: 'private-cpf', telefoneHospede: 'private-phone' }, 'https://app.grupozanotto.com.br');
  assert.match(text, /Quarto: 23/); assert.match(text, /Arrumação/); assert.match(text, /29\/11\/2026, 09:00/); assert.match(text, /Trocar toalhas/);
  assert.match(text, /https:\/\/app\.grupozanotto\.com\.br\/servico-de-quarto\?pedido=pedido-a/); assert.doesNotMatch(text, /private/);
});
