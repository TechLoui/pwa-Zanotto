# Painel operacional: Demandas e Histórico

A navegação comum tem **Demandas** (`/demandas`) e **Histórico** (`/historico`).
A Camareira Adm tem **Governança**, **Admin** (`/admin-operacional`) e **Histórico**.
O tipo de funcionário e a permissão concedida pela gestão definem esses acessos.
Não há atalhos duplicados no topo nem aba separada de Valores.

## Demandas

A lista reúne somente o trabalho em aberto, com filtros de tipo:

- Quartos sujos, assumidos ou em limpeza, com a responsabilidade visível.
- Pedidos de hóspedes liberados para aceite e os que a pessoa já assumiu.
- Demandas de áreas e tarefas avulsas direcionadas à pessoa ou disponíveis para
  o primeiro aceite do seu tipo de funcionário.

Quartos limpos sem serviço ativo e registros encerrados não entram nessa lista.
Somente o tipo Camareira recebe quartos e pedidos dos hóspedes. A gestão escolhe
entre direcionar áreas/avulsas e disponibilizar para uma equipe elegível.

O atendimento selecionado usa o fluxo existente de Detalhes, Execução e
Conferência na própria rota de Demandas. Iniciar começa o contador, o mínimo é
validado pelo servidor e a câmera faz a foto ao vivo. Ajuda permite cancelar
diretamente um atendimento próprio, com justificativa obrigatória no histórico.
Cada pessoa executa somente um trabalho por vez. Ao voltar ao app, a validação
retoma o atendimento salvo antes de liberar navegação ou novas ações.

Nos cards, rótulos e etiquetas usam pelo menos 13 px e observações usam 14 px,
com contraste reforçado. Em celulares estreitos, a etiqueta ocupa uma linha
própria para não comprimir o nome do quarto ou do local.

## Histórico

Reúne os quartos, pedidos de hóspedes, áreas e avulsas encerrados da própria
pessoa. O período se refere à solicitação, mantendo o critério das fontes
existentes. Detalhes mostram contexto, datas, duração, observações, evidências
disponíveis e remuneração registrada, sem uma página financeira separada.

Fotos são consultadas somente ao abrir um registro. Os avisos de cobertura
continuam visíveis quando a consulta estiver limitada; o painel não representa
um resultado parcial como se fosse completo. Baixas de pagamento e relatórios
gerenciais continuam no painel da gestão.

## Compatibilidade e requisições

O login operacional abre Demandas. Favoritos antigos de Início, Quartos e Serviço
de quarto levam a Demandas; Serviços e Financeiro levam a Histórico. Esses
redirecionamentos ocorrem antes dos controladores antigos carregarem os dados.

A lista usa os endpoints existentes de quartos, serviços abertos, demandas e
regras, respeitando o tipo de funcionário. O feed de pedidos é compartilhado com
os avisos existentes. Os filtros operam sobre os dados recebidos, sem novas
consultas. A atualização manual mantém o intervalo de três minutos. Não há
mudança nas chaves nem novas chamadas ao Artax por conta da navegação.

A interface usa `zanotto-static-v37`. Os PDFs da coleção v29 registram a versão
anterior da navegação operacional; para a estrutura atual de duas abas, este
documento é a referência de implementação.

As [rotinas e regras atuais da governança](ROTINAS-E-GOVERNANCA.md) detalham a
recorrência automática, a fila compartilhada, o perfil Camareira Adm e a ordem
por próximo check-in confirmado. A aba Quartos da gestão mantém ordem numérica.

## Solicitação direta pela gestão

Em Início e Quartos, Solicitar serviço permite escolher a camareira no mesmo
modal. A lista mostra disponibilidade confirmada pelo backend: check verde
quando não há execução, ícone de limpeza quando está atendendo, local atual e
quantidade de serviços na fila. Uma pessoa ocupada pode receber a solicitação;
o serviço fica pendente na fila dela e não inicia automaticamente.

Sem selecionar uma pessoa, a opção Disponível para a equipe mantém o primeiro
aceite. Só aparecem camareiras ativas da propriedade. A criação valida novamente
o perfil e a propriedade; repetir um pedido de quarto já aberto não troca sua
responsável. Disponibilidade é consultada ao abrir o modal e reaproveitada por
até um minuto, sem chamadas ao Artax.
