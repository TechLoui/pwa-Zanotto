# Gestão de serviços e financeiro

## Catálogo de serviços

O cadastro fica em **Configurações → Catálogo de serviços**, no endereço
`/configuracoes/servicos`. Administrador e gestor podem cadastrar, editar,
ativar e desativar serviços da propriedade selecionada.

**Novo serviço** e **Configurar serviço** abrem um modal guiado: Serviço → Valores
→ Revisão. O cadastro permanece fechado até o clique. **Valores do serviço** reúne
preço padrão e valores por categoria; Voltar preserva os campos e o envio ocorre
somente na revisão. Não existe edição de preços na tela Financeiro.

Limpeza e Arrumação aparecem inicialmente. Consultar esses padrões não grava
documentos nem cria propriedades de demonstração. Limpeza mantém os preços da
configuração financeira anterior; Arrumação começa sem preço definido pelo
cliente (valor zero), até a gestão configurar sua tabela.

Cada serviço possui nome e descrição. No modo Valor padrão, possui um valor
base e valores opcionais por categoria de quarto; a categoria substitui o
padrão somente nesse serviço. No modo Por tipo de suíte, usa as quatro tarifas
da tabela por família descrita abaixo.
Desativar impede novas solicitações pela gestão ou QR, preservando o histórico.
O serviço padrão continua atendendo entradas automáticas de checkout/Artax para
não descartar eventos operacionais existentes.

Ao solicitar um serviço, o sistema registra seu identificador, nome e preço
aplicado. Editar o catálogo não muda registros anteriores. Registros antigos sem
tipo explícito continuam identificados como Limpeza, preservando os valores.
Quartos, solicitação por QR, tarefas da equipe e histórico mostram o serviço.

## Produtividade por tipo de suíte

A Casa usa **Por tipo de suíte** para remunerar a equipe em Limpeza e Arrumação,
conforme a tabela fornecida pelo usuário. Não é uma cobrança ao hóspede.

| Acomodação | Limpeza no check-out | Arrumação durante a estadia |
|---|---:|---:|
| Suítes Standard e Gold | R$ 6,00 | R$ 3,00 |
| Suítes Gold Master | R$ 9,00 | R$ 4,50 |
| Suíte Presidencial | R$ 12,00 | R$ 6,00 |
| Bangalô Colonial | R$ 18,00 | R$ 9,00 |

A leitura das 26 acomodações encontrou 21 Standard/Gold, três Gold Master, uma
Presidencial e um Bangalô, distribuídos em oito categorias Artax. O cálculo usa
o nome da família antes do primeiro `|`; ocupação (casal/triplo/quádruplo),
acentuação e maiúsculas não alteram a tarifa. Gold Master é uma família distinta
de Gold. Uma categoria preenchida mas desconhecida não é substituída pelo nome
do quarto nem pelo valor padrão: a abertura deve ser conferida antes de seguir.

No catálogo, **Configurar serviço → Remuneração** permite escolher entre Por
tipo de suíte e Valor padrão. O primeiro modo exige as quatro tarifas e mostra
a tabela diretamente no card. Valor padrão conserva o cálculo anterior e os
valores por categoria específica, para serviços e propriedades que usam essa
configuração. Não há aplicação automática da tabela da Casa a outras propriedades.

O valor continua fixado na solicitação/aceite inicial ou no agendamento do
hóspede; editar a tabela não recalcula execuções ou pagamentos já registrados.
O mínimo de cinco minutos e as permissões do hóspede são configurações separadas.
O texto recebido menciona área de lazer, mas não fornece tarifa: nenhum valor
para esse serviço foi inventado ou cadastrado.

Na API, o modo optativo é `precificacao: "tipo_suite"`, com as quatro chaves
`standard_gold`, `gold_master`, `presidencial` e `bangalo_colonial` em
`valoresPorSuite`. O modo anterior é `padrao` (também usado quando o campo não
existe). A edição parcial valida o registro após mesclar os campos e rejeita
uma tabela incompleta. As tabelas legadas ficam preservadas ao alternar o modo.

## Tempo mínimo e contador

Cada serviço possui Tempo mínimo para concluir, em minutos (inteiro de 0 a 1440).
Novos cadastros começam com cinco minutos; zero permite desativar explicitamente
o mínimo. Para a Casa, Limpeza e Arrumação foram definidas pelo usuário em cinco.

Ao iniciar, a execução fixa o mínimo vigente e o prazo de liberação junto do
horário persistido. O contador HH:mm:ss usa esse horário e a referência do servidor;
não depende de uma aba ficar aberta. Finalizar exige o prazo cumprido e as fotos
necessárias. Não é possível concluir uma pendente sem iniciar ou alterar o prazo
pelo payload. Alterações no catálogo valem para novos inícios, preservando os ativos.

A sessão Firebase permanece no aparelho após o primeiro login. Ao reabrir ou
voltar da suspensão, o app confirma a sessão e recarrega os serviços. Indisponibilidade
temporária mantém a sessão salva e bloqueia a finalização até sincronizar. O
histórico mostra a duração baseada em início/fim persistidos. Registros legados
sem início válido indicam horário indisponível, em vez de inventar uma duração.

## Acompanhamento e relatórios

**Serviços**, na navegação principal (`/servicos`), reúne o acompanhamento das
execuções, filtros, gráficos e relatórios operacionais. O endereço anterior
`/limpezas` redireciona para essa tela e preserva os filtros do link.
Pagamentos são gerenciados no Financeiro.

**Configurações → Conferência dos serviços** define o mínimo de fotos para
concluir qualquer Limpeza ou Arrumação da propriedade. A mesma regra vale para
todos os quartos. Os quartos são importados da Artax; a tela Quartos não possui
cadastro manual e usa cards de situação combinados com busca local.

## Recebimentos da camareira

A aba **Valores** abre **Meus recebimentos**. A camareira consulta somente os
próprios serviços concluídos, com cards **A receber** e **Recebido**, valor do
serviço, quarto, conclusão e data do pagamento registrado pela gestão. A carga
inicial inclui todo o período para não esconder pendências antigas. Há filtros
por mês, sete dias e datas escolhidas em modal; o período usa a conclusão do
serviço, não a data do pagamento.

Trocar A receber/Recebido/Ver todos filtra a lista localmente. Uma única consulta
traz os lançamentos e os totais completos do período. A lista tem limite de 1000
registros e avisa quando foi reduzida; os saldos continuam incluindo todo o
período. Registros sem valor confirmado são sinalizados e não entram nos valores.

O backend fixa a camareira pelo usuário autenticado, mesmo que alguém altere o
filtro de pessoa ou tente trocar de propriedade. A resposta pessoal não inclui
fotos, dados do hóspede nem autor/auditoria interna dos pagamentos. A camareira
não registra nem reverte pagamentos e não altera preços. Falha na consulta
oculta saldos anteriores e oferece nova tentativa; ao retomar o app, sincroniza.

No Início, os cards financeiros são um recorte identificado como **Serviços
concluídos neste mês**. A aba Valores reúne a consulta completa. O Histórico da
camareira apresenta seus próprios atendimentos em cards, filtros locais de
situação/tipo, horários, duração e fotos; os filtros de período do Histórico
consideram a data da solicitação, indicada na tela.

## Financeiro da gestão

**Financeiro** reúne totais, valores por camareira, lançamentos, pagamentos e
histórico de alterações. O período usa a data de conclusão tanto na lista quanto
nos totais, inclusive quando a solicitação foi aberta antes desse período.

Os cards **A pagar**, **Pagos** e **Todos · Total** exibem a visão geral e mudam
a lista de registros. **Visão por camareira** permanece visível, com os valores
pagos e pendentes de cada integrante. A lista começa em A pagar; Pagos · Histórico
mostra os serviços com pagamento registrado. O histórico detalhado de registros
e reversões abre no próprio Financeiro pelo botão Ver histórico.

Uma consulta de lançamentos atende cada carga de período. Camareira, tipo e
visualização filtram os dados localmente. Totais e agrupamentos usam os mesmos
registros e somam centavos inteiros a partir do valor final histórico. Zero é
válido; um registro sem valor confirmado é sinalizado e não entra nos totais
nem na seleção de pagamentos. Alterar o período bloqueia as ações até aplicar.

É possível filtrar por camareira, serviço e situação de pagamento, selecionar
até 200 serviços concluídos, registrar pagamento e reverter um registro. A ação
é atômica, não repete eventos quando o estado já corresponde ao solicitado e
mantém autor e data no histórico. Isso registra um pagamento na operação; não
efetua transferência bancária.

A opção **Ver histórico** apresenta registros e reversões. Os nomes dos
responsáveis são resolvidos pelas contas disponíveis; contas removidas aparecem
como Conta anterior. Os preços são gerenciados em Configurações → Catálogo de
serviços, separados da gestão dos pagamentos.

## Validação

Os testes usam propriedades isoladas nos emuladores ou respostas em memória.
Incluem Limpeza/Arrumação, preço histórico, categoria específica, inativação,
seleção por QR, pagamento/reversão, limite de seleção e permissões. Não alteram
status reais Artax nem pagamentos da Casa Zanotto.
