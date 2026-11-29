# Gestão de serviços e financeiro

## Serviços

O acesso **Serviços** fica em Gestão da casa no desktop e no menu **Mais** no
celular. Administrador e gestor podem cadastrar, editar, ativar e desativar
serviços da propriedade selecionada.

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

## Financeiro

**Financeiro** reúne totais, valores por camareira, lançamentos, pagamentos e
histórico de alterações. O período usa a data de conclusão tanto na lista quanto
nos totais, inclusive quando a solicitação foi aberta antes desse período.

É possível filtrar por camareira, serviço e situação de pagamento, selecionar
até 200 serviços concluídos, registrar pagamento e reverter um registro. A ação
é atômica, não repete eventos quando o estado já corresponde ao solicitado e
mantém autor e data no histórico. Isso registra um pagamento na operação; não
efetua transferência bancária.

A opção **Ver histórico** apresenta registros e reversões. Os nomes dos
responsáveis são resolvidos pelas contas disponíveis; contas removidas aparecem
como Conta anterior. Os preços são gerenciados em Serviços, separados da gestão
dos pagamentos.

## Validação

Os testes usam propriedades isoladas nos emuladores ou respostas em memória.
Incluem Limpeza/Arrumação, preço histórico, categoria específica, inativação,
seleção por QR, pagamento/reversão, limite de seleção e permissões. Não alteram
status reais Artax nem pagamentos da Casa Zanotto.
