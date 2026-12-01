/** Housekeeping state is not evidence that a suite is vacant. */
import { servicoAlteraGovernanca } from './artax/reconciliation.js';
import { ocupacaoDoSnapshot, ocupacaoUnidadeValida } from './ocupacaoQuartos.js';
import { HttpError } from '../utils/httpError.js';

export const limpezaExigeQuartoLivre = (quarto, servico) => quarto?.artaxId != null && servicoAlteraGovernanca(servico);
const quartoOcupado = () => new HttpError(409,
  'Esta suíte está ocupada. A Limpeza fica disponível após o check-out. Para atendimento durante a hospedagem, solicite Arrumação.',
  { codigo: 'LIMPEZA_QUARTO_OCUPADO' });

/** A validated current guest stay is itself authoritative occupied evidence. */
export function exigirServicoDuranteHospedagem(quarto, servico) {
  if (limpezaExigeQuartoLivre(quarto, servico)) throw quartoOcupado();
}

export function avaliarLimpezaOcupacao(quarto, servico, snapshot, now = Date.now()) {
  if (!limpezaExigeQuartoLivre(quarto, servico)) return { permitida: true, motivo: null };
  const ocupacao = ocupacaoUnidadeValida(snapshot, quarto) ? ocupacaoDoSnapshot(snapshot, quarto.id, now) : { estado: 'indisponivel' };
  return { permitida: ocupacao.estado === 'livre', motivo: ocupacao.estado === 'ocupado' ? 'ocupado' : ocupacao.estado === 'livre' ? null : 'indisponivel' };
}

export function exigirLimpezaLivre(quarto, servico, snapshot, now = Date.now()) {
  const resultado = avaliarLimpezaOcupacao(quarto, servico, snapshot, now);
  if (resultado.permitida) return;
  if (resultado.motivo === 'ocupado') throw quartoOcupado();
  throw new HttpError(503, 'Não foi possível confirmar a saída do hóspede. Aguarde a atualização da ocupação antes de assumir ou iniciar a Limpeza.',
    { codigo: 'OCUPACAO_INDISPONIVEL' });
}
