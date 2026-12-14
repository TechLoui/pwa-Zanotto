# Publicar o aplicativo na Hostinger

Domínio: **https://app.grupozanottohotelaria.com.br/**.
Backend: **https://pwa-zanotto-production.up.railway.app/api**.

## Enviar para a public_html

O pacote atual é a pasta completa **../output/ZANOTTO-HUB-PUBLIC_HTML**, sem ZIP. Ela contém os arquivos diretamente na raiz, sem uma pasta public/ intermediária. Use PHP 8.3 ou superior na Hostinger, com Apache/LiteSpeed e rewrite habilitado.

A versão v38 mantém a sessão e a estrutura do painel entre abas. Substitua o conjunto completo de PHP e assets; os módulos `page-router.js` e `page-scope.js` fazem parte do pacote. Detalhes e validação em [PERFORMANCE-NAVEGACAO-V38.md](PERFORMANCE-NAVEGACAO-V38.md).

A atualização v39 centraliza os ícones de fechar nos botões circulares de todos os modais e menus, preservando seus tamanhos, rótulos acessíveis e ações.

A versão v40 herda as permissões administrativas do tipo de funcionário, com gestão e abas autorizadas. Publique o pacote completo depois do backend correspondente. O campo individual antigo não concede acesso. Consulte [GESTAO-POR-TIPO.md](GESTAO-POR-TIPO.md).

A versão v41 separa o destino do serviço em dois cards: **Para todas** ou **Direcionada**. A seleção é obrigatória; o segundo modo exige uma camareira válida. Consulte [DESTINO-DOS-SERVICOS.md](DESTINO-DOS-SERVICOS.md).

1. Abra a pasta pública **desse subdomínio** no gerenciador de arquivos da Hostinger.
2. Envie **todo o conteúdo** de ZANOTTO-HUB-PUBLIC_HTML para a public_html vazia desse subdomínio. Não envie a pasta externa como subpasta e não envie apenas os arquivos alterados. Inclua os arquivos ocultos.
3. Confira que index.php e .htaccess ficaram imediatamente dentro da public_html, ao lado de assets/ e app/. Preserve os arquivos ocultos.
4. Deixe `app-version.json` para o fim do envio. Abra o domínio e /login. Depois confira o login e a instalação no celular. Pastas devem ter permissão 755 e arquivos 644; não use 777.

Estrutura final:

    public_html/                  raiz pública do subdomínio
    ├── .htaccess                 entrada, rotas e proteção de app/
    ├── index.php
    ├── manifest.webmanifest
    ├── sw.js
    ├── app-version.json         descritor público da atualização automática
    ├── assets/
    └── app/                      acesso HTTP bloqueado nos dois .htaccess
        ├── .htaccess
        ├── config.php
        ├── config.local.php      apenas configuração Web pública
        ├── includes/
        └── views/

Não é necessário mudar o document root nem separar arquivos fora da public_html. Os caminhos PHP e de assets são ajustados automaticamente na cópia de publicação. INSTALACAO.md e MANIFEST.json são arquivos de conferência bloqueados por HTTP.

O erro observado em 29/11/2026 era: raiz com HTTP 403, /index.php ausente (404) e frontend presente dentro de /public/. Este pacote resolve a estrutura de arquivos. Se a raiz continuar em 403 após extrair, confira se o gerenciador abriu a pasta pública correta do subdomínio e se index.php realmente está nela.

## Configuração e segurança

O pacote já contém o endereço HTTPS da API e a configuração Web do Firebase cutroom-9104a. Não contém senhas, service account, credenciais Artax, backend, node_modules, emulador de autenticação ou roteador de desenvolvimento.

O backend deve permitir https://app.grupozanottohotelaria.com.br em CORS_ORIGINS, mantendo as origens existentes. PUBLIC_APP_URL deve usar esse domínio para os links de QR e WhatsApp. API_PUBLIC_URL continua no Railway. O mesmo hostname deve constar nos domínios autorizados do Firebase Authentication. Esses ajustes não alteram chaves nem os estados dos quartos.

HTTPS é necessário para câmera e PWA. Após publicar, confira /login, /demandas, /historico, /servicos, /relatorios, /financeiro, /whatsapp e um QR existente. A interface consulta o backend; o PHP da Hostinger não usa uma service account nem grava diretamente no Firestore.

## Gerar o pacote

Na raiz do repositório:

    node scripts/package-frontend.mjs --api-url https://pwa-zanotto-production.up.railway.app/api --domain app.grupozanottohotelaria.com.br

O resultado padrão é a pasta ../output/SUBIR-NA-PUBLIC_HTML e seu ZIP ao lado, fora do Git. O script recusa substituir um destino existente. --output aceita uma nova subpasta de ../output; --php permite outra instalação PHP.

O manifesto registra hashes, origem e raiz de publicação. O ZIP inclui .htaccess e é conferido contra a lista de arquivos gerada. O script não faz upload.

## PWA e versão atual

O aplicativo se chama Zanotto Hub e usa o monograma oficial do Grupo Zanotto Hotelaria. A versão estática atual é zanotto-static-v51, com versões de conteúdo identificadas automaticamente. O manifest mantém id, escopo e início /, com novos ícones 192×192, 512×512 e maskable. No Android, instale pelo Chrome/Edge; no iPhone, Safari → Adicionar à Tela de Início. Para quem já instalou, o Chrome pode solicitar a revisão/aceite da atualização do nome e do ícone.

O pacote anuncia uma nova versão em `app-version.json`, enviado por último no ZIP. O PWA baixa os arquivos e aplica a versão quando não houver atendimento, câmera ou formulário em uso. Não é necessário reinstalar. A primeira publicação desse mecanismo exige uma nova abertura/navegação para carregar o atualizador nos aplicativos antigos. Depois disso, a verificação acontece ao abrir/retomar e periodicamente enquanto visível. Não substitua apenas `sw.js` ou o descritor: publique o pacote completo. Veja [Atualização automática do PWA](PWA-ATUALIZACAO.md).

O pacote inclui `assets/video/zanotto-hub-intro-mobile.mp4`, com tipo `video/mp4` e cache HTTP. A intro só é solicitada pelo PWA mobile na entrada inicial elegível. O MP4 e requisições Range passam direto para a rede/cache HTTP; não entram no precache obrigatório do service worker.

Somente assets estáticos entram no cache. Páginas, fotos privadas e respostas API continuam na rede. A sessão persistente e a execução são revalidadas ao voltar da suspensão. Não há nova consulta Artax por trocar filtros locais.

O painel comum tem Demandas e Histórico. A Camareira Adm tem Governança, Admin e Histórico. A gestão de recorrências, o cancelamento direto com justificativa e a prioridade por check-in estão descritos em [Rotinas e governança](ROTINAS-E-GOVERNANCA.md). Os PDFs v29 documentam a navegação anterior e não substituem os guias atuais.
