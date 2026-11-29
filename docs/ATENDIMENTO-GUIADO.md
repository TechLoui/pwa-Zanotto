# Atendimento guiado e retomada do serviço

Implementação e validação concluídas em 29/11/2026. Backend publicado no Railway e conferido por login e consultas reais. Frontend PHP v18 empacotado e auditado; ainda não enviado à Hostinger.

## Acesso e retomada

Depois de cada login manual bem-sucedido, o aplicativo pergunta se a pessoa deseja continuar conectada. **Sim** aplica a persistência local do Firebase Auth; **Não** mantém a persistência da sessão do navegador. Uma sessão restaurada respeita a escolha anterior e não repete a pergunta. Credenciais incorretas não abrem a escolha.

Se a página for recarregada antes da resposta, a pergunta continua pendente para a mesma identidade, após nova validação do perfil. O marcador desse fluxo contém somente o UID confirmado pelo Firebase, sem senha ou token. Falhas de persistência mantêm a escolha aberta para nova tentativa.

Quando a camareira já selecionou um atendimento, o aplicativo retoma esse trabalho após recarga, suspensão ou novo login. A validação inicial de `/auth/me` inclui `atendimentoAtual`, com os ponteiros `execucao` e `trabalho`. A retomada usa o estado do servidor; ela não altera responsável, horário, fotos, quarto ou integração.

## As três etapas

| Etapa | Ação e resultado |
| --- | --- |
| **Detalhes** | Mostra quarto ou área, serviço, orientações e tempo mínimo previsto. **Avançar** abre a etapa seguinte, sem iniciar o contador. |
| **Execução** | O botão **Iniciar** confirma o início no servidor. O contador usa o horário persistido; **Finalizar** libera a conferência depois do tempo mínimo. |
| **Conferência** | A responsável registra e confere as fotos e toca em **Finalizar serviço**. O servidor valida tempo e comprovação antes de concluir. |

Voltar da conferência à execução preserva o início e as fotos. A etapa exibida é lembrada por usuário, propriedade, tipo e identificador do serviço. O relógio depende de uma amostra válida do servidor; suspensão, perda de conexão ou dados ainda não confirmados bloqueiam ações até nova validação.

Enquanto há um trabalho selecionado, a navegação interna, a troca de propriedade e a saída da conta não retiram a camareira da tela de atendimento. Fechar o navegador ou perder a sessão não encerra o serviço. Ao retornar, o aplicativo valida o atendimento e retoma a etapa compatível com seu estado.

Depois da conclusão ou do cancelamento aprovado, o painel é liberado. Outras tarefas pendentes continuam na fila e precisam de seleção explícita; o aplicativo não inicia nem abre automaticamente o próximo atendimento.

## Fila, seleção e execução

A camareira pode receber e manter várias tarefas pendentes. Assumir uma tarefa reserva a responsabilidade, sem iniciar a execução. Uma seleção explícita escolhe o trabalho atual quando não há outro selecionado; novas atribuições da gestão entram na fila sem substituir esse foco.

O servidor permite somente **uma execução em andamento por camareira e propriedade**, compartilhada entre limpezas de quartos, atendimento do hóspede e demandas de áreas adicionais. Inícios concorrentes disputam o mesmo documento transacional. A tentativa de iniciar outro serviço recebe HTTP `409`, com `details.codigo = EXECUCAO_JA_EM_ANDAMENTO` e o ponteiro da execução que já está em andamento.

O documento `empresas/{empresaId}/execucoes_camareiras/{uid}` guarda a execução, sua revisão e o trabalho selecionado. Ele permanece sem ponteiros ativos depois de encerrar o trabalho selecionado, conservando revisão e horários para impedir a abertura automática da próxima tarefa pendente. A liberação confere tipo, identificador e revisão; terminar ou cancelar outra tarefa não solta a execução atual.

Na compatibilidade com dados anteriores, a leitura procura execuções reais antes de usar o foco gravado. Se o documento de controle ainda não existe, pode recuperar a execução em andamento ou a tarefa própria pendente mais antiga. Essa leitura não grava nem redistribui serviços. Se já houver duas execuções legadas, ambas são preservadas, uma é apresentada por vez e um novo início é recusado até a resolução das anteriores.

## Pedido do hóspede

Aceitar um pedido agendado mantém a primeira camareira responsável e não inicia o atendimento. Antes do horário permitido, a preparação é recusada e não seleciona um trabalho.

No horário permitido, `POST /servico-quarto/pedidos/:id/preparar` cria ou reutiliza uma limpeza **pendente** ligada ao pedido e seleciona os detalhes. O pedido continua `aceito`, o início permanece nulo e o estado de limpeza do quarto é preservado. A preparação não abre ordem nem altera status no PMS. As validações existentes de hospedagem continuam sendo leituras de verificação.

Ao tocar no botão **Iniciar** da etapa de execução, o endpoint normal da limpeza encaminha o pedido ao fluxo de atendimento do hóspede, preservando a verificação atual da hospedagem. A transação valida responsável, aceite, agendamento, validade, vínculo com o quarto e disponibilidade da camareira; então registra o início e muda o pedido para `em_atendimento`. O endpoint anterior `/servico-quarto/pedidos/:id/iniciar` permanece compatível, inclusive para um registro já preparado.

Uma limpeza pendente criada por esse vínculo mantém a responsável e o serviço do aceite original. Ela não pode ser repassada, devolvida à fila ou ter seu serviço trocado pelo fluxo genérico de atribuição; a liberação automática de pendentes na desativação também preserva esse vínculo. A gestão pode cancelar o atendimento. Cancelar uma preparação ainda não iniciada limpa os ponteiros correspondentes e mantém o estado anterior do quarto, sem gerar intenção de fechamento no PMS.

## Ajuda e análise da gestão

O botão **Ajuda**, identificado por `!`, permite solicitar cancelamento tanto antes do início quanto durante a execução. A responsável informa um motivo obrigatório, com espaços externos removidos e limite de 1.000 caracteres. O pedido enviado conserva o serviço ativo, sua responsável, o relógio e as fotos; não altera o quarto, não cancela no PMS e não envia WhatsApp.

O pedido fica em `pedidoCancelamento`, com motivo, autoria, horário e `status: pendente`. Repetir o envio enquanto há um pedido pendente é idempotente e conserva o motivo e horário originais. A interface evita envios duplicados e conserva o rascunho quando ocorre erro.

A gestão pode **aprovar**, usando o cancelamento existente, ou **recusar**. A aprovação encerra o serviço e marca o pedido como `aprovado`; a recusa marca `recusado` e mantém o atendimento sob a mesma responsabilidade. A responsável também pode continuar e finalizar normalmente: um pedido ainda pendente passa a `resolvido` na conclusão. Resumos compartilhados com outras camareiras não incluem o motivo do cancelamento.

## Contratos principais

| Endpoint | Contrato |
| --- | --- |
| `GET /auth/me` | Para camareira validada, acrescenta `atendimentoAtual: {execucao, trabalho}` ao perfil e empresa. |
| `GET /auth/execucao-ativa` | Retorna `{execucao, trabalho}`; cada ponteiro é `{tipo, id}` ou `null`. Leitura sem mutação do trabalho. |
| `POST /limpezas/assumir` | Recebe `{quartoId}`; aceita ou repete o próprio aceite e pode selecionar um pendente quando o foco está vazio. |
| `POST /demandas/:id/assumir` | Aceita ou repete o próprio aceite de uma demanda; segue a mesma regra de foco. |
| `POST /servico-quarto/pedidos/:id/preparar` | Retorna `{pedido, limpeza}` sem iniciar o serviço. |
| `POST /limpezas/:id/iniciar` e `POST /demandas/:id/iniciar` | Confirmam o início, fixam o tempo mínimo aplicado e disputam a exclusão de execução por camareira. |
| `POST /{limpezas\|demandas}/:id/solicitar-cancelamento` | Responsável envia `{motivo}`; retorna o registro atualizado, mantendo o status ativo. |
| `POST /{limpezas\|demandas}/:id/recusar-cancelamento` | Gestão recusa o pedido pendente; retorna o registro atualizado. |
| `POST /{limpezas\|demandas}/:id/cancelar` | Gestão cancela o serviço e aprova um pedido de cancelamento pendente, quando houver. |
| `POST /{limpezas\|demandas}/:id/concluir` | Conclui após as regras existentes de tempo e fotos; resolve um pedido de cancelamento ainda pendente. |

O campo `tempoMinimoMin` em registros pendentes é uma previsão da configuração atual, sem gravação no serviço. A listagem reutiliza a leitura por serviço ou área dentro da mesma resposta. Ao iniciar, o servidor fixa `tempoMinimoMinAplicado` e `conclusaoLiberadaEm`; alterações posteriores na configuração não mudam a execução. Preços, exigência de fotos e tempos configurados não foram redefinidos por esta entrega.

Login, logout comum e sincronização do Artax não cancelam, reassociam nem reiniciam trabalho. As proteções anteriores de revisão e outbox continuam preservando alterações locais mais recentes e novas limpezas do mesmo quarto. O índice composto aditivo para `demandas` por `status` e `camareiraId` está declarado em `firestore.indexes.json`; está criado no Firebase e foi conferido como READY, sem alteração dos índices existentes.

## Validação registrada

As contagens abaixo são evidências separadas. **Não há total global**: os 11 testes unitários de login fazem parte dos 151 unitários do backend, e os conjuntos de emulador e navegador compartilham fluxos e cenários.

| Conjunto | Resultado | Limite da evidência |
| --- | --- | --- |
| Backend unitário completo | 151 aprovados, 0 falhas | Inclui 11 testes de persistência/escolha de login. |
| Backend, rodada final com emuladores | 39 aprovados, 0 falhas | Execução ativa, primeiro aceite, serviço de quarto e duração; inclui a preparação do hóspede. |
| Backend, regressão anterior mais ampla | 101 aprovados, 0 falhas | Dez arquivos de teste; executada antes da última ponte de preparação do hóspede. Não se soma à rodada final. |
| Atendimento integrado no navegador | 11 aprovados, 0 falhas | PHP e módulos locais reais; SDK/API simulados. Larguras de 320, 390 e 1366 px. |
| Login no navegador | 7 aprovados, 0 falhas | Escolha, restauração, recarga e falhas de persistência com SDK/API interceptados. |
| Navegação | 33 aprovados, 0 falhas | Resultado da regressão informado pela coordenação, separado dos cenários integrados. |
| Layout e encaixe | 20 combinações aprovadas | Quatro viewports, cinco estados, sem rolagem no conteúdo normal de teste. |
| Câmera isolada | 6 aprovados, 0 falhas | Permissões, Blob, cancelamento, troca e cleanup; mídia sintética. |
| Câmera no Chrome | 1 aprovado | JPEG de 23.708 bytes, zero seletores de arquivo, tracks encerradas. |
| Login real pela interface | 2 aprovados | Admin com sessão e camareira com persistência; recarga preserva acesso sem repetir modal. |
| Módulo de etapas | 3 casos aprovados | Fixtures locais em 320, 390 e 1366 px; inclui preferência de movimento reduzido. |
| Módulo de Ajuda | 3 casos aprovados | Solicitação e análise local de limpeza/demanda em 320, 390 e 1366 px. |
| Contexto da API | 10 aprovados, 0 falhas | Isolamento de propriedade, renovação de token e âncora de tempo; execução local reconferida nesta documentação. |

A rodada final de emulador executou `execucao-ativa.e2e.test.js`, `primeiro-aceite.e2e.test.js`, `servico-quarto.e2e.test.js` e `tempo-servico.e2e.test.js` em `demo-camareira`, com Auth/Firestore locais e bloqueio ou substituição das integrações externas. As verificações de sintaxe e `git diff --check` também passaram no encerramento dessa rodada.

Os cenários integrados verificaram retomada após recarga e novo login, preservação do contador ao voltar, fila sem abertura automática, seleção pendente sem início, Ajuda sem interromper a execução, cancelamento aprovado, áreas adicionais, preparação do hóspede antes de iniciar e descarte de respostas anteriores à suspensão.

Os artefatos locais de navegador estão em `../tmp/active-work-qa/results.json`, `../tmp/stay-connected-results.json`, `../tmp/work-screen-qa/results.json` e `../tmp/work-help-qa/results.json`, considerando os caminhos a partir da raiz do projeto. Esses arquivos temporários podem não acompanhar o pacote de publicação. O registro estruturado desta entrega está em [VALIDACAO-ATENDIMENTO-GUIADO-2026-11-29.json](VALIDACAO-ATENDIMENTO-GUIADO-2026-11-29.json).

Nenhuma dessas verificações de QA realizou operação real no PMS, envio real de WhatsApp, gravação em Firebase de produção ou rotação de credenciais. As mutações listadas nos relatórios de navegador são requisições atendidas por fixtures. Pacote, índices e backend foram conferidos separadamente conforme abaixo. Os testes de escrita de negócio permanecem locais; a conferência real usou quatro logins Firebase Auth (duas chamadas diretas e dois pela interface), oito GETs do backend e nenhuma escrita operacional.

## Publicação e conferência final

- Backend Railway: **SUCCESS**, revisão `eddb37b2ca55f05995b3a365b3ccaabcee979c8f`, deployment `2bc41a1a-afd3-48ce-93d3-ae31610ef26e`.
- Login e consultas reais aprovados: admin e camareira, retomada após recarga, proteção de perfil (403) e falta de sessão (401). Nenhum serviço real foi iniciado ou alterado.
- Três índices declarados estão **READY**. O índice adicional de demandas é `CICAgOjXh4EJ`, campos `status` e `camareiraId`, escopo de coleção. Os índices de limpezas foram preservados. [Referência REST do Firebase](https://firebase.google.com/docs/firestore/reference/rest/v1/projects.databases.collectionGroups.indexes/create).
- Frontend: `pwa-frontend-hostinger-atendimento-v18.zip`, **122 arquivos**, 121 hashes de manifesto, 116 arquivos iguais à origem e nenhum arquivo privado.
- ZIP: **1915361 bytes**; SHA-256 `e4cd1b3a1c2ea90833e43e7eaba033d11c62b930f1b4e853ac5b645aae5d1b6f`.
- Destino: **app.grupozanotto.com.br**, Hostinger. **Nenhum upload à Hostinger foi realizado.** O pacote usa a API real e cache PWA `zanotto-static-v18`.
- Local: [abrir aplicativo](http://localhost:8080/login). Instruções de instalação em [FRONTEND-HOSTING.md](FRONTEND-HOSTING.md).

O topo destaca quarto/área e serviço com um único ícone contextual. As fontes e os controles foram ampliados; a câmera fica em um card central. Antes da primeira foto, tocar no card abre a captura ao vivo. Depois, o card compacto permite tirar outra. Não há seletor de arquivo nem galeria. Sem permissão, o aplicativo orienta como liberar a câmera; cancelar preserva o atendimento.

## Roteiro de conferência da operação

Use emuladores ou um atendimento de teste autorizado para ações de negócio. A rodada desta entrega não alterou os status reais dos quartos no Artax.

| Passo | Conferir |
| --- | --- |
| 1. Entrar | Após senha válida, escolher manter conectado. Recarregar deve preservar a escolha; um novo login manual deve perguntar novamente. |
| 2. Selecionar | Assumir um quarto ou área e abrir os detalhes. Nenhum contador deve iniciar sozinho. |
| 3. Iniciar | Avançar e tocar no círculo verde. O horário de início deve permanecer o mesmo após suspensão ou reabertura. |
| 4. Respeitar o mínimo | Finalizar fica bloqueado com o tempo restante; a borda amarela progride e fica verde ao cumprir o mínimo. |
| 5. Fotografar | Abrir a câmera pelo card, capturar e confirmar. Cancelar ou negar permissão não pode abrir a galeria nem perder a demanda. |
| 6. Voltar | Da conferência, voltar à execução deve preservar início, tempo e fotos. Reabrir no mesmo dispositivo deve retomar a etapa. |
| 7. Pedir ajuda | Solicitar cancelamento com motivo. O atendimento continua ativo até aprovação da gestão; recusa mantém a execução. |
| 8. Encerrar | Após tempo e fotos válidos, finalizar. O painel reaparece e a fila fica pendente para nova seleção; nunca iniciar duas execuções ao mesmo tempo. |

Ainda falta enviar o frontend à Hostinger e conferir HTTPS, instalação do PWA e câmera em celular físico. Integrações de escrita reais com Artax e disparos reais de WhatsApp não foram exercitados nesta rodada; seus estados de conexão e configuração permanecem os existentes.
