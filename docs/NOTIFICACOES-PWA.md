# Notificações do Zanotto Hub

Depois de entrar e abrir uma versão nova do aplicativo, a pessoa recebe o convite “Quer receber notificações?”. O sistema operacional só solicita a permissão depois do toque em “Ativar notificações”. Ao aceitar, o convite fecha imediatamente; o cadastro do aparelho termina em segundo plano. “Agora não” dispensa o convite naquela versão. O sino permite abrir essa opção novamente.

O convite aguarda a conclusão de um atendimento ativo. Tocar em uma notificação com o aplicativo aberto mantém a execução e o contador atuais, sem trocar a tela de uma limpeza em andamento.

No iPhone, é necessário usar o aplicativo instalado na tela inicial, com iOS 16.4 ou posterior. Se o sistema já bloqueou a permissão, o aplicativo explica como liberá-la nos ajustes. A exibição e o som seguem as preferências do aparelho.

## Destinatários

| Evento | Quem recebe |
| --- | --- |
| Serviço de quarto liberado pela recepção ou disponível após checkout/API | Camareiras com acesso a quartos; se direcionado, somente a responsável |
| Área ou tarefa avulsa direcionada | Somente a pessoa responsável |
| Demanda recorrente ou aberta para um tipo de funcionário | Pessoas daquele tipo com acesso ativo |
| Próximo check-in de um quarto aguardando serviço; prioridade na data da entrada | Camareiras elegíveis, respeitando a atribuição |
| Pedido do hóspede | Gestão autorizada imediatamente; camareiras na antecedência configurada para aceite |
| Lembrete de pedido já aceito | Somente a responsável, na antecedência configurada |
| Cancelamento de demanda direcionada | Gestão com a aba correspondente autorizada |

## Execução e privacidade

- Alterações da recepção e dos espelhos existentes da API acordam o processamento, agrupadas por propriedade. Uma conferência a cada 30 segundos cobre mudanças internas, recorrências e horários agendados mesmo com todos os aplicativos fechados.
- O processamento consulta exclusivamente o Firestore. Não acrescenta consultas nem altera status no Artax.
- O primeiro cadastro estabelece uma referência silenciosa: os trabalhos antigos não geram uma sequência de avisos. Mudanças posteriores têm identificação estável; atualizar o painel ou repetir a sincronização não repete o mesmo aviso.
- Várias novidades simultâneas são agrupadas em uma notificação por aparelho. O aplicativo continua sendo a fonte atualizada sobre disponibilidade e responsabilidade.
- Cada envio confere a propriedade, a conta ativa, a função, as permissões e a responsabilidade atual. Inscrições expiradas são removidas. A entrega depende da conexão e do serviço de notificações do aparelho.
- Ao sair, o aplicativo desvincula a inscrição e apaga a associação local do navegador com a conta. O service worker rejeita avisos de outra conta/propriedade. Nenhum token de autenticação ou senha é armazenado para push.
- As chaves VAPID são criadas uma única vez em `sistema/web_push`; a chave privada e as inscrições dos aparelhos ficam criptografadas com a chave de criptografia já existente. As chaves das integrações não são alteradas.

## Publicação e teste

1. Publicar o backend com a dependência `web-push` e o job de notificações. Não é necessária uma nova variável de ambiente; `ENCRYPTION_KEY` e `PUBLIC_APP_URL` existentes são reutilizadas. `PUSH_JOBS_ENABLED=false` desativa o processamento em ambientes de teste.
2. Enviar o pacote atualizado do frontend à `public_html` da Hostinger e abrir o PWA fora de um atendimento em andamento.
3. Aceitar o convite e a permissão do sistema. Confirmar que o card fecha e aparece a mensagem de ativação.
4. Com o aplicativo fechado, liberar um serviço para a equipe ou direcioná-lo para uma pessoa. Conferir os destinatários e abrir o aviso.
5. Repetir a consulta da API: o mesmo evento não deve avisar novamente. A mudança real de atribuição ou de prioridade deve gerar um novo aviso.

Os testes automatizados usam Firebase emulado e transportes substituídos: não enviam mensagens ou notificações às pessoas da operação e não alteram o PMS real.
