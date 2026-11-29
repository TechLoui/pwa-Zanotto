# Monitoramento da integração Artax

**Integração Artax** é uma tela de consulta para administrador e gestor da
propriedade selecionada. Exibe configuração, integração habilitada, execução
automática, última tentativa de sincronização, métricas e registros técnicos.
Não contém credenciais, formulário de conexão, webhook ou botão de sincronizar.
As credenciais existentes e o motor de reservas permanecem preservados.

## O que o status comprova

- **Configurada:** há credenciais cadastradas no backend; não comprova resposta
  atual do PMS.
- **Habilitada:** a integração está ativa na configuração da propriedade.
- **Rotina automática:** considera também `JOBS_ENABLED`; com a rotina pausada,
  não há promessa de atualização a cada intervalo configurado.
- **Última tentativa:** `ultimoSyncEm` registra tanto sucesso quanto falha. Um
  erro é apresentado por mensagem local, sem expor o conteúdo remoto.

Abrir o painel não testa a conexão, não aciona jobs e não consulta o PMS. O
endpoint protegido `GET /api/integracoes/artax/monitoramento` lê a configuração
existente e os dados locais de monitoramento. As rotas antigas de configuração
e sincronização continuam no backend para compatibilidade, sem ação nesta tela.

## Métricas e registros

A telemetria mede somente o tráfego deste processo do backend PWA, separado por
propriedade. Não inclui chamadas dos motores, do painel Artax ou de outros
aplicativos, mesmo quando usam a mesma credencial. O orçamento de requisições
continua compartilhado por credencial no processo, com a política existente.

As métricas cobrem as últimas 24 faixas horárias disponíveis desde o início do
processo; a faixa atual é parcial. Cada tentativa HTTP efetivamente enviada é
contada, inclusive novas tentativas automáticas permitidas para GET. Sucessos,
falhas e respostas 429 são separados de cache, consultas simultâneas
reaproveitadas e bloqueios locais que não chegaram ao PMS. A latência considera
o transporte, sem o tempo de espera na fila; sem amostras, não há média medida.

Os últimos 50 registros da janela usam somente método, rota normalizada, resultado,
código HTTP e duração. Não armazenam query, corpo, headers, credenciais, respostas
remotas, identificação de reservas ou dados de hóspedes. Filtros de registros
trabalham sobre os dados já carregados.

Os contadores, faixas e registros ficam em memória e reiniciam a cada deploy ou
reinício do backend. A tela informa o início da observação. Não há preenchimento
retroativo nem gravações Firestore por requisição. Esse painel não substitui um
arquivo persistente de auditoria; os eventos financeiros continuam em sua
estrutura própria no Firestore.

## Atualização e conferência

O painel faz uma leitura inicial. **Atualizar painel** consulta novamente somente
o backend, com intervalo mínimo de três minutos entre atualizações manuais. Não
há consultas automáticas periódicas ao monitoramento. Em falha de atualização,
o último resultado é preservado com indicação de que está desatualizado.

Para conferir sem alterar a operação:

1. Abrir a tela e comparar integração configurada/habilitada com a rotina
   automática, que pode estar pausada.
2. Conferir o início da observação antes de interpretar os totais ou logs vazios.
3. Alternar filtros dos registros e confirmar que não geram novas requisições.
4. Atualizar o painel uma vez e conferir o contador no botão; isso não muda os
   quartos ou dispara sincronização Artax.
5. Para validar chamadas, falhas e economia por cache, usar os testes com
   transporte simulado. Não executar operações fictícias no PMS para preencher
   gráficos ou logs.
