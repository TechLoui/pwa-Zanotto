# Avisos de serviço de quarto

O arquivo enviado foi preservado em `frontend/public/assets/audio/room-service-bell.mp3` (49.920 bytes; SHA-256 `9deb12e527851dde688268489e25ac75d860c042e9e7213247c92319eb4c3337`).

- **Admin e gestor:** toque quando um novo pedido do hóspede aparecer na propriedade selecionada.
- **Camareira:** toque quando o pedido ficar disponível para aceite, respeitando a antecedência configurada do agendamento.
- O aviso funciona nas páginas internas, inclusive enquanto há outro atendimento em execução. Receber o aviso não inicia, aceita nem troca a demanda atual.
- A primeira consulta em um dispositivo estabelece uma base silenciosa. Pedidos novos depois dela tocam uma vez por lote; IDs já avisados não repetem após recarga. Usuário, propriedade e perfil têm memórias separadas.
- O desbloqueio de som usa um gesto na página. Se necessário, **Ativar som** permite reproduzir o aviso pendente. Não há toque de teste inesperado ao entrar na conta.

O aplicativo precisa estar aberto e visível para consultar a fila e emitir o toque. Ao retornar da suspensão, valida a sessão e consulta os pedidos novamente. Não há push de áudio com aplicativo fechado ou tela bloqueada nesta entrega.

## Consultas e proteção da operação

Uma fila compartilhada atende o painel e o som, com no máximo uma consulta automática a cada 60 segundos por página visível. Atualizações concorrentes usam a mesma promessa; depois de aceitar ou preparar um atendimento, a atualização explícita pode consultar novamente. Falhas recuam por 2, 4 e 5 minutos. Aba oculta, falta de conexão e suspensão de sessão interrompem as consultas e descartam respostas antigas.

Camareiras usam a rota existente `/servico-quarto/fila`, que consulta Firestore e respeita a janela de aceite. Gestão usa a nova rota protegida `/servico-quarto/avisos`: retorna somente ID e situação entre os 100 pedidos mais recentes, com cache de 60 segundos por propriedade e compartilhamento de consultas no backend. Não consulta Artax, hospedagem ou identidade do hóspede. Casos com mais de 100 novos pedidos entre consultas podem exceder a janela de avisos da gestão.

Deduplicação entre abas usa Web Locks quando disponível e memória persistida de IDs. O armazenamento é limitado a 512 IDs recentes por contexto, sem nome, telefone, CPF, credenciais ou conteúdo do pedido. O arquivo MP3 é carregado uma vez por página quando necessário e incluído no cache estático do PWA v19.

## Validação

As contagens são separadas e não devem ser somadas como cenários independentes:

| Verificação | Resultado |
| --- | --- |
| Backend unitário completo | 157 aprovados; inclui 6 do leitor de avisos |
| Feed compartilhado | 12 aprovados |
| Motor de som | 11 aprovados |
| Contexto da API | 10 aprovados |
| Chrome com o MP3 real e APIs de negócio simuladas | 6 cenários aprovados; inclui toque de tela e corrida de aceite |
| Regressão do atendimento guiado | 11 cenários aprovados |

O navegador verificou camareira, gestor e admin, reprodução real via AudioContext, desbloqueio por toque de tela, recarga sem repetição, pedido aceito sem toque, duas abas com um único toque, fila compartilhada e suspensão de consultas. Uma atualização iniciada antes do aceite é descartada; a confirmação exige uma consulta posterior à ação. Os testes não enviaram WhatsApp, não chamaram Artax e não gravaram dados operacionais em produção.

O desbloqueio do áudio ocorre em clique/toque ou teclado, respeitando [as regras de ativação do navegador](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/User_activation).

Para executar os testes dos módulos: `node --experimental-vm-modules --no-warnings --test frontend/test/room-service-sound.test.mjs frontend/test/room-service-feed.test.mjs`.

O registro de publicação e empacotamento desta entrega está em [VALIDACAO-AVISOS-SONOROS-2026-11-29.json](VALIDACAO-AVISOS-SONOROS-2026-11-29.json). O frontend PHP precisa ser enviado à Hostinger; câmera, áudio e instalação física do PWA devem ser conferidos no aparelho de uso.
