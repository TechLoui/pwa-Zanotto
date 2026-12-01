# Retomada da sessão no PWA

Ao voltar do WhatsApp, desbloquear o celular ou recuperar a internet, o aplicativo confirma novamente o perfil e o atendimento selecionado. Uma conexão interrompida não encerra o login salvo.

## Consultas interrompidas

Uma consulta GET iniciada antes da suspensão é descartada, inclusive se estiver esperando o token ou o corpo da resposta. A retomada pode abrir uma leitura nova sem aguardar os 25 segundos do transporte anterior. Uma resposta ou tentativa 401 antiga não altera o relógio, a sessão ou a tela atual.

Esse cancelamento vale somente para leituras. Solicitações, início e conclusão de serviços, cancelamentos e envio de fotos continuam aguardando seu resultado original. O retorno ao aplicativo não repete essas ações.

## Atendimento visível

Uma tela já validada permanece visível durante a reconexão. Se a conferência demorar, aparece um aviso discreto. Os botões ficam bloqueados até o servidor confirmar novamente o acesso e os dados necessários ao atendimento.

O tempo continua sendo exibido a partir da última referência do servidor, mas essa exibição não autoriza a finalização. O mínimo e as fotos continuam sendo exigidos no backend. A etapa de conferência e as fotos enviadas permanecem disponíveis; os endereços de leitura das fotos são renovados sem apagar previamente as miniaturas.

Na primeira abertura não se exibe um painel privado antes da autenticação. Falhas reais continuam oferecendo recuperação ou nova tentativa. Troca de perfil ou revogação de acesso não reutiliza as permissões da tela anterior.

## Lista de quartos

`GET /quartos` lê o estado compartilhado do Firestore em paralelo, sem aguardar uma chamada ao Artax e sem escrever documentos. O daemon continua consultando o PMS para toda a propriedade e os eventos anunciam as alterações.

O servidor ainda verifica a integração atual, a credencial, o vínculo da unidade e a validade do espelho de ocupação. Dados indisponíveis ou vencidos não liberam Limpeza. Solicitar, assumir e iniciar continuam usando suas validações transacionais.

## Validação

Os testes usam autenticação, API e PMS simulados ou emuladores isolados. Cobrem leitura antiga presa, perda e retorno da internet, eventos repetidos, falha temporária do perfil, etapa de fotos, exibição do contador e preservação do login. Tempos medidos nesses testes locais não representam garantia para a rede do celular.
