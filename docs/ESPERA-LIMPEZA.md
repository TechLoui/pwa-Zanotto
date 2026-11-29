# Espera para limpeza e pós-checkout

O Início e a aba Quartos das camareiras agora priorizam os quartos aguardando serviço: os que têm maior tempo registrado aparecem primeiro. Empates usam o número/nome do quarto. Registros sem horário ficam depois dos horários conhecidos; em seguida aparecem outros serviços pendentes, execuções e quartos limpos. O Início resume seis quartos e a aba Quartos mostra a lista completa.

O filtro **Pós-checkout** reúne somente quartos com checkout identificado pela integração. Um estado `dirty` isolado não comprova a saída do hóspede. Admin e gestor também enxergam a referência e o tempo no mapa e na listagem de quartos.

## Referência do tempo

O campo `checkout` observado no Artax é uma data `YYYY-MM-DD`, sem um horário confiável de saída efetiva. O aplicativo registra a primeira identificação da pendência ou a solicitação correspondente. A interface informa **Desde a identificação** ou **Desde a solicitação**; não transforma a data prevista em um horário de checkout.

A marca pertence ao ciclo de limpeza. Sincronizar, assumir, reassociar, recarregar ou reabrir o aplicativo não reinicia o tempo registrado. Uma camareira que assumiu mas ainda não iniciou continua na espera. Ao iniciar, o quarto deixa a fila de espera; o contador de execução do serviço permanece separado. Encerrar o ciclo correto limpa sua marca, e um novo ciclo recebe uma nova referência.

Registros antigos sem evidência de horário mostram **Sem horário registrado**. Não são preenchidos com a criação do quarto, a última sincronização, o relógio do celular ou um horário retroativo inventado. Uma próxima observação real pode estabelecer uma referência de identificação, sem recuperar o tempo anterior desconhecido.

## Integração e custo

Não foram adicionadas chamadas ao Artax. Os dados de espera acompanham os GETs de quartos existentes; o texto da duração avança localmente por minuto usando o horário ancorado no servidor. A sincronização conserva o marco do ciclo e revalida a revisão capturada antes da observação remota, protegendo conclusões concorrentes.

**A sincronização automática Artax continua desativada (`JOBS_ENABLED=false`).** Esta entrega não alterou jobs nem chaves. Novas identificações dependem da sincronização manual; um webhook, caso esteja configurado, também pode alimentá-las. Consultar o mapa não aciona o Artax nem grava dados operacionais.

Na conferência somente de leitura desta entrega, a base do sistema tinha **26 quartos, 18 aguardando**, nenhum com horário de espera conhecido e nenhum classificado como pós-checkout confirmado. Esses números descrevem o snapshot local da integração, não uma nova consulta ao estado atual do PMS.

## Validação

| Conjunto | Resultado |
| --- | --- |
| Backend unitário completo | 165 aprovados; inclui 8 casos novos de espera |
| Novos cenários em emulador | 6 aprovados |
| Regressões de execução, primeiro aceite e outbox Artax em emulador | 27 aprovadas |
| Helper frontend de espera | 7 aprovados |
| Início e Quartos, filtros, duração, recarga e suspensão | 15 cenários aprovados no Chrome |
| Regressão de atendimento guiado | 11 cenários aprovados |

O navegador usou PHP/JavaScript reais com SDK e APIs simulados, inclusive relógio do dispositivo propositalmente incorreto. Foram verificadas larguras de 320, 390 e 1366 px, ordem da espera, checkout confirmado separado de dirty genérico, responsável preservado, lista completa, duração após recarga e descarte de resposta anterior à suspensão. As últimas três larguras também foram inspecionadas visualmente após o ajuste dos filtros.

Emuladores usaram `demo-camareira` e transportes externos bloqueados/falsos. A conferência real fez apenas autenticação e GETs da API. Nenhum status real de quarto, atendimento, foto ou pagamento foi alterado; não houve envio de WhatsApp nem chamada ao Artax nos testes.

O resultado de publicação, pacote e consultas está em [VALIDACAO-ESPERA-LIMPEZA-2026-11-29.json](VALIDACAO-ESPERA-LIMPEZA-2026-11-29.json). O pacote PHP v20 ainda precisa ser enviado à Hostinger.
