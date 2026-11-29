# Guia de testes após configurar o backend no Railway

Atualizado em 29/11/2026. O novo backend foi publicado e validado com login e
consultas reais. Esses testes não executaram sincronização nem escritas Artax.
O roteiro completo depende da publicação do frontend e das condições abaixo.

## Ambiente e condições de início

| Item | Referência |
|---|---|
| Frontend previsto | `https://app.grupozanotto.com.br`, na Hostinger — confirmar publicação e HTTPS |
| Backend | `https://pwa-zanotto-production.up.railway.app` — publicado; consultas validadas |
| API do frontend | `https://pwa-zanotto-production.up.railway.app/api` |
| Healthcheck | `https://pwa-zanotto-production.up.railway.app/api/health` |
| Firebase | Projeto `cutroom-9104a` |
| Propriedade real | Casa Zanotto, com 26 acomodações importadas da Artax |
| Artax | ClientID/ClientSecret existentes, preservados; sem webhook no PWA |

Antes de começar, o responsável pelo deploy deve confirmar que o frontend aponta
para o **novo backend do PWA**, separado do checkout, e que o domínio está
autorizado no Firebase Auth. Não registrar senhas, chaves, tokens ou JSON de
credenciais nos resultados.

Pendências que condicionam o roteiro:

- **Fotos:** Blaze/bucket privados conferidos e fluxo real de upload, leitura,
  exclusão e conclusão pela camareira aprovado em propriedade temporária. O
  Chrome usou câmera simulada; conferir também o aparelho físico no HTTPS final.
  Evidência: [fotos e Storage](VALIDACAO-FOTOS-STORAGE-2026-11-29.json).
- **Automação Artax:** as rotinas foram pausadas durante a configuração inicial.
  Confirmar com o responsável quando forem habilitadas, com intervalo de cinco
  minutos e orçamento padrão de 30 chamadas/minuto.
- **Equipe:** usar contas reais com os perfis correspondentes. Se gestor ou
  camareira ainda não estiverem cadastrados, registrar essa etapa como pendente;
  não criar pessoas ou propriedades fictícias para preencher o roteiro.
- **WhatsApp:** conectar o número da propriedade por QR na tela WhatsApp e
  habilitar os avisos. O teste real de envio depende desse pareamento; siga
  [WHATSAPP.md](WHATSAPP.md). Não confundir geração de QR com envio concluído.

## Etapa A — somente leitura

Esta etapa não solicita limpeza, sincronização manual, pagamento ou alteração de
quarto. Rotinas automáticas, se já habilitadas, continuam agindo em segundo plano;
registrar essa condição ao avaliar mudanças observadas.

### Login geral e permissões por perfil

Usar uma sessão de navegador separada para cada perfil, ou sair antes de trocar
de conta. A mesma página `/login` deve atender a todos.

| Perfil | Verificação | Resultado esperado |
|---|---|---|
| Administrador do grupo (`super_admin`) | Entrar pelo login geral | Conta Grupo Zanotto; abre Propriedades e permite acessar a operação de cada casa |
| Gestor (`gestor`) | Entrar pelo mesmo login | Abre o painel da propriedade vinculada, com Quartos, Serviços, Equipe, Financeiro, Configurações e Integração |
| Camareira (`camareira`) | Entrar pelo mesmo login | Abre os próprios serviços; Início, Quartos, Histórico e Valores ficam na navegação; Mais abre pedidos dos hóspedes; sem ponto/turno |
| Todos os perfis autenticados | Recarregar a página e depois sair | Sessão válida mantém o contexto; após sair, páginas protegidas voltam ao login |
| Visitante sem sessão | Abrir `/quartos` ou `/financeiro` | Não obtém dados administrativos; é encaminhado ao login |

Após o primeiro acesso no aparelho, fechar e reabrir o app deve restaurar a
sessão sem solicitar senha novamente. Suspender/retomar ou uma falha temporária
da API não executa Sair. Na retomada, aguardar a sincronização antes de operar;
se houver erro de conexão, usar Tentar novamente. Sair/Trocar de conta encerra
deliberadamente a sessão; bloqueio/revogação pela gestão também exige novo acesso.

O contador começa em Iniciar e usa o início persistido no servidor. Para Limpeza
e Arrumação da Casa, o mínimo é cinco minutos, editável no catálogo. Fechar o app
não pausa nem zera o prazo; ao retornar, deve aparecer o tempo transcorrido e a
finalização só libera após sincronizar, cumprir o mínimo e enviar as fotos.
Alterar o relógio do celular não antecipa o prazo do backend. Conferir isso em
dados temporários ou emuladores, sem mudar os horários de uma execução real.

Com a camareira, abrir diretamente `/usuarios`, `/configuracoes` e `/empresas`.
O frontend deve encaminhar ao painel permitido; a API também deve negar acesso
administrativo. Esconder o menu, isoladamente, não comprova autorização no servidor.

Em `/financeiro`, a camareira deve acessar **Meus recebimentos**, somente com os
próprios serviços e sem botões de pagamento, reversão ou configuração. Conferir
pendências antigas na visão inicial Todo o período, alternar A receber/Recebido
sem nova consulta e escolher datas pelo modal. As datas filtram a conclusão do
serviço; o pagamento registrado tem sua própria data na linha.

Na suíte isolada, repetir um período que retorna os mesmos valores e simular
retomada/erro/retentativa: os saldos devem reaparecer corretamente, sem números
antigos após uma falha. Uma tentativa de passar outro `camareiraId` ou outra
propriedade na API não pode retornar os registros da outra pessoa.

### Administrador e gestor: Casa Zanotto, marca e integração

1. Abrir a Casa Zanotto e conferir nome, logo oficial e cores. Recarregar para
   confirmar que a marca permanece correta.
2. Conferir **26 acomodações** no cadastro/painel e comparar números e categorias
   com a recepção. Os totais de sujos/limpos podem mudar com a operação; não devem
   ser comparados a uma fotografia antiga como se fossem fixos.
3. Usar busca e filtros dos quartos. A soma de limpos, sujos e em limpeza deve
   corresponder ao total exibido, sem duplicar acomodações.
4. Na Integração Artax, conferir configuração, integração habilitada, situação da
   rotina automática, última tentativa e eventual erro. A tela apresenta somente
   status, logs e métricas, sem campos de credenciais ou acionamento da sincronização.
5. Abrir Equipe, Serviços e Financeiro apenas para consulta. Conferir que os dados
   pertencem à Casa Zanotto e que valores/períodos exibidos fazem sentido.
6. Abrir **Perfil da propriedade** pelo cabeçalho; o administrador também pode
   usar **Editar perfil** na lista de Propriedades. A logo define a cor
   automaticamente, sem seletor manual. É possível conferir prévia e compactação
   **sem salvar**; sair da página descarta a prévia. Sem logo, o tema é laranja.

Em homologação isolada, anexar uma logo de outra cor, salvar, recarregar e trocar
de propriedade para conferir a persistência e o isolamento. Remover a logo e
salvar deve restaurar o laranja, inclusive se havia uma cor antiga armazenada.
A extração acontece no navegador; somente **Salvar perfil** envia a alteração,
sem chamadas ao Artax nem leituras adicionais no Storage.

O administrador possui troca rápida de propriedade. Como o ambiente real tem
somente uma propriedade cadastrada, confirmar seleção da Casa e manutenção do
contexto. A troca entre duas marcas e o isolamento entre propriedades só podem
ser repetidos quando houver outra propriedade real autorizada ou em homologação
separada; não criar uma segunda propriedade fictícia na produção.

A troca rápida abre pelo nome da casa no cabeçalho, em um menu com logos e
identificação da propriedade ativa. Havendo mais de cinco casas, a busca é local;
abrir o menu ou buscar não consulta a API. Clicar na propriedade já ativa apenas
fecha o menu. Conferir Escape, clique fora e navegação por teclado. **Perfil da
propriedade** continua sendo um acesso separado. Gestor e camareira veem somente
a identificação da sua própria casa, sem opções de troca.

Em homologação com duas propriedades, a troca deve recarregar a página, aplicar
a marca correta e atualizar outras abas abertas. Uma requisição já iniciada deve
manter o contexto original mesmo que haja renovação do token durante a troca.

Na Integração Artax, conferir o início da observação antes dos totais: as métricas
e os últimos 50 registros são deste processo do PWA, reiniciam com o backend e
não incluem os motores. Trocar filtros dos logs não faz consultas. **Atualizar
painel** consulta somente o backend, uma vez a cada três minutos; em erro, mantém
o último resultado com aviso de desatualização. Detalhes em
[Monitoramento Artax](MONITORAMENTO-ARTAX.md).

### Camareira: consulta da operação

- Conferir propriedade, identidade e identificação do próprio perfil.
- A lista deve conter somente tarefas atribuídas à conta. Tarefas de outras
  camareiras não devem aparecer como disponíveis para execução.
- Conferir quantidade de tarefas e ganhos do mês. Se não houver dados, o estado
  vazio deve aparecer normalmente; não criar execuções para preencher a tela.
- Abrir o histórico próprio e verificar que não expõe dados de outra camareira.

### Hóspede: leitura do QR

Abrir o QR existente de uma acomodação com autorização da recepção, sem enviar o
formulário. A página deve mostrar propriedade e quarto, pedindo a confirmação
da hospedagem por telefone ou e-mail do titular, conforme a configuração. Não
deve mostrar catálogo ou pedidos antes dessa confirmação. O QR sozinho não
autoriza uma solicitação.

O acesso Artax atual fornece telefone/e-mail do titular, não CPF. A validação
confere reserva hospedada, datas e unidade do quarto; cache pode atrasar a
observação em até aproximadamente 40 segundos. O acesso validado fica somente
na memória da página por até 15 minutos. Recarregar exige nova confirmação.
Gerar ou renovar QR altera dados e não faz parte desta etapa.

### Gestão do serviço de quarto

1. Abrir **Serviço de quarto → QR dos quartos**. Visualizar/imprimir o QR existente
   não deve mudar seu token ou fazer consultas Artax. O QR não fica mais em Quartos.
2. Em **Configuração**, conferir dado de confirmação, horários de Brasília e
   antecedência. Só salvar quando esses forem os valores reais da operação.
3. Em **Configurações → Catálogo de serviços**, conferir **Disponível para hóspedes?**
   na primeira etapa e na revisão. Serviços inativos ou não liberados não podem
   ser solicitados pela rota pública, mesmo enviando seu ID diretamente.
4. Em ambiente isolado, validar hospedagem, escolher dia/horário e enviar um pedido.
   Repetir o envio não deve criar outro registro. Agendar ou aceitar não muda a
   situação do quarto ou cria ordem Artax.
5. Antes da janela de aceite, o pedido aparece somente para a gestão; um POST de
   aceite antecipado também deve ser negado no servidor. Na janela configurada,
   com duas camareiras ativas, simular aceite simultâneo: uma fica responsável;
   a outra recebe conflito. Só a responsável pode iniciar, a partir do horário.
6. Conferir o lembrete no painel e o resumo de quarto/serviço/horário. WhatsApp
   depende de pareamento, telefone e avisos ativos; não marcar entrega real como
   aprovada apenas porque o lembrete está visível no painel.

Os testes de concorrência, horário, autenticação e mensagens usam emuladores e
transporte falso. Não criar pedidos fictícios na operação real. O fluxo completo
está em [Serviço de quarto](SERVICO-DE-QUARTO.md).

### Celular e saúde do serviço

Conferir login, painel, navegação e tabelas em celular, incluindo viewport de
390 × 844. Botões devem permanecer acessíveis e o conteúdo legível. O frontend
deve abrir em HTTPS; a câmera depende de HTTPS e da permissão do aparelho.

A navegação no celular fica na barra inferior. Início, Quartos, Serviços e
Equipe aparecem diretamente para gestão; os demais acessos ficam em Mais,
que abre para cima. Camareiras veem Início, Quartos, Histórico e Mais, com o
serviço de quarto também acessível pela operação e pelo menu.

No computador, a seta na borda do menu lateral permite recolher ou expandir a
navegação. Recolhido, ficam o brasão, os ícones e os controles da conta; os nomes
aparecem em cards à direita ao passar o cursor ou focar pelo teclado. O card
também permite abrir a aba correspondente. Escape fecha o rótulo. A preferência
permanece ao navegar/recarregar; recolher/expandir não consulta a API. Conferir
também uma tela curta de notebook e a preferência de movimento reduzido.
Conferir abertura, fechamento por toque externo/Escape e os acessos de cada
perfil. O resumo e o início do mapa de quartos devem aparecer sem um cabeçalho
extenso. Conferir também acomodações com nomes longos e a logo vertical da Casa.

O healthcheck deve responder `status: "ok"`. Esse resultado comprova que a API
responde, mas não valida sozinho Artax, Storage ou o ciclo de limpeza.

## Etapa B — alterações apenas no sistema

Executar somente mudanças necessárias e autorizadas à operação. Elas gravam
dados reais no Firebase, embora não representem uma alteração direta de quarto
na Artax.

| Perfil | Ação | Conferência |
|---|---|---|
| Administrador/gestor | Cadastrar ou ajustar integrante real da equipe | Perfil e propriedade corretos; conta consegue entrar pelo login geral |
| Administrador/gestor | Salvar uma atualização real de marca | Logo/cor persistem após recarga e se aplicam apenas à propriedade escolhida |
| Camareira | Assumir um quarto sujo realmente disponível | A primeira confirmação vence; o nome aparece como responsável, ainda aguardando início |
| Gestor | Reatribuir uma tarefa pendente real | Apenas uma camareira fica responsável; a anterior deixa de vê-la como sua |
| Camareira | Iniciar sua demanda assumida | O quarto passa a Limpando; outra camareira acompanha o estado sem poder executar a tarefa |

O cadastro da equipe abre pelo botão **Cadastrar camareira**. Propriedades e
serviços também usam modais fechados por padrão; Cancelar ou Escape retorna à
listagem. Abrir e fechar o formulário não grava dados nem consulta integrações.

Ao solicitar pelo Início, por Quartos ou como hóspede validado, escolher o serviço
pelos cards. Conferir a seleção por toque e pelas setas do teclado, destaque da
opção atual e descrição. Trocar a escolha não consulta a API; um erro de envio
preserva serviço e observação. Sem Limpeza disponível, é preciso selecionar uma
alternativa, mesmo que exista somente uma.

Os cadastros são guiados em três etapas:

- **Propriedade:** dados → identidade visual → revisão. Sem logo, a cor é laranja;
  com logo, as cores são extraídas automaticamente.
- **Equipe:** dados → acesso → revisão. A senha não aparece na revisão.
- **Serviço:** dados → valores → revisão, tanto para cadastrar quanto para editar.

Conferir que Continuar valida a etapa atual e que Voltar preserva os campos.
Enter antes da revisão deve apenas avançar; o envio acontece somente na última
etapa. Cancelar descarta o rascunho. Durante o envio ou preparo da logo, os
controles impedem ações simultâneas; em caso de erro, a mensagem fica visível e
os dados são preservados para corrigir ou tentar novamente. Não concluir um
cadastro fictício no ambiente real para testar esse fluxo.

Não há turno nem rodízio. A camareira escolhe um quarto sujo disponível e a
transação reserva a demanda para a primeira responsável. Se já existir serviço
pendente sem responsável, ele é preservado; caso contrário o quarto sujo gera
sua Limpeza no ato de assumir. Uma segunda camareira recebe conflito e vê a
responsável atual. Repetir o próprio aceite não duplica a demanda.

Assumir não chama o Artax. Não reservar quartos reais apenas para comprovar
concorrência: esse caso deve usar emuladores ou propriedade temporária sem PMS.

### Financeiro e reversão

Conferir a tabela da Casa em Configurações → Catálogo de serviços, nos dois
cards Limpeza/Arrumação: Standard/Gold R$ 6/R$ 3; Gold Master R$ 9/R$ 4,50;
Presidencial R$ 12/R$ 6; Bangalô Colonial R$ 18/R$ 9. **Por tipo de suíte** deve
estar selecionado; mínimo de cinco minutos e liberação de hóspedes permanecem
como antes. Ver a tabela não cria serviços nem chama Artax.

Testar nos emuladores: suíte com categoria completa, inclusive Gold Master
com ocupação/sufixo da propriedade; desconhecida deve ser recusada sem assumir
valor zero. Criar um serviço temporário, mudar o catálogo e conferir que a
remuneração gravada continua igual. Não alterar quartos reais para esse teste.

1. Em **Configurações → Catálogo de serviços**, conferir Limpeza e Arrumação e seus valores por serviço ou
   categoria de quarto, sem alterar a tabela real apenas para testar.
2. Em **Financeiro**, consultar um período de conclusões e conferir os cards
   A pagar, Pagos e Todos · Total, além da visão por camareira sempre visível.
   Trocar camareira, serviço e visualização não deve fazer novas consultas.
   Novos pedidos preservam o preço registrado na solicitação; configurar o
   catálogo não recalcula o histórico.
3. **Registrar pagamento** somente quando um pagamento real já tiver sido realizado
   e precisar ser registrado. O botão registra a situação; não faz transferência
   bancária.
4. **Reverter pagamento** somente para uma correção real autorizada. Conferir
   que o saldo a pagar volta a incluir a execução corrigida.
5. Em **Ver histórico**, conferir responsável e data dos registros/reversões.
   Uma repetição do mesmo estado não deve duplicar o evento financeiro. A API
   aceita somente concluídas, booleano válido e até 200 itens por lote.

Não marcar uma conta real como paga apenas para experimentar a reversão. Esse
ciclo artificial, a concorrência e a atomicidade já possuem testes nos emuladores
em `backend/test/financial-audit.e2e.test.js`.

Os eventos com autor, data e estados anterior/novo ficam preservados no backend
e podem ser consultados em Ver histórico no Financeiro.

### Configurações e relatórios operacionais

1. Em Quartos, combinar a busca com os cards Todos, Limpo, Limpando e Sujo.
   Trocar o card não deve gerar novas consultas. Não há cadastro manual.
2. Em Configurações, conferir o mínimo de fotos sem salvar mudanças reais apenas
   para testar. A regra é geral para a propriedade, não por quarto.
3. Em Serviços, selecionar período de solicitação, camareira, tipo e situação.
   Tabela, gráficos e exportação devem corresponder ao mesmo conjunto filtrado.
4. Exportar CSV ou imprimir o relatório e comparar seus registros com a tela.
   A tela de Serviços não possui seleção ou registro de pagamentos.
5. Quando houver indicação de dados parciais, reduzir o período antes de usar o
   relatório como completo. A indicação de parcial também deve constar no arquivo.
6. Com a camareira, confirmar que o histórico contém somente serviços próprios
   e que Valores mostra somente os seus pagamentos. Configurações e ações de
   pagamento continuam restritas à gestão.

## Etapa C — ações que alteram a operação real na Artax

Esta etapa só ocorre durante serviços reais, combinados com a recepção e a
equipe. **Não criar reservas, check-outs ou limpezas fictícias nem alterar quartos
reais apenas para homologação.** Não usar Cancelar como uma simples forma de
desfazer teste: essa ação pode marcar a acomodação limpa na Artax.

| Gatilho real | O que verificar | Efeito possível na Artax |
|---|---|---|
| Check-out já realizado pela recepção | Após habilitar a rotina, aguardar um ciclo de aproximadamente cinco minutos; deve nascer uma única tarefa para cada quarto elegível | Criação de ordem de governança |
| Quarto marcado sujo pela operação no PMS | Aguardar a rotina; deve aparecer pendente sem gerar uma segunda limpeza ativa | Criação de ordem de governança |
| Gestor pede uma limpeza realmente necessária | Uma tarefa é criada ou a existente é reaproveitada | Quarto sujo e abertura de ordem |
| Hóspede agenda um serviço realmente necessário pelo QR | Hospedagem validada, serviço liberado e horário permitido; envio repetido não duplica | Nenhum: cria somente pedido agendado no app |
| Camareira aceita o pedido agendado | Uma única responsável ativa, sem exigência de turno | Nenhum: ainda não cria execução ou muda o quarto |
| Responsável inicia serviço de quarto no horário | Revalida hospedagem, responsável e disponibilidade; cria execução vinculada | Abre governança pelo fluxo existente; amarelo é o estado local de execução |
| Camareira inicia sua tarefa real | Estado em andamento no app e responsabilidade preservada | A execução começa no app; esse estado intermediário é local |
| Camareira conclui serviço real com fotos | Tarefa concluída, valor registrado e acomodação limpa nos dois sistemas | Encerramento de ordem ou atualização para limpo |

O Storage real já passou no fluxo isolado. Durante o serviço operacional, conferir
abertura da câmera física, foto com carimbo, envio e visualização privada. O mínimo
padrão é uma foto; o limite atual é dez, embora o áudio tenha solicitado até três.
Manter a exigência de fotos na homologação da camareira; a conclusão pelo gestor
é uma permissão distinta e não substitui essa conferência.

Outra camareira não deve conseguir iniciar/concluir a tarefa de quem a recebeu.
A criação repetida deve manter uma única tarefa ativa por quarto. Conferir essas
restrições nos emuladores se não houver uma situação real adequada na operação.

**A sincronização pela API legada não é uma consulta inocente:** pode abrir
tarefas e ordens para quartos sujos/check-outs detectados. Não executar na etapa
de somente leitura. A tela Integração Artax não oferece esse acionamento;
**Atualizar painel** consulta somente o monitoramento local do backend.

A atualização da interface acontece aproximadamente a cada minuto; a detecção
periódica Artax usa cinco minutos e depende de `JOBS_ENABLED=true`. Se houver
falha, registrar o erro e a pendência de integração antes de repetir ações. Não
alterar as credenciais existentes nem a rota de webhook do motor de reservas.

## Itens que ainda não podem ser aprovados como disponíveis

- Validação por CPF: esse campo não vem na API Artax disponível. O fluxo atual
  usa telefone ou e-mail do titular e confere hospedagem/unidade, com cache limitado.
- Limpeza e Arrumação já possuem catálogo e preços próprios. Validar preços
  reais configurados pela gestão antes da operação; [roteiro de serviços e
  financeiro](SERVICOS-FINANCEIRO.md).
- Médias por camareira/serviço e tempo em que o quarto ficou sujo com histórico
  de faixas horárias. O cronômetro individual e o mínimo de cinco minutos já existem.
- Conexão WhatsApp por QR implementada; entrega efetiva depende do pareamento e
  conferência no telefone. O aviso de nova limpeza interna abre o início; o
  lembrete de serviço de quarto aponta para a aba específica.
- Limite de três fotos: o máximo atual é dez. O histórico de pagamentos e
  reversões com autor/data já está disponível em Ver histórico no Financeiro.

Essas são pendências funcionais descritas em [AUDITORIA.md](AUDITORIA.md).
Armazenamento, publicação e habilitação das rotinas devem ser confirmados com o
estado atualizado de [AMBIENTE-REAL.md](AMBIENTE-REAL.md).

## Registro do resultado

Para cada item executado, registrar data/hora, perfil, propriedade, resultado
**aprovado / falhou / pendente / não aplicável** e uma observação objetiva. Nos
itens da etapa C, registrar também a ação operacional real que justificou a
mudança e a conferência da recepção. Não preencher como aprovado o que depende de
conta, Storage, outra propriedade ou recurso ainda indisponível.
