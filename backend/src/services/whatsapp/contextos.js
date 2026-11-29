/** Explicit notification data only; no guest identity, phones, credentials or evaluation. */
const origens = { checkout: 'check-out do hóspede', hospede: 'solicitação do hóspede', manual: 'solicitação da governança', artax: 'marcado como sujo no Artax' };
const nome = value => String(value || '').trim();
const pessoa = value => ({ camareira: nome(value), primeiro_nome: nome(value).split(/\s+/)[0] || '' });

export function contextoServicoAtribuido(dados, publicAppUrl) {
  return { ...pessoa(dados.nomeCamareira), quarto: String(dados.quarto?.numero || ''),
    servico: dados.servicoNome || 'Limpeza', origem: origens[dados.origem] || dados.origem || '',
    observacao: dados.observacao || 'Sem observações', link: new URL('/', publicAppUrl).href };
}

export function contextoDemandaDirecionada(camareira, demanda, publicAppUrl) {
  return { ...pessoa(camareira.nome), area: demanda.tipo === 'avulsa' ? demanda.local || 'Tarefa avulsa' : demanda.areaNome || '', demanda: demanda.titulo || '',
    descricao: demanda.descricao || '', link: new URL('/demandas', publicAppUrl).href };
}

export function contextoLembretePedido(pedido, publicAppUrl) {
  const value = pedido.agendadoPara;
  const date = new Date(value?.toMillis?.() ?? (value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : NaN));
  const horario = Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(date) : 'horário agendado';
  const link = new URL('/servico-de-quarto', publicAppUrl); link.searchParams.set('pedido', pedido.id);
  return { ...pessoa(pedido.camareiraNome), quarto: String(pedido.quartoNumero || '').slice(0,120),
    servico: String(pedido.servicoNome || '').slice(0,100), horario,
    observacao: String(pedido.observacao || 'Sem observações').slice(0,300), link: link.href };
}
