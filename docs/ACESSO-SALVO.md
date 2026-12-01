# Acesso salvo e recuperação do aplicativo

Após cada entrada com e-mail e senha, a pessoa escolhe se quer manter a sessão neste dispositivo. A opção Sim usa a persistência LOCAL do Firebase; Não mantém apenas a sessão do navegador. A aplicação não altera essa escolha ao iniciar. Uma indisponibilidade de rede não apaga a conta salva nem encerra um atendimento.

Na opção Sim, o aplicativo lembra o e-mail e o preenche na próxima tela de login. Quando disponível, o gerenciador de senhas do navegador recebe a credencial do login confirmado e pode preencher também a senha. No iPhone, os campos mantêm a integração com o preenchimento nativo do sistema. A disponibilidade da senha depende do gerenciador e da autorização no aparelho. Senhas não são gravadas pelo aplicativo em localStorage, sessionStorage ou IndexedDB.

A abertura de módulos, a restauração do acesso e a obtenção de token têm limites de espera. Falhas temporárias oferecem recuperação sem apagar armazenamento nem encerrar a sessão. Um controle clássico independente dos módulos apresenta Reabrir aplicativo se a inicialização ficar parada; ele não libera dados ou ações antes da validação do perfil. Um atendimento em execução continua sendo recuperado pelo vínculo registrado no servidor.
