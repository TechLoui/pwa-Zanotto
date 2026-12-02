# Voltar ao início e cancelar um serviço

## Antes de iniciar

Nas etapas **Detalhes** e **Execução**, antes de tocar em Iniciar, aparece **Voltar ao início**. Avançar apenas abre a etapa de execução; o cronômetro começa quando a pessoa toca em **Iniciar** e o servidor confirma.

Voltar remove somente a seleção atual e abre a fila de demandas. A atribuição pendente permanece com a pessoa. Não cancela o atendimento, não altera o quarto e não envia comandos ao Artax. Ela pode abrir outro serviço e manter os demais na sua fila.

O servidor confere a responsável, o perfil ativo, a propriedade, o estado pendente e a ausência de uma execução iniciada. A seleção removida fica gravada para que reabrir o aplicativo não force o mesmo atendimento novamente. Uma solicitação de início atrasada exige selecionar explicitamente esse serviço outra vez.

## Depois de iniciar

O botão de saída passa a ser **Cancelar serviço**, substituindo Ajuda. Ele aparece na execução e na conferência. A navegação entre conferência e execução continua preservando o mesmo atendimento e seu contador.

Para cancelar, a pessoa confirma a intenção, informa a justificativa e confirma o cancelamento. O texto deve ter **5 a 1000 caracteres**, desconsiderando espaços no começo e no fim. A regra é validada na tela e no backend.

O cancelamento encerra aquela execução, registra responsável, instante e motivo e devolve a pessoa à fila. O tempo e as fotos anteriores permanecem no histórico. Ele não equivale a uma conclusão nem gera pagamento por serviço concluído. As regras existentes do quarto são preservadas: Limpeza interrompida mantém o quarto sujo; Arrumação não marca o PMS como limpo.

## Cancelamento de demanda direcionada

Quando a própria responsável cancela uma solicitação direcionada, é criado um aviso persistente para a gestão com o nome da pessoa, o serviço, o local e o motivo. O botão **Serviços cancelados** mostra a quantidade de decisões pendentes e abre uma janela; a lista não fica exposta no painel.

A gestão pode:

- **Redirecionar:** escolher uma pessoa autorizada e confirmar. É criado um novo atendimento pendente. Se ela estiver atendendo outro serviço, a demanda entra na fila dela. O registro cancelado continua no histórico.
- **Cancelar solicitação:** confirmar o encerramento sem criar outro atendimento. A justificativa anterior permanece registrada.

As permissões da propriedade e do tipo de funcionário continuam sendo exigidas. A criação do novo atendimento e a resolução do aviso acontecem na mesma transação, evitando duplicação em cliques repetidos ou decisões simultâneas. Se um quarto já tiver outro atendimento, o redirecionamento não o substitui.

Os avisos são entregues dentro do sistema por sua conexão de atualização. O redirecionamento usa o fluxo normal de aviso ao destinatário, conforme a conexão de WhatsApp existente. Não são inventados números de administradores nem realizados disparos reais durante os testes.
