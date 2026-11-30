# Intro do Zanotto Hub no PWA mobile

A animação enviada pelo usuário aparece na entrada do aplicativo instalado em um celular, com botão **Pular**, encerramento automático e saída suave para a tela. O vídeo não possui faixa de áudio e é reproduzido com `muted`, `defaultMuted`, volume zero e `playsInline`.

## Mídia

- Fonte: `Gerar_intro_minimalista_animada_…_1ccd9335_1080p.mp4`, fornecida pelo usuário, 1.671.439 bytes, 1080 × 1920, 24 fps, 3,92 s.
- SHA-256 da fonte: `54a44633a0920e87b002be6378e66865335f82b2c4942b445658f88bcab8f61a`.
- Entrega: `frontend/public/assets/video/zanotto-hub-intro-mobile.mp4`, 606.096 bytes, 720 × 1280, H.264 Main / yuv420p, 24 fps, aproximadamente 3,92 s.
- SHA-256 da entrega: `f9c43c32873ff7c32f6e0882860c887a9f39b4ecfedcdcd3284258a1388297f6`.

A preparação com FFmpeg preserva os 94 frames e a proporção, reduz a resolução para entrega mobile, remove a faixa AAC e posiciona o índice MP4 no início (`faststart`). O arquivo original permanece no computador do usuário. A versão publicada contém somente vídeo.

## Quando exibir

O bootstrap `pwa-intro.js` é global e independente dos módulos das abas. Exige dispositivo mobile e modo `standalone`, incluindo `navigator.standalone` do iOS. Navegador comum, PWA desktop e página pública do hóspede não reproduzem a intro. O MP4 só recebe `src` depois da elegibilidade e da verificação inicial da sessão; não é baixado antecipadamente nesses outros contextos.

Uma nova navegação de entrada pode criar uma intenção de abertura. Os redirects internos de login, seleção de propriedade e retomada de trabalho carregam essa intenção por até 60 segundos. A intenção é consumida antes da reprodução. O registro de `sessionStorage` contém somente estado pendente e horário; não armazena conta ou dados operacionais.

Trocar abas, recarregar a página, percorrer o histórico ou voltar de uma suspensão não reinicia a intro. Uma nova entrada de navegação pode exibi-la novamente. A criação/restauração de janelas pelo sistema operacional deve ser conferida no dispositivo físico; não há um evento web que comprove todo tipo de abertura nativa do Android.

## Prioridade da operação

A intro espera `zanotto:resume` inicial, emitido depois da verificação/restauração do atendimento. Se houver trabalho ativo, recuperação de acesso, câmera ou diálogo aberto, ela é ignorada sem solicitar o MP4. Foco de atendimento, suspensão, tela oculta, saída da página ou perda de conexão encerram a reprodução imediatamente.

Autenticação, navegação, feeds, relógios e regras de trabalho não aguardam o vídeo. A intro não altera `body.inert` nem usa um modal na top layer. A tela de recuperação mantém prioridade visual. Notificações operacionais conservam seu funcionamento.

Sem conexão ou com preferência por movimento reduzido, a intro é ignorada. Recusa de autoplay, erro de mídia, demora para iniciar e travamento liberam a interface: limite de início de 1,6 segundo e limite absoluto de 7 segundos. O vídeo normalmente termina antes de 4 segundos.

O MP4 usa cache HTTP versionado. Ele não é pré-carregado pelo service worker e requisições Range/MP4 não passam pelo seu cache; respostas parciais 206 não são armazenadas como arquivos completos. Nenhuma consulta de negócio ou requisição ao Artax é adicionada.

Referências: [autoplay no Chrome](https://developer.chrome.com/blog/autoplay/) e [políticas de vídeo do WebKit](https://webkit.org/blog/6784/new-video-policies-for-ios/).

## Validação em 30/11/2026

- 18 testes novos da intro e 140 testes totais do frontend passaram.
- Sete cenários de interface passaram com o vídeo H.264 real: reprodução/fim, Pular, navegador comum, PWA desktop, redirect de login, SPA e retomada de atendimento ativo sem vídeo.
- Seis verificações de service worker confirmaram ausência de precache do MP4, passagem direta de MP4/Range/API e descarte de respostas parciais 206 do cache.
- O pacote passou na auditoria de 171 arquivos, 170 hashes, 25 arquivos PHP, 91 módulos inline, 19 rotas e 111 assets. O vídeo empacotado é idêntico ao derivado silencioso validado.

A interface foi exercitada em Chrome desktop com simulação mobile/standalone, sem instalação no sistema operacional ou teste em Android físico. Não houve consultas reais de negócio, alterações em quartos ou mutações. O upload do frontend não foi executado pelo agente.
