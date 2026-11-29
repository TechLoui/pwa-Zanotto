import { badRequest } from '../../utils/httpError.js';

export const MAX_MODELO = 3000;
export const MAX_MENSAGEM = 4000;
const variables = {
  propriedade: ['Nome da propriedade', 'Casa Zanotto'],
  camareira: ['Nome da camareira responsável', 'Dayane'],
  primeiro_nome: ['Primeiro nome da camareira', 'Dayane'],
  quarto: ['Número ou nome do quarto', '24'],
  servico: ['Nome do serviço', 'Limpeza'],
  origem: ['Motivo da solicitação', 'solicitação da governança'],
  observacao: ['Observações do atendimento', 'Conferir as toalhas.'],
  area: ['Nome da área adicional', 'Quiosque piscina'],
  demanda: ['Título da demanda', 'Organizar o quiosque'],
  descricao: ['Descrição da demanda', 'Organizar cadeiras e higienizar as mesas.'],
  horario: ['Data e hora agendadas em Brasília', '29/11/2026, 14:30'],
  link: ['Link para abrir o atendimento no app', 'https://app.grupozanotto.com.br/demandas'],
};
const definition = (nome, descricao, keys, padrao) => Object.freeze({
  nome, descricao, padrao,
  variaveis: Object.freeze(keys.map(chave => Object.freeze({ chave, descricao: variables[chave][0], exemplo: variables[chave][1] }))),
});
export const MODELOS = Object.freeze({
  servico_atribuido: definition('Serviço atribuído', 'Aviso de serviço de quarto direcionado à camareira.',
    ['propriedade','camareira','primeiro_nome','quarto','servico','origem','observacao','link'],
    'Olá, {primeiro_nome}! 🧹\nServiço: *{servico}* no quarto *{quarto}* ({origem}).\nObservação: {observacao}\nAbra o app: {link}'),
  demanda_direcionada: definition('Demanda direcionada', 'Aviso de cuidado nas áreas adicionais da propriedade.',
    ['propriedade','camareira','primeiro_nome','area','demanda','descricao','link'],
    'Olá, {camareira}!\n*Demanda direcionada*\nÁrea: *{area}*\nServiço: *{demanda}*\n{descricao}\nAbra o app: {link}'),
  lembrete_servico_quarto: definition('Lembrete de serviço de quarto', 'Resumo do atendimento agendado para a responsável.',
    ['propriedade','camareira','primeiro_nome','quarto','servico','horario','observacao','link'],
    'Lembrete de serviço de quarto\nQuarto: {quarto}\nServiço: {servico}\nHorário: {horario}\nObservação: {observacao}\nSeus pedidos: {link}'),
  teste_conexao: definition('Teste de conexão', 'Mensagem usada no teste manual para o número informado.',
    ['propriedade','link'], '{propriedade} · Teste de conexão da plataforma de gestão.\nAbra o app: {link}'),
});

export function validarModeloId(id) {
  if (typeof id !== 'string' || !Object.hasOwn(MODELOS,id)) throw badRequest('Modelo de mensagem inválido');
  return id;
}

/** Tokens are data. No eval, nested expansion, interpolation or HTML parsing. */
export function validarConteudo(id, conteudo) {
  const model = MODELOS[validarModeloId(id)];
  if (typeof conteudo !== 'string' || !conteudo.trim() || conteudo.length > MAX_MODELO) {
    throw badRequest(`Informe uma mensagem de até ${MAX_MODELO} caracteres`);
  }
  const allowed = new Set(model.variaveis.map(v=>v.chave));
  const text = conteudo.trim();
  const remainder = text.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_token,key) => {
    if (!allowed.has(key)) throw badRequest(`Variável não permitida neste modelo: {${key}}`);
    return '';
  });
  if (/[{}]/.test(remainder)) throw badRequest('Use as variáveis no formato {nome}, sem chaves extras');
  return text;
}

export function renderizarConteudo(id, conteudo, values = {}) {
  const text = validarConteudo(id,conteudo);
  const result = text.replace(/\{([a-z_][a-z0-9_]*)\}/g, (_token,key) => {
    const value = Object.hasOwn(values,key) ? values[key] : '';
    if (value == null) return '';
    if (!['string','number'].includes(typeof value)) throw badRequest(`Valor inválido para {${key}}`);
    return String(value);
  });
  if (!result.trim() || result.length > MAX_MENSAGEM) throw badRequest(`A mensagem gerada deve ter de 1 a ${MAX_MENSAGEM} caracteres`);
  return result;
}

export function valoresExemplo(id) {
  const model=MODELOS[validarModeloId(id)];
  const values=Object.fromEntries(model.variaveis.map(v=>[v.chave,v.exemplo]));
  if (id==='servico_atribuido') values.link='https://app.grupozanotto.com.br/';
  if (id==='lembrete_servico_quarto') values.link='https://app.grupozanotto.com.br/servico-de-quarto?pedido=exemplo';
  if (id==='teste_conexao') values.link='https://app.grupozanotto.com.br/';
  return values;
}

export function exemploModelo(id, conteudo) {
  return renderizarConteudo(id,conteudo,valoresExemplo(id));
}
