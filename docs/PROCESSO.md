# Processo da operação — Casa Zanotto

A camareira entra, vê os quartos da propriedade e assume o que vai limpar.
Não há início/fim de turno nem rodízio. A primeira que assume a demanda fica
responsável; a atribuição é confirmada no servidor para impedir duas responsáveis.

## Acesso e preparação

O login geral direciona cada perfil. A gestão cadastra a equipe, configura
Limpeza/Arrumação, valores, mínimo de fotos e a disponibilidade para hóspedes.
Os quartos vêm do Artax; não existe cadastro manual na interface. Logo e cores
ficam no perfil da propriedade. Sem logo, o sistema utiliza o laranja padrão.

As abas abrem diretamente nos controles e no conteúdo, sem o bloco de
apresentação com chamada, título grande e descrição. A identificação da aba
continua no menu/cabeçalho e os botões necessários ficam em uma barra compacta.

## Mapa de quartos da camareira

A camareira pode consultar todos os quartos da própria propriedade e filtrar por
situação. O mapa mostra a responsável e distingue uma demanda assumida, ainda
não iniciada, de uma limpeza em andamento.

| Situação | O que aparece | Ação da camareira |
|---|---|---|
| Sujo e disponível | Sem responsável | Assumir |
| Sujo e assumido | Nome da responsável; aguardando início | Somente a responsável pode iniciar |
| Limpando | Amarelo e nome da responsável | A responsável acessa a execução; as demais acompanham o estado |
| Limpo | Verde | Consulta; novas demandas são abertas pela gestão ou pelo fluxo do hóspede |

O estado físico continua sendo Limpo (verde), Sujo (vermelho) ou Limpando
(amarelo). A reserva da demanda aparece separadamente. Assumir mantém o quarto
sujo; somente iniciar muda para Limpando.

## Assumir e executar

1. A camareira escolhe um quarto sujo disponível e toca em Assumir.
2. Se já houver uma demanda pendente sem responsável, assume essa demanda,
   preservando o serviço e o preço. Se não houver demanda, um quarto sujo pode
   gerar sua Limpeza no mesmo ato de assumir.
3. A primeira confirmação no servidor vence. Outra tentativa informa o conflito
   e atualiza o nome da responsável. Repetir a própria ação não duplica o serviço.
4. A responsável toca em Iniciar. Não existe exigência de ponto ou turno. Nesse
   momento o backend salva o início e o tempo mínimo do serviço para essa execução.
5. Tira as fotos pela câmera, confere a prévia e envia. O carimbo identifica
   propriedade, quarto, data e hora. O envio é privado e reduzido no navegador.
6. A finalização exige o tempo mínimo do serviço e as fotos configuradas. A execução é
   concluída, o quarto fica limpo e o backend sincroniza a governança Artax.
7. A foto fica disponível no histórico, sem edição depois da conclusão. O valor
   registrado na demanda entra no Financeiro como a pagar para a responsável.

O contador mostra horas, minutos e segundos a partir do início salvo no servidor.
Fechar o app ou suspender a tela não pausa nem zera o tempo. Ao retornar, o app
retoma a sessão salva naquele aparelho e sincroniza os serviços antes de liberar
ações. Falhas temporárias de conexão não encerram a sessão. Sair encerra o acesso.

O mínimo fica em Configurações → Catálogo de serviços. Limpeza e Arrumação usam
cinco minutos, conforme solicitado. A regra é fixada ao iniciar; mudar o catálogo
não altera execuções já iniciadas. Todas as conclusões exigem início válido e o
prazo cumprido, inclusive pela API. O contador não grava nem consulta a cada segundo.

Assumir um quarto não chama o Artax. Uma demanda criada nesse ato só abre a
integração de governança ao iniciar. Pedidos internos já abertos pela gestão ou
pela sincronização mantêm o comportamento de integração da abertura, mas ficam
sem responsável até serem assumidos. Nenhuma atribuição usa rodízio.

A gestão acompanha todas as demandas e pode corrigir uma atribuição pendente.
A desativação de uma camareira devolve as pendentes para ficarem disponíveis,
sem escolher automaticamente outra pessoa. A execução já iniciada exige gestão
operacional; não há transferência automática para outra camareira.

## Serviço de quarto solicitado pelo hóspede

1. A gestão imprime o QR exclusivo na aba Serviço de quarto; abrir/imprimir não
   regenera o código. Configura agenda, dado de confirmação e liberação dos serviços.
2. O hóspede confirma telefone ou e-mail do titular. O backend confere a
   hospedagem atual e a unidade. A API disponível não fornece CPF.
3. Escolhe serviço liberado, dia, horário e observação. A gestão vê o agendamento.
4. O pedido aparece para as camareiras somente na antecedência configurada,
   padrão 15 minutos. A primeira camareira ativa que aceitar fica responsável,
   sem exigir turno. Antes dessa janela, o servidor também recusa o aceite.
5. O lembrete fica no painel e tenta o WhatsApp da responsável quando pareado e
   habilitado. Iniciar é permitido a partir do horário solicitado.
6. Execução, fotos, conclusão, histórico e financeiro seguem as mesmas regras.

Agendar e aceitar não mudam o quarto nem abrem ordem Artax. O início cria a
execução vinculada e integra a governança. Pedidos de hóspedes não se transformam
em distribuição automática da equipe.

## Gestão, relatórios e pagamentos

O painel da camareira tem Início, Quartos, Histórico e Valores na navegação
inferior. Mais abre os pedidos dos hóspedes e os dados da conta. No Início,
os serviços já assumidos aparecem antes dos próximos quartos disponíveis, com
etapas Iniciar → Fotografar → Finalizar, contador, fotos e ação seguinte.
Cada card destaca o nome do serviço (Limpeza, Arrumação ou outro cuidado) em
primeiro plano, com ícone próprio; o quarto aparece identificado logo abaixo.
Quartos mantém o mapa completo; o Início mostra até seis por filtro como atalho.

Em Valores, cada camareira vê **A receber** e **Recebido** dos próprios serviços.
O período inicial inclui pendências antigas; filtros de datas usam a conclusão.
Os cards mensais do Início são identificados como um recorte do mês. Pagamentos
são apenas consultados pela camareira; registro/reversão ficam com a gestão.

Início/Quartos permitem acompanhar estados e responsáveis. Serviços reúne
período, camareira, tipo, situação, gráficos, CSV e impressão. Relatórios acima de
1000 registros indicam resultado parcial; reduzir o período para conferir tudo.

Financeiro reúne valores pendentes/pagos por camareira, lançamentos, registro e
reversão de pagamento com histórico de autor/data. A plataforma registra o que
foi pago; não efetua transferência bancária. Preços ficam no catálogo, e uma
mudança de tabela não reescreve o valor histórico das demandas existentes.

Na Casa, a produtividade de Limpeza/Arrumação usa o tipo da suíte: Standard e
Gold R$ 6/R$ 3; Gold Master R$ 9/R$ 4,50; Presidencial R$ 12/R$ 6;
Bangalô Colonial R$ 18/R$ 9. A ocupação da suíte não muda a tarifa. O valor é
fixado ao abrir o registro e depois aparece em Valores da responsável quando
concluído. Alterar preços não modifica atendimentos já registrados.

## Integrações e instalação

A tela Artax é de monitoramento: status, logs e métricas, sem editor de chaves
ou botão de sincronização. O backend reutiliza as credenciais existentes e
controla cache, fila e orçamento de requisições do PWA. Não exige webhook.
A rotina periódica, quando habilitada, consulta o PMS a cada cinco minutos.

WhatsApp é conectado pelo QR do disparador próprio. Fotos usam Firebase Storage
privado e URLs temporárias. A instalação do PWA depende da publicação do PHP com
DNS/HTTPS no domínio confirmado; as operações continuam exigindo internet.

O guia de testes separa ações de leitura dos serviços reais. Testes de corrida e
falhas usam emuladores ou dados temporários sem Artax, sem deixar registros na Casa.
