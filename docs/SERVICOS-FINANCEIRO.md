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

Cada serviço possui nome, descrição, valor padrão e valores opcionais por
categoria de quarto. Uma categoria substitui o valor padrão apenas desse serviço.
Desativar impede novas solicitações pela gestão ou QR, preservando o histórico.
O serviço padrão continua atendendo entradas automáticas de checkout/Artax para
não descartar eventos operacionais existentes.

Ao solicitar um serviço, o sistema registra seu identificador, nome e preço
aplicado. Editar o catálogo não muda registros anteriores. Registros antigos sem
tipo explícito continuam identificados como Limpeza, preservando os valores.
Quartos, solicitação por QR, tarefas da equipe e histórico mostram o serviço.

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

## Financeiro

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
