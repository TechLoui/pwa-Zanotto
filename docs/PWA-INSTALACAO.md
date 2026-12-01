# Instalação do Zanotto Hub

O **Zanotto Hub** é instalado a partir de `https://app.grupozanottohotelaria.com.br`, com o monograma oficial do Grupo Zanotto Hotelaria. O manifesto mantém a identidade existente (`id`, `start_url` e `scope` iguais a `/`) e a abertura em modo independente. Não é necessário gerar um APK.

## Acesso à instalação

- Login: botão **Instalar aplicativo**, abaixo de entrar.
- Painel no celular: botão **Instalar** ao lado da logo.
- Painel no computador: botão **Instalar aplicativo** no menu lateral. No menu recolhido, permanece o ícone com nome acessível.
- Aplicativo aberto em modo independente ou instalação concluída nesta página: os botões desaparecem.
- Atendimento em execução: o botão fica oculto para preservar a tela do serviço.
- Página pública do QR do hóspede: não apresenta os botões nem o guia da equipe.

O botão solicita a instalação nativa quando o navegador disponibiliza `beforeinstallprompt` ou `navigator.install()`. Quando existe um evento capturado, ele é priorizado por confirmar a disponibilidade de instalar este aplicativo no navegador atual. A API genérica é usada quando não há esse evento. A chamada só acontece após um clique. Recusar não instala nem bloqueia o uso do sistema; o evento antigo não é reutilizado. Um novo evento do navegador permite tentar novamente.

No Chrome Android, quando o navegador ainda não disponibilizou a instalação, o guia informa esse estado. Se a liberação chegar enquanto o guia estiver aberto, ele destaca **Pronto para instalar** e **Instalar agora**, com um novo toque para abrir a confirmação nativa. Não dispara automaticamente uma segunda confirmação e não trata uma instrução de menu como instalação concluída. Uma falha `AbortError` pode representar cancelamento ou impedimento do navegador; a mensagem contempla os dois casos.

Em **Não aparece no Chrome? → Copiar diagnóstico**, a própria pessoa pode copiar versão do navegador, origem da página, contexto HTTPS, manifesto vinculado, estado local do service worker, disponibilidade da API e recebimento do evento. Nenhuma consulta de negócio é feita. O relatório não contém conta, senha, token, configuração Firebase ou endereço da API, e não é enviado automaticamente. Se a cópia for impedida, o texto aparece selecionável na tela.

Quando a instalação nativa não está disponível naquele momento, o botão abre um guia adaptado ao dispositivo. No Android Chrome, o caminho atual é **⋮ → Instalar e criar atalho → Instalar**. Em versões anteriores, os rótulos podem variar. Role o menu do navegador até as opções inferiores. No iPhone, o guia orienta abrir no Safari, compartilhar e adicionar à Tela de Início.

## Funcionamento técnico

O bootstrap clássico `pwa-install.js` é global, carregado com `defer`, independente de Firebase, autenticação, API e módulos das abas. Ele registra `/sw.js` com revalidação sem cache de HTTP, sem aguardar o login ou o evento `load`. A navegação entre abas mantém uma única instância do instalador e do diálogo.

O service worker usa `zanotto-static-v51` e caches por versão do conteúdo. Apenas assets estáticos entram no cache; HTML, respostas da API e páginas privadas continuam pela rede. O vídeo da intro usa cache HTTP do navegador, fora do download antecipado e do cache do service worker, inclusive para respostas parciais Range. O controle de sessão e o contador dos serviços permanecem nos módulos existentes.

O bootstrap `pwa-update.js` confere a versão ao abrir, retomar e voltar à rede, respeitando um intervalo mínimo de um minuto. Com o aplicativo visível, uma verificação periódica ocorre a cada cinco minutos. Ele baixa e verifica os arquivos novos em segundo plano; a troca espera uma janela segura, sem atendimento, câmera, envio de fotos ou formulário em uso. Não consulta Firebase, backend ou Artax para verificar versões. Veja [Atualização automática do PWA](PWA-ATUALIZACAO.md).

O navegador controla a oferta de instalação. Não é possível garantir a posição do item no menu em cada aparelho ou exibir sua confirmação sem suporte e ação da pessoa. Não persistimos uma marca permanente de instalação no armazenamento local, pois ela ficaria incorreta depois de uma desinstalação.

## Verificação e publicação

A auditoria pública de 30/11/2026 encontrou HTTPS válido, manifesto e ícones acessíveis, service worker ativado e nenhum erro de instalabilidade no Chrome com perfil normal isolado. O site publicado ainda não tinha um botão próprio de instalação. O print enviado mostra apenas parte do menu; ele não permite concluir por que a opção não apareceu no aparelho.

Os testes locais usam instalação nativa simulada, incluindo aceite, recusa, erro, novo evento, cliques duplicados, modo independente e falha do registro do worker. A verificação visual usa Chrome no computador com larguras móveis, sem instalar software no sistema operacional. A instalação em um Android físico deve ser conferida depois do upload.

Para publicar, extraia o conteúdo do único `SUBIR-NA-PUBLIC_HTML.zip` diretamente na raiz `public_html` do subdomínio, incluindo `.htaccess`, substituindo os arquivos anteriores. Não crie uma pasta `public` dentro dessa raiz. Reabra o endereço e confira o botão no login. O backend Railway não recebe alterações nesta entrega.

Quem já instalou pode receber uma opção de revisar/aceitar a atualização do nome e do ícone no Chrome. Foram usadas URLs novas para os ícones e mantidos manifesto, origem e `id`, permitindo atualizar o aplicativo existente. O consentimento e a aplicação da identidade no aparelho são controlados pelo navegador. Consulte [Identidade do Zanotto Hub](ZANOTTO-HUB-PWA.md).

A intro silenciosa de abertura é exclusiva do PWA mobile. Os detalhes de reprodução, retomada de trabalho e mídia estão em [Intro do PWA](INTRO-PWA-MOBILE.md).

## Referências

- [Instalar apps da Web no Chrome Android](https://support.google.com/chrome/answer/9658361?co=GENIE.Platform%3DAndroid&hl=pt-BR).
- [Critérios de promoção de instalação](https://web.dev/articles/install-criteria).
- [Guia atual de instalação do Chrome](https://developer.chrome.com/docs/modern-web-guidance/guides/pwa/install-web-app).
- [Adicionar um site à Tela de Início no iPhone](https://support.apple.com/pt-br/guide/iphone/iph42ab2f3a7/ios).
