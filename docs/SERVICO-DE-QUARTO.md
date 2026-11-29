# Serviço de quarto

A aba **Serviço de quarto** reúne os pedidos dos hóspedes. A gestão encontra
Pedidos, QR dos quartos e Configuração; a camareira encontra a fila para aceitar
e os próprios atendimentos. Os QR Codes deixam a tela Quartos e os atalhos do
Início, mas os tokens existentes e os endereços `/q/{token}` são preservados.
Visualizar ou imprimir o QR existente não cria outro token.

## Liberação dos serviços e agenda

Em **Configurações → Catálogo de serviços**, o cadastro/edição pergunta
**Disponível para hóspedes?**. A opção começa desligada e aparece na revisão.
Somente serviços ativos com `liberadoHospede: true` são oferecidos ao hóspede
validado. O preço da execução continua restrito à equipe e é fixado no pedido.

Em **Serviço de quarto → Configuração**, a gestão habilita as solicitações,
escolhe o dado de confirmação e define a agenda. Os padrões iniciais, editáveis,
são atendimento diário das 08h às 17h (último horário anterior às 17h), intervalos
de 30 minutos, antecedência mínima de 30 minutos, até sete dias à frente e
liberação do aceite e lembrete 15 minutos antes. Os horários são de Brasília, mesmo quando o navegador
está em outro fuso. O backend confere a agenda e o período da hospedagem.

## Confirmação da hospedagem

O QR identifica o quarto; ele não autoriza o pedido sozinho. Ao abrir a página,
o hóspede confirma **telefone completo ou e-mail do titular da reserva**, conforme
a configuração da propriedade. As duas opções foram verificadas no retorno da
API Artax atual. Esse acesso não retorna CPF; por isso não há uma validação de
CPF anunciada ou baseada apenas nos dígitos do documento.

O servidor exige reserva hospedada (`status = 3`), datas atuais e confirmação de
que `rooms[].unit_id` inclui o identificador Artax daquele quarto. A confirmação
usa os dados do titular; o telefone ou e-mail de um acompanhante não concede
acesso por conta própria. Não são enviados ao navegador os valores esperados,
documentos, detalhes da reserva ou outros quartos.

Listagens e detalhes são reaproveitados por até 30 segundos no processo, além
do cache curto do cliente Artax. A observação pode ter até aproximadamente
40 segundos de atraso; não é uma confirmação instantânea de checkout ou mudança
de quarto. O cliente mantém o orçamento existente por credencial e limita os
detalhes consultados. Tentativas com dados que não correspondem ao titular não
disparam buscas de detalhes de todas as reservas.

As datas recebidas não informam um horário efetivo de checkout. No dia da saída,
o status hospedado continua sendo exigido; o início do dia seguinte é somente
um limite técnico de validade. Não se presume um horário operacional de saída.

O acesso do hóspede dura até 15 minutos e fica apenas na memória da página. A
chave é armazenada no servidor somente como hash. Ao recarregar, abrir novamente
ou expirar, a página pede a confirmação outra vez. Criar um pedido e iniciar
o atendimento revalidam o vínculo com a hospedagem atual.

## Pedido, aceite e execução

1. O hóspede validado escolhe um serviço liberado, dia, horário e observação.
   Pedidos repetidos com a mesma chave não criam duplicatas. Há até três pedidos
   em aberto por quarto e somente um em cada horário.
2. A solicitação entra como **Aguardando aceite** e a gestão já acompanha o
   agendamento. Ela só aparece para a camareira quando entra na janela de aceite
   configurada (padrão: 15 minutos antes). Uma camareira ativa e em turno pode
   aceitar; a transação garante uma única responsável. Outra tentativa recebe
   conflito. Repetir o aceite da mesma responsável é idempotente.
3. Agendar e aceitar não marcam o quarto sujo, criam ordem Artax ou alteram o
   rodízio das limpezas internas. O atendimento fica reservado para quem aceitou.
4. A partir do horário agendado, a responsável pode iniciar. O servidor revalida
   hospedagem, turno, responsável e disponibilidade do quarto. Nesse momento
   cria uma execução vinculada, com o valor histórico do pedido, e integra a
   governança Artax pelo fluxo existente.
5. Fotos, conclusão, relatórios e Financeiro seguem o fluxo das execuções.
   Concluir/cancelar a execução atualiza também o pedido vinculado. A falta do
   Storage foi resolvida: o envio real e a conclusão pela camareira passaram em
   propriedade temporária sem Artax. O ciclo com hospedagem e quarto reais ainda
   exige homologação operacional; [evidência](VALIDACAO-FOTOS-STORAGE-2026-11-29.json).

## Lembretes

A rotina de lembretes roda aproximadamente a cada minuto e não consulta a Artax.
Ela é independente de `JOBS_ENABLED`, que continua controlando a sincronização
PMS. `SERVICO_QUARTO_JOBS_ENABLED=false` desliga somente essa rotina.

Antes da tentativa de envio, o aviso fica registrado no pedido para aparecer no
painel da responsável, com quarto, serviço, horário e observação. O WhatsApp usa
a conexão da propriedade e somente o telefone da camareira responsável ativa.
Não há envio para hóspede ou para toda a equipe.

O envio exige WhatsApp pareado e notificações habilitadas. Falha ou ausência de
confirmação não é apresentada como entrega. Há uma única tentativa automática,
protegida por lease persistida: após reinício com resultado desconhecido, não se
repete o envio, evitando duplicação. O lembrete do painel permanece disponível.
Um processamento que só ocorra depois do horário não envia um aviso atrasado
pelo WhatsApp. Pedidos expirados/cancelados/iniciados deixam de gerar lembretes.

## Conferência sem alterar a operação

Usar o [guia de testes](GUIA-DE-TESTES.md). Concorrência, dados inválidos,
agendamento, fotos e notificações devem ser testados com emuladores/transporte
falso. Não criar pedidos reais, iniciar atendimentos ou marcar quartos apenas
para preencher a tela. A rota antiga de pedido anônimo imediato retorna 410;
não permanece um caminho sem confirmação da hospedagem.
