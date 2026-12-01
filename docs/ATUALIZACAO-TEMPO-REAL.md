# Atualização compartilhada da operação

O backend acompanha propriedades ativas com integração Artax habilitada. A sincronização operacional continua funcionando mesmo quando todos os aplicativos estão fechados. Ela é independente dos jobs gerais de check-out/sincronização completa e da presença do administrador.

## Artax para o sistema

Uma consulta lógica de governança por propriedade atende todos os dispositivos. O intervalo normal é de 30 segundos, com promessa compartilhada, bloqueio persistido e orçamento da credencial existente. A propriedade atual tem 26 unidades em duas páginas; são duas leituras para verificar a propriedade inteira. O limite é de três páginas por consulta, sem consultas individuais por quarto. Uma falha aplica espera de três minutos antes de tentar novamente.

O espelho usa apenas `GET /housekeeping`. Não abre ordens, não conclui serviços nem altera status no Artax. Unidades importadas com estado remoto `dirty`/`clean` atualizam a situação local para Sujo/Limpo. A alteração manual de Limpo para Sujo no calendário, inclusive reprovação de limpeza, passa pelo mesmo caminho; não depende de um check-out.

A ocupação usa um espelho separado e compartilhado de reservas. O estado Sujo não libera Limpeza numa suíte hospedada. A conferência de saída, a proteção contra dados vencidos e a prioridade da Arrumação estão descritas em [Ocupação e prioridade](OCUPACAO-E-PRIORIDADE.md).

Uma observação antiga não pode desfazer uma conclusão mais recente: a revisão local é capturada antes do HTTP e conferida na transação. A confirmação de um envio ao PMS grava também o instante da confirmação, descartando leituras iniciadas antes dela. Intenções pendentes de envio ao PMS continuam protegidas. Uma mudança nova no Artax pode aparecer mesmo durante um atendimento, sem alterar demanda, responsável, execução, contador, fotos ou fila. O vínculo dessa mudança com o serviço evita confundir um estado antigo com uma nova alteração externa. Unidades remotas desconhecidas não são cadastradas automaticamente por esse processo.

Somente a conclusão de **Limpeza** marca o quarto como Limpo. **Arrumação** e outros serviços preservam o estado do quarto no Artax; sua finalização não representa uma limpeza completa. Os serviços continuam sendo registrados no histórico e nas regras de produtividade correspondentes.

## Sistema para todos os painéis

O backend observa alterações de quartos, serviços abertos, demandas, pedidos dos hóspedes e próximas entradas. Um conjunto de observadores é compartilhado pela propriedade. Os clientes autenticados recebem somente uma revisão e os nomes das coleções alteradas por uma conexão SSE; dados operacionais continuam sendo consultados pelas APIs com as permissões de cada perfil.

Admin e equipe atualizam as telas abertas sem clicar em Atualizar. Eventos próximos são combinados para evitar consultas repetidas. Trocar de aba mantém uma única conexão global do aplicativo. Suspensão, perda de rede ou fechamento interrompem a conexão do dispositivo; a sincronização do backend continua. Na retomada, a sessão é validada e o estado atual é consultado.

A leitura da lista de quartos usa os espelhos persistidos, sem aguardar consultas Artax. Na volta de outro aplicativo, leituras interrompidas são descartadas e a tela anterior fica visível, com ações bloqueadas durante a conferência. Detalhes em [Retomada do PWA](RETOMADA-DO-PWA.md).

Formulários, câmera e atendimento em execução não são substituídos por um evento. A atualização da lista fica pendente até ser seguro aplicá-la. O botão de atualização manual mantém seu intervalo de três minutos; a entrega ao vivo não reinicia esse contador.

## Limites e publicação

Alterações internas são distribuídas após o registro no banco. Alterações externas no Artax dependem da consulta periódica: normalmente chegam em até cerca de 30 segundos mais o tempo da rede. Se o PMS estiver indisponível ou limitar requisições, o sistema preserva os dados existentes e respeita o intervalo de tentativa.

O backend deve permanecer em uma réplica, usando a branch `feat/casa-zanotto-php`. O frontend v50 precisa ser publicado na Hostinger para receber os eventos ao vivo; atualizar somente o backend não instala esse código nos navegadores. A autenticação, as chaves existentes e as regras que bloqueiam acesso direto do navegador ao Firestore são preservadas.
