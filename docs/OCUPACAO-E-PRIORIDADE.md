# Ocupação e prioridade das demandas

O estado **Sujo** do Artax não significa que a suíte esteja desocupada. O PMS também pode marcar esse estado no check-in. A liberação da Limpeza considera a ocupação separadamente.

## O que a equipe recebe

- **Limpeza:** somente suíte livre, com ocupação confirmada pelo servidor. Os próximos check-ins continuam organizando a prioridade entre essas limpezas.
- **Arrumação:** depende de uma solicitação explícita da recepção ou de um pedido válido do hóspede pelo QR. O sistema não cria Arrumação automaticamente para suítes ocupadas.
- **Arrumação solicitada pela recepção:** aparece antes das limpezas, independentemente da data do próximo check-in. A orientação da recepção aparece antes de assumir.
- **Pedido do hóspede:** preserva a confirmação da hospedagem, o agendamento e a janela de aceite configurada.

O cartão identifica o serviço com ícone, nome em destaque e ação específica. Os dados de ocupação não alteram responsáveis, fotos, duração ou registros anteriores. Um atendimento já em execução continua disponível para retomada e encerramento.

## Como a ocupação é conferida

O backend consulta a lista completa de reservas hospedadas (`status = 3`), com paginação limitada a três páginas de 100 registros. Uma hospedagem do dia de saída continua ocupada até haver confirmação da saída no PMS. A data prevista, sozinha, não libera a suíte.

A base Artax também contém registros antigos com status hospedado. Para esses casos, o servidor procura uma prova positiva de uma hospedagem posterior já encerrada (`status = 4`) na mesma suíte. Só considera superado um registro vencido quando a hospedagem posterior começou na data de saída antiga ou depois e sua saída já ocorreu. Essa prova não remove uma hospedagem atual nem uma saída prevista para hoje. As consultas ao histórico são limitadas a três páginas e param quando os casos antigos estão confirmados; a ausência numa página parcial nunca comprova uma saída.

A associação usa o identificador da unidade ou seu nome completo e único. São aceitas diferenças de caixa e espaços junto ao número entre parênteses. Categorias parecidas, números contidos em outros nomes e nomes ambíguos não são usados para adivinhar a unidade.

## Atualização e proteção

A consulta é compartilhada por propriedade e continua funcionando com os painéis fechados, normalmente a cada 30 segundos. Os dispositivos recebem a invalidação pelo canal de eventos e reutilizam o mesmo espelho. Não há uma consulta Artax por quarto ou por camareira.

O espelho de ocupação é válido por até 90 segundos desde o início da observação, dentro do mesmo dia em Brasília. Consulta incompleta, falha, integração desativada, credencial alterada ou dados vencidos impedem novas solicitações, aceites e inícios de Limpeza em quartos importados. Essa validação também existe nas transações do backend e protege versões anteriores do aplicativo.

Uma Limpeza pendente que deixe de ser elegível permanece registrada, mas não prende a pessoa como atendimento selecionado. Uma execução já iniciada é preservada. A conclusão de Limpeza continua marcando o quarto como limpo; Arrumação mantém o estado do PMS.

O documento compartilhado guarda somente estados e datas por quarto, além dos metadados técnicos de atualização. Não guarda nomes, documentos, contatos ou identificadores de reservas dos hóspedes.
