# Rotinas e governança

## Demandas recorrentes

Na gestão, abra Demandas → Recorrentes. Na Camareira Adm, abra Admin → Recorrentes.
Nova recorrência abre um cadastro guiado em quatro etapas:

1. **Demanda:** escolha uma área ou descreva uma tarefa, com título e orientações.
2. **Equipe:** direcione para uma pessoa ou libere para o tipo de funcionário.
   A Camareira Adm direciona somente para camareiras. A gestão também administra
   os demais tipos. Áreas mantêm valor zero; tarefas podem ter adicional.
3. **Repetição:** todos os dias, dias da semana ou intervalo de horas/dias.
   Informe início, horário e, se necessário, data final. O fuso é Brasília.
4. **Revisão:** confira e salve. O relógio de execução começa apenas em Iniciar.

Cada período gera um atendimento separado, preservando o histórico. Pausar a
recorrência impede novas gerações, sem apagar atendimentos existentes. Editar a
rotina afeta as próximas gerações. Cancelar uma ocorrência não cancela a rotina.

A fila compartilhada aceita a primeira pessoa ativa do tipo selecionado. O
aceite é validado em transação; outras pessoas não podem assumir o mesmo
atendimento. Demandas direcionadas entram na fila pessoal, inclusive quando a
pessoa já está executando outro trabalho. Permanece uma execução por pessoa.

O agendador consulta uma fila local indexada a cada minuto, independentemente
da sincronização Artax. Processa até vinte rotinas por ciclo. Após indisponibilidade,
gera apenas a ocorrência vencida mais recente, evitando uma fila de períodos
antigos. Um identificador por rotina e horário impede duplicação em concorrência
ou reinício. Área ou destinatário indisponível pausa a rotina com aviso para revisão.

## Prioridade dos quartos

Na Governança, os quartos sujos com próximo check-in confirmado aparecem antes
dos demais; a maior espera e o número do quarto resolvem os empates. Pedidos de
hóspedes continuam destacados e um atendimento em execução continua na sua tela.
Na aba Quartos da gestão, a ordem é numérica, incluindo nomes como Suíte (23).
Acomodações sem número ficam depois.

O Artax consultado informa a data de check-in, sem horário. O indicador mostra
Check-in hoje, amanhã ou a data. A prioridade usa reservas confirmadas nos
próximos sete dias, associadas a quartos sem ambiguidade; não expõe dados de hóspedes.

A sincronização existente atualiza um único snapshot local. A lista de reservas
é reaproveitada por três minutos e limitada a três páginas; abrir páginas ou
filtrar quartos não consulta o PMS. Snapshot parcial, inválido ou com mais de
24 horas não produz prioridade. Uma atualização completa limpa entradas antigas.
A sincronização Artax automática permanece conforme a configuração existente.

## Cancelar com justificativa

No atendimento próprio, toque em Ajuda → Informar justificativa. Escreva o
motivo e confirme o cancelamento. A confirmação encerra o atendimento e libera
a execução imediatamente. O motivo, a pessoa e a data ficam no histórico.
Justificativa vazia é recusada pelo navegador e pelo backend.

Uma limpeza interrompida mantém o quarto sujo e disponível para novo atendimento.
Um pedido de hóspede apenas preparado, em quarto ainda limpo, preserva a situação
original. Cancelar outra tarefa da própria fila não interrompe a execução atual.
Nenhum cancelamento de camareira fecha a ordem Artax como quarto limpo.

Registros antigos que aguardavam aprovação continuam preservados. A responsável
pode usar o mesmo motivo para confirmar o cancelamento pela regra atual.

## Camareira Adm

A gestão concede Camareira Adm em Equipe, ao cadastrar ou editar uma pessoa ativa
do tipo Camareira. Não é criado outro login. As abas desse perfil são:

- **Governança:** assumir e executar limpezas, pedidos e demandas elegíveis.
- **Admin:** lançar tarefas avulsas e serviços em quartos, direcionar para
  camareiras e administrar áreas e recorrências.
- **Histórico:** consultar os próprios atendimentos e suas justificativas.

A Camareira Adm continua com as regras de execução, câmera, tempo mínimo e
retomada do atendimento. Acesso financeiro administrativo, contas da equipe,
WhatsApp, Artax e configurações gerais continua restrito à gestão. A permissão
operacional é revalidada no perfil e tipo salvos a cada ação privilegiada.
Revogação, desativação ou mudança de tipo bloqueia novas ações administrativas.
Camareiras comuns continuam com Demandas e Histórico.

## Publicação e validação

O frontend usa `zanotto-static-v37`. A pasta única de publicação continua sendo
`../output/SUBIR-NA-PUBLIC_HTML`, acompanhada do ZIP para extrair diretamente na
pasta pública de app.grupozanottohotelaria.com.br. Backend no Railway, na branch
feat/casa-zanotto-php. Chaves Artax e demais credenciais existentes são preservadas.

Testes de criação, aceite, recorrência e cancelamento usam emuladores locais ou
respostas simuladas. A preparação real de prioridade consulta somente reservas
e grava o snapshot mínimo, sem alterar quartos ou estados no PMS. Nenhuma
recorrência de exemplo ou promoção de funcionário é criada em produção.
