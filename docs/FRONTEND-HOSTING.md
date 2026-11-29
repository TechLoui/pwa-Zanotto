# Frontend PHP em hospedagem separada

Domínio informado: **app-grupozanotto.com.br**, ainda pendente de confirmação. O backend deste sistema será um serviço independente no Railway, no endereço reservado `https://pwa-zanotto-production.up.railway.app`. O serviço ainda está preparado para deploy; sua disponibilidade não foi validada. Este pacote foi preparado localmente; nada foi enviado à hospedagem.

## Estrutura de publicação

Use PHP 8.3 ou superior com Apache/LiteSpeed e rewrite habilitado. A raiz pública deve apontar para `public/`:

```text
diretorio-da-aplicacao/
├── app/                    privado, fora do document root
│   ├── .htaccess
│   ├── config.php
│   ├── config.local.php    gerado: apenas configuração Web pública
│   ├── includes/
│   └── views/
└── public/                 document root do domínio
    ├── .htaccess
    ├── index.php
    ├── assets/
    ├── manifest.webmanifest
    └── sw.js
```

Se a hospedagem usar o nome fixo `public_html`, coloque `app/` como **irmão** de `public_html` e envie somente o conteúdo de `public/` para dentro de `public_html`. O `index.php` continuará encontrando `../app/config.php` sem alteração:

```text
diretorio-do-dominio/
├── app/
└── public_html/            conteúdo do public/ do pacote
```

Não coloque `app/` dentro de `public/` ou de `public_html`. `INSTALACAO.md` e `MANIFEST.json` servem para conferência local; envie somente as árvores `app/` e `public/` aos destinos acima. Preserve os arquivos `.htaccess`, inclusive ao extrair o ZIP.

## Configuração antes da publicação

1. Confira no `app/config.local.php` **do pacote** o `API_URL` do novo backend Railway: `https://pwa-zanotto-production.up.railway.app/api`. O endereço foi reservado, mas o backend ainda precisa ser implantado e validado antes de publicar o frontend. Em preparações sem `--api-url`, o marcador `__API_URL_BACKEND__/api` indica uma configuração pendente, e não um endereço de servidor.
2. A configuração Web pública do Firebase já pertence a `cutroom-9104a`. A service account Firebase, credenciais Artax, senhas de usuários e qualquer arquivo do backend ficam fora deste pacote. Não altere o `config.local.php` usado pelo localhost para publicar.
3. No backend Railway, configure `CORS_ORIGINS=https://app-grupozanotto.com.br` e `PUBLIC_APP_URL=https://app-grupozanotto.com.br`. `API_PUBLIC_URL` deve ser a origem real desse backend, sem `/api`. Se houver outras origens autorizadas, preserve-as na lista de CORS.
4. Confira `app-grupozanotto.com.br` nos domínios autorizados do Firebase Authentication e habilite HTTPS na hospedagem. HTTPS é necessário para a câmera e instalação do PWA.
5. Depois de definir o document root, confira `/login`, `/quartos`, `/identidade`, um caminho `/q/...` existente, os assets e o login de um perfil autorizado. As consultas do painel passam pela API Railway; o frontend não grava diretamente no Firestore.

## Gerar um novo pacote

Na raiz do repositório, com o PHP local disponível:

```powershell
node scripts/package-frontend.mjs
```

O resultado padrão fica em `../output/pwa-frontend-hostinger` e `../output/pwa-frontend-hostinger.zip`, fora do Git. O script não substitui um destino existente. Use `--output` com outra subpasta de `../output` para preparar uma nova revisão; `--api-url` aceita somente a URL HTTPS real do backend, terminada em `/api`; `--domain` permite incorporar o hostname confirmado; `--php` permite indicar outra instalação do PHP.

O empacotamento seleciona os arquivos do frontend por lista permitida. Ele gera uma configuração Web nova, desativa Auth Emulator na cópia de publicação, exclui o roteador de desenvolvimento e verifica que o ZIP contém exatamente o manifesto, inclusive os `.htaccess`. Nenhuma configuração ativa do localhost é alterada e o script não faz upload ou deploy.
