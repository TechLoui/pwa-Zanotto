# Aceite de novas demandas durante execução

A gestão pode continuar criando e direcionando pedidos para a camareira ocupada. Eles permanecem pendentes, preservando o atendimento, o relógio, as fotos e o foco atuais.

Enquanto há uma Limpeza, Arrumação, pedido do hóspede ou demanda de área/avulsa em execução, a própria camareira não pode assumir ou selecionar outro atendimento. O bloqueio é transacional no backend, inclusive para dispositivos diferentes ou telas antigas. A requisição devolve 409 com `EXECUCAO_JA_EM_ANDAMENTO` e identifica o atendimento atual.

Retomar o mesmo atendimento continua permitido. Quando ele termina ou é cancelado com justificativa, os novos aceites voltam a ser permitidos. O limite anterior de uma execução simultânea permanece.

A proteção usa as leituras existentes do foco para quartos/demandas. Pedidos do hóspede também leem o mesmo registro de execução usado pelo início de serviço. O aceite não modifica o temporizador nem cancela qualquer trabalho.

Verificação: 326 testes unitários backend e 14 testes de integração com Auth/Firestore demonstrativos, incluindo quarto e demanda em execução, bloqueio de novos quartos/demandas/pedidos do hóspede, atribuição pela gestão durante a execução e desbloqueio após conclusão. Nenhum atendimento de produção foi alterado.

Alteração somente no backend: não exige novo upload na Hostinger. O pacote completo existente permanece válido.
