/** Housekeeping state is not evidence that a suite is vacant. */
import { servicoDeLimpezaCompleta } from './artax/reconciliation.js';
import { ocupacaoDoSnapshot, ocupacaoUnidadeValida } from './ocupacaoQuartos.js';
import { HttpError } from '../utils/httpError.js';

/** Only the management request transaction can create this authorization. */
export const atendimentoAutorizadoDuranteHospedagem = registro => registro?.autorizadaDuranteHospedagem === true
  && registro.origem === 'manual' && typeof registro.solicitadoPor === 'string' && Boolean(registro.solicitadoPor.trim())
  && !registro.pedidoQuartoId && !registro.solicitacaoHospedeId;
export const limpezaExigeQuartoLivre = (quarto, servico) => quarto?.artaxId != null && servicoDeLimpezaCompleta(servico)
  && !atendimentoAutorizadoDuranteHospedagem(servico);
export const restricaoLimpezaDoQuarto = quarto => ['manutencao', 'bloqueado'].includes(quarto?.restricaoLimpeza) ? quarto.restricaoLimpeza : null;

export function exigirQuartoSemRestricao(quarto) {
  const restricao = restricaoLimpezaDoQuarto(quarto);
  if (restricao) throw new HttpError(409, restricao === 'manutencao'
    ? 'Este quarto está em manutenção. Libere o quarto na aba Quartos antes de solicitar ou iniciar um serviço.'
    : 'Este quarto está bloqueado. Libere o quarto na aba Quartos antes de solicitar ou iniciar um serviço.',
  { codigo: 'QUARTO_RESTRITO', restricao });
}

const quartoOcupado = () => new HttpError(409,
  'Esta suíte está ocupada. A limpeza automática fica disponível após o check-out. Para atender durante a hospedagem, a gestão precisa solicitar o serviço.',
  { codigo: 'LIMPEZA_QUARTO_OCUPADO' });

/** A validated current guest stay is itself authoritative occupied evidence. */
export function exigirServicoDuranteHospedagem(quarto, servico) {
  exigirQuartoSemRestricao(quarto);
  if (limpezaExigeQuartoLivre(quarto, servico)) throw quartoOcupado();
}

export function avaliarLimpezaOcupacao(quarto, servico, snapshot, now = Date.now()) {
  const restricao = restricaoLimpezaDoQuarto(quarto);
  if (restricao) return { permitida: false, motivo: restricao };
  if (!limpezaExigeQuartoLivre(quarto, servico)) return { permitida: true, motivo: null };
  const ocupacao = ocupacaoUnidadeValida(snapshot, quarto) ? ocupacaoDoSnapshot(snapshot, quarto.id, now) : { estado: 'indisponivel' };
  return { permitida: ocupacao.estado === 'livre', motivo: ocupacao.estado === 'ocupado' ? 'ocupado' : ocupacao.estado === 'livre' ? null : 'indisponivel' };
}

export function exigirLimpezaLivre(quarto, servico, snapshot, now = Date.now()) {
  exigirQuartoSemRestricao(quarto);
  const resultado = avaliarLimpezaOcupacao(quarto, servico, snapshot, now);
  if (resultado.permitida) return;
  if (resultado.motivo === 'ocupado') throw quartoOcupado();
  throw new HttpError(503, 'Não foi possível confirmar a saída do hóspede. Aguarde a atualização da ocupação antes de assumir ou iniciar a Limpeza.',
    { codigo: 'OCUPACAO_INDISPONIVEL' });
}
