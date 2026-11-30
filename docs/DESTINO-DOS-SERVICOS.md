# Destino dos serviços em quartos

Atualização v41 de 30/11/2026. Nas solicitações feitas pelo Início ou por Quartos, escolha um dos dois cards em **Destino do serviço**:

- **Para todas:** o serviço fica disponível para as camareiras elegíveis. A primeira que assumir fica responsável.
- **Direcionada:** abre a seleção de camareira, com os estados Livre ou Limpando/Em atendimento. É obrigatório selecionar uma pessoa. Se ela estiver ocupada, a nova solicitação entra na fila dela.

Nenhuma opção vem marcada. O botão de solicitar só é liberado após uma escolha completa. Trocar de Direcionada para Para todas limpa a pessoa selecionada; reabrir o formulário também começa sem seleção.

A disponibilidade é consultada apenas no modo Direcionada, com cache de 60 segundos por usuário e propriedade e compartilhamento da consulta que já estiver em andamento. Alterar o card de destino não repete essa consulta dentro do período. Falha na disponibilidade ou equipe vazia não impede solicitar Para todas.

O backend existente continua recebendo `camareiraId` somente nas solicitações direcionadas. A fila pública usa o fluxo existente de primeiro aceite. Nenhuma mudança de API, credencial ou integração Artax foi necessária.

Validação: oito cenários locais em 320, 390 e 1366 px, incluindo dados atrasados, indisponibilidade da consulta, equipe vazia, camareira ocupada e alternância dos modos. Todas as submissões foram interceptadas em memória, sem chamadas reais ou alterações no Artax.
