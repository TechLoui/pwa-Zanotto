# Acesso salvo e recuperação do aplicativo

Após cada entrada com e-mail e senha, a pessoa escolhe se quer manter a sessão neste dispositivo. A opção Sim usa a persistência LOCAL do Firebase; Não mantém apenas a sessão do navegador. A aplicação não altera essa escolha ao iniciar. Uma indisponibilidade de rede não apaga a conta salva nem encerra um atendimento.

Na opção Sim, o aplicativo lembra o e-mail e o preenche na próxima tela de login. Quando disponível, o gerenciador de senhas do navegador recebe a credencial do login confirmado e pode preencher também a senha. No iPhone, os campos mantêm a integração com o preenchimento nativo do sistema. A disponibilidade da senha depende do gerenciador e da autorização no aparelho. Senhas não são gravadas pelo aplicativo em localStorage, sessionStorage ou IndexedDB.

A abertura de módulos, a restauração do acesso e a obtenção de token têm limites de espera. Falhas temporárias oferecem recuperação sem apagar armazenamento nem encerrar a sessão. Um controle clássico independente dos módulos apresenta Reabrir aplicativo se a inicialização ficar parada; ele não libera dados ou ações antes da validação do perfil. Um atendimento em execução continua sendo recuperado pelo vínculo registrado no servidor.

O SDK Web usa Firebase 13.3.0, que inclui a correção oficial para transações IndexedDB de abas suspensas impedirem a abertura da autenticação. Mantemos os mecanismos de persistência e as contas existentes; não há limpeza de armazenamento nem migração manual de tokens. A correção oficial está nas [notas da versão](https://github.com/firebase/firebase-js-sdk/releases/tag/firebase%4013.3.0).

Um PWA aberto inicialmente em segundo plano aguarda ficar visível. Se o retorno ao aplicativo ocorrer durante uma verificação ainda pendente, uma única nova verificação é agendada quando a anterior terminar. Isso evita permanecer no esqueleto de carregamento depois de uma suspensão, sem criar um ciclo de consultas em falhas de rede.
