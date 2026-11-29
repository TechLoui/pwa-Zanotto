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

- **Fotos:** o Firebase Storage aguarda a conclusão da vinculação de cobrança
  Blaze pelo usuário e a configuração do bucket. O envio real e a finalização
  pela camareira ficam pendentes até o armazenamento estar funcional.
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
| Administrador da plataforma (`super_admin`) | Entrar pelo login geral | Abre Propriedades; permite abrir a Casa Zanotto e acessar sua operação |
| Gestor (`gestor`) | Entrar pelo mesmo login | Abre o painel da propriedade vinculada, com Quartos, Serviços, Equipe, Financeiro, Configurações e Integração |
| Camareira (`camareira`) | Entrar pelo mesmo login | Abre sua operação, com turno, tarefas próprias e ganhos; não apresenta administração de propriedades |
| Todos os perfis autenticados | Recarregar a página e depois sair | Sessão válida mantém o contexto; após sair, páginas protegidas voltam ao login |
| Visitante sem sessão | Abrir `/quartos` ou `/financeiro` | Não obtém dados administrativos; é encaminhado ao login |

Com a camareira, abrir diretamente `/usuarios`, `/financeiro` e `/empresas`.
O frontend deve encaminhar ao painel permitido; a API também deve negar acesso
administrativo. Esconder o menu, isoladamente, não comprova autorização no servidor.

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
formulário. A página deve mostrar propriedade, número correto do quarto e a
solicitação já existente, quando houver. Não deve expor dados administrativos ou
credenciais.

O QR atual é público e **não valida CPF nem ocupação atual**. Não tratar essa
página como um acesso autenticado do hóspede. Gerar ou renovar QR altera dados e
não faz parte desta etapa.

### Celular e saúde do serviço

Conferir login, painel, navegação e tabelas em celular, incluindo viewport de
390 × 844. Botões devem permanecer acessíveis e o conteúdo legível. O frontend
deve abrir em HTTPS; a câmera depende de HTTPS e da permissão do aparelho.

A navegação no celular fica na barra inferior. Início, Quartos, Serviços e
Equipe aparecem diretamente para gestão; os demais acessos ficam em Mais,
que abre para cima. Camareiras veem somente Início, Histórico e Mais.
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
| Camareira | Iniciar seu turno real | Aparece em turno no painel do gestor; tarefas pendentes podem ser distribuídas |
| Gestor | Reatribuir uma tarefa pendente real | Apenas uma camareira fica responsável; a anterior deixa de vê-la como sua |
| Camareira | Encerrar turno real sem execução em andamento | Pendentes são repassadas ou voltam à fila; execução iniciada impede a saída |

O cadastro da equipe abre pelo botão **Cadastrar camareira**. Propriedades e
serviços também usam modais fechados por padrão; Cancelar ou Escape retorna à
listagem. Abrir e fechar o formulário não grava dados nem consulta integrações.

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

O rodízio atual favorece quem recebeu menos tarefas no dia e sorteia em caso de
empate. Não há escolha livre de quarto pela camareira. Com uma única camareira
disponível não é possível comprovar a divisão entre pessoas; essa comparação
fica para uma operação real com mais de uma integrante ou para os emuladores.

Check-in de turno pode distribuir tarefas existentes. Não iniciar/encerrar
turnos de pessoas ausentes apenas para testar o rodízio.

### Financeiro e reversão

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
   e que Configurações e Financeiro continuam restritos à gestão.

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
| Hóspede solicita limpeza realmente necessária pelo QR | Confirmação do pedido; repetir não deve abrir duas tarefas ativas para o mesmo quarto | Quarto sujo e abertura de ordem |
| Camareira inicia sua tarefa real | Estado em andamento no app e responsabilidade preservada | A execução começa no app; esse estado intermediário é local |
| Camareira conclui serviço real com fotos | Tarefa concluída, valor registrado e acomodação limpa nos dois sistemas | Encerramento de ordem ou atualização para limpo |

Antes da conclusão com fotos, o Storage precisa estar funcional. Conferir abertura
da câmera, foto com carimbo, envio e visualização privada. O mínimo padrão é uma
foto; o limite atual é dez, embora o áudio tenha solicitado até três. Não reduzir
a exigência de fotos ou usar conclusão de gestor para contornar a pendência do
Storage durante a homologação.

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

- CPF ligado ao hóspede/ocupação atual e autorização expirada no check-out.
- Escolha de data/horário dentro de uma agenda configurada pelo gestor.
- Limpeza e Arrumação já possuem catálogo e preços próprios. Validar preços
  reais configurados pela gestão antes da operação; [roteiro de serviços e
  financeiro](SERVICOS-FINANCEIRO.md).
- Cronômetro visível, médias por camareira/serviço e tempo em que o quarto ficou
  sujo com histórico de faixas horárias.
- Conexão WhatsApp por QR implementada; entrega efetiva depende do pareamento e
  conferência no telefone. O link do aviso ainda abre o início do app.
- Limite de três fotos e painel da sequência de eventos financeiros.

Essas são pendências funcionais descritas em [AUDITORIA.md](AUDITORIA.md).
Armazenamento, publicação e habilitação das rotinas devem ser confirmados com o
estado atualizado de [AMBIENTE-REAL.md](AMBIENTE-REAL.md).

## Registro do resultado

Para cada item executado, registrar data/hora, perfil, propriedade, resultado
**aprovado / falhou / pendente / não aplicável** e uma observação objetiva. Nos
itens da etapa C, registrar também a ação operacional real que justificou a
mudança e a conferência da recepção. Não preencher como aprovado o que depende de
conta, Storage, outra propriedade ou recurso ainda indisponível.
