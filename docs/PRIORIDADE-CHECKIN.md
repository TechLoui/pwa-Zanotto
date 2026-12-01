# Prioridade de atendimento por check-in

A fila de Governança prioriza os quartos com a próxima entrada confirmada mais próxima. Uma atribuição pendente para a própria camareira não passa à frente de outro quarto com entrada anterior. Pedidos dos hóspedes continuam destacados; um atendimento em execução continua sendo retomado pelo fluxo existente.

Para quartos com a mesma data, o desempate considera a espera pela limpeza e depois o número. Sem uma próxima entrada válida, a fila mantém o trabalho pessoal e a ordem de espera existente. A tela administrativa de Quartos mantém a ordem numérica.

O Artax fornece a data da entrada, sem um horário confirmado. O sistema usa o dia de Brasília e não inventa horas. Dados vencidos, reservas canceladas e correspondências ambíguas de quartos não recebem prioridade fictícia.

## Atualização das próximas entradas

O backend mantém um único snapshot de próximas entradas por propriedade, mesmo com os painéis fechados. Quando necessário, renova somente essa informação a partir da lista de reservas confirmadas, com no máximo três páginas e usando o orçamento compartilhado da credencial Artax. A abertura do mapa reutiliza esse snapshot e pode participar do mesmo trabalho em andamento.

O intervalo de atualização é de 15 minutos, compartilhado entre os usuários. Consultas simultâneas reutilizam o mesmo trabalho. Uma tentativa com falha respeita pelo menos três minutos de espera antes de tentar novamente; o controle da tentativa fica registrado no snapshot para sobreviver a reinícios.

Essa atualização das próximas entradas não executa a sincronização completa, não habilita os jobs gerais e não altera status dos quartos, limpezas, reservas ou credenciais. Persiste somente datas e metadados de atualização em `config/proximos_checkins`; não persiste nomes de hóspedes, CPF ou identificadores das reservas. O espelho de status e a entrega ao vivo dos painéis são descritos em [ATUALIZACAO-TEMPO-REAL.md](ATUALIZACAO-TEMPO-REAL.md).

## Publicação

O backend deve incluir o atualizador limitado. O frontend deve incluir os comparadores atualizados e o cache `zanotto-static-v50`. O pacote PHP continua sendo publicado diretamente na `public_html` do subdomínio. O login e a preferência de manter conectado permanecem com o comportamento anterior.
