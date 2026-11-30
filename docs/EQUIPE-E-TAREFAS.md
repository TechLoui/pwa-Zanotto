# Equipe, tipos de funcionário e tarefas direcionadas

A gestão agora organiza **Pessoas** e **Tipos de funcionário** na aba Equipe. Administrador do grupo e Gestor continuam sendo os acessos de gestão. O funcionário operacional recebe um tipo, como Camareira ou outro tipo criado pela propriedade. Jardineiro e Cozinheira são exemplos de cadastro; não são pessoas ou tipos inseridos automaticamente na base real.

## Cadastrar e organizar a equipe

1. Em Equipe, abra Tipos de funcionário e cadastre o nome da função.
2. Em Pessoas, toque em Cadastrar funcionário, preencha os dados e escolha o tipo na etapa Acesso.
3. Confira a revisão e confirme o cadastro. Para um gestor, escolha o acesso Gestor, sem tipo operacional.
4. Use Editar dados para ajustar WhatsApp ou tipo. O histórico permanece vinculado à pessoa.
5. Para uma camareira ativa que também coordena a operação, marque Camareira Adm.
   Ela recebe Governança, Admin e Histórico, mantendo o mesmo login e as regras
   de execução. A administração financeira e de contas permanece com a gestão.

O tipo Camareira preserva os acessos existentes. Somente esse tipo assume quartos e atende pedidos dos hóspedes. Outros tipos recebem suas tarefas e consultam os próprios valores. A edição de tipo não interrompe uma execução própria já iniciada; o funcionário pode retomá-la e concluí-la ou pedir Ajuda, mas não inicia outra demanda de quarto sem a permissão correspondente.

## Direcionar trabalho

- **Quartos:** continuam disponíveis para a primeira camareira que assumir. Não há turno nem rodízio.
- **Área adicional:** a gestão escolhe uma área cadastrada, descreve o cuidado e indica o funcionário. O adicional é sempre zero.
- **Tarefa avulsa:** a gestão descreve título, orientações e local opcional, escolhe o funcionário e informa o valor quando houver adicional. Não exige cadastrar uma área ou um serviço recorrente. O tempo mínimo inicial é cinco minutos e pode ser configurado na criação.

Áreas e avulsas podem ser direcionadas ou disponibilizadas para o primeiro aceite
do tipo de funcionário escolhido. Se o responsável já estiver trabalhando, a nova
atividade aguarda na fila pessoal. Cada pessoa executa somente uma atividade por
vez e escolhe a próxima após encerrar a atual. A aba Recorrentes configura as
renovações diárias, semanais ou por intervalo, conforme [Rotinas e governança](ROTINAS-E-GOVERNANCA.md).

## Executar e receber

O [painel operacional](PAINEL-OPERACIONAL.md) comum tem Demandas e Histórico.
A Camareira Adm recebe Governança, Admin e Histórico. A operação reúne o trabalho
em aberto; Histórico reúne registros encerrados da própria pessoa. Não há aba
separada de Valores nem atalhos de navegação no topo.

O fluxo é Detalhes → Execução → Conferência. O relógio começa somente no botão verde Iniciar. A borda amarela indica o mínimo em contagem; após o mínimo, fica verde. A foto é feita ao vivo pela câmera. Voltar da conferência não reinicia a execução. Em Ajuda, a responsável pode cancelar com justificativa obrigatória, encerrando o próprio atendimento e preservando o motivo no histórico.

Nas avulsas, o valor definido na criação fica preservado no histórico e é consolidado ao concluir. Quando o adicional é positivo, a tarefa concluída entra no Financeiro e nos recebimentos do funcionário. Avulsa sem adicional (R$ 0,00) continua no histórico e na produtividade, sem gerar dívida de pagamento. As áreas também não geram adicional.

O Financeiro reúne quartos e avulsas remuneradas, com baixa/reversão e trilha de alterações. Marcar Pago registra a situação no sistema; não faz transferência bancária. O PDF de produtividade compara funcionários e separa quartos, áreas e avulsas, preservando nomes e valores históricos.

## Publicação e manual

O frontend atual usa o cache estático `zanotto-static-v37`, com o painel operacional de duas abas, destaque dos pedidos e a aba Relatórios da gestão para indicadores e PDFs. No mapa da gestão, o card só identifica a camareira quando o serviço está em execução; não há textos genéricos de ausência de serviço. O backend é publicado no Railway pela branch `feat/casa-zanotto-php`; o frontend PHP precisa do pacote v37 na Hostinger. Os [sete guias ilustrados v29](GUIAS-OPERACAO.md) ficam em `../output/pdf/guias-por-perfil-v29/`, fora do Git, e documentam a navegação anterior do funcionário. A estrutura atual está descrita em [Painel operacional](PAINEL-OPERACIONAL.md). O manual único v28 permanece arquivado como referência. O pacote não inclui chaves privadas, senhas ou arquivos administrativos do Firebase.

Os testes de criação, execução e pagamento usam emuladores locais e transporte bloqueado para fora. A verificação de produção é somente leitura, sem criar tipos de exemplo, tarefas, pessoas, mensagens ou alterações no Artax.
