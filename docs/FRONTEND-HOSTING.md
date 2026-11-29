# Frontend PHP em hospedagem separada

Domínio confirmado: **app.grupozanotto.com.br**, na Hostinger. O backend independente já está publicado em `https://pwa-zanotto-production.up.railway.app`. Health, login, consultas da Casa e CORS foram validados em 29/11/2026; as rotinas Artax seguem pausadas. Este pacote foi preparado localmente; nada foi enviado à Hostinger.

O frontend atual usa o fluxo confirmado da operação: camareira consulta os quartos,
estados e responsáveis e assume a demanda disponível. Não há turno nem rodízio;
o backend confirma a primeira responsável. Fotos e execução alheias continuam
protegidas. Usar o pacote mais recente, com esse mapa e os ajustes de instalação PWA.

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

1. Confira no `app/config.local.php` **do pacote** o `API_URL` do novo backend Railway: `https://pwa-zanotto-production.up.railway.app/api`. O backend já está publicado. Em preparações sem `--api-url`, o marcador `__API_URL_BACKEND__/api` indica uma configuração pendente, e não um endereço de servidor.
2. A configuração Web pública do Firebase já pertence a `cutroom-9104a`. A service account Firebase, credenciais Artax, senhas de usuários e qualquer arquivo do backend ficam fora deste pacote. Não altere o `config.local.php` usado pelo localhost para publicar.
3. O backend já permite `https://app.grupozanotto.com.br` e as origens locais de teste no CORS; `PUBLIC_APP_URL` já usa o domínio final. `API_PUBLIC_URL` aponta para o serviço Railway, sem `/api`.
4. `app.grupozanotto.com.br` já está nos domínios autorizados do Firebase Authentication. Concluir DNS e habilitar HTTPS na hospedagem. HTTPS é necessário para a câmera e instalação do PWA.
5. Depois de definir o document root, confira `/login`, `/quartos`, `/propriedade`, `/servicos`, `/financeiro`, `/whatsapp`, um caminho `/q/...` existente, os assets e o login de um perfil autorizado. `/identidade` redireciona para o perfil da propriedade. As consultas do painel passam pela API Railway; o frontend não grava diretamente no Firestore. A conexão WhatsApp por QR roda no backend; a Hostinger atende a interface PHP.

## Gerar um novo pacote

Na raiz do repositório, com o PHP local disponível:

```powershell
node scripts/package-frontend.mjs
```

O resultado padrão fica em `../output/pwa-frontend-hostinger` e `../output/pwa-frontend-hostinger.zip`, fora do Git. O script não substitui um destino existente. Use `--output` com outra subpasta de `../output` para preparar uma nova revisão; `--api-url` aceita somente a URL HTTPS real do backend, terminada em `/api`; `--domain` permite incorporar o hostname confirmado; `--php` permite indicar outra instalação do PHP.

O empacotamento seleciona os arquivos do frontend por lista permitida. Ele gera uma configuração Web nova, desativa Auth Emulator na cópia de publicação, exclui o roteador de desenvolvimento e verifica que o ZIP contém exatamente o manifesto, inclusive os `.htaccess`. Nenhuma configuração ativa do localhost é alterada e o script não faz upload ou deploy.

O pacote atual inclui o layout arredondado e a família de ícones transparentes
gerados com ImageGen. Imagens e fontes recebem cache de sete dias; as páginas
PHP continuam sem cache. Credenciais administrativas permanecem fora do pacote.

O campo `backendReachabilityVerified: false` do manifesto descreve apenas o
empacotador, que não faz chamadas de rede. A verificação separada do backend
publicado está registrada em [VALIDACAO.md](VALIDACAO.md).

## Instalação do PWA

O manifest usa início/escopo `/`, modo standalone, ícones PNG reais em 192×192 e
512×512 e uma versão maskable. Os ícones de instalação usam o brasão oficial,
com recorte e escala técnicos da imagem existente, sem redesenhar a marca. O
apple-touch-icon tem 180×180. O service worker é registrado mesmo quando o
carregamento dos módulos termina depois do evento load e usa `zanotto-static-v26`.

Os módulos de autenticação usam a mesma URL versionada no login, no bootstrap e
na API. Isso evita carregar o código antigo da sessão a partir do cache depois
de publicar uma revisão. Sessão persistente e relógio dos serviços são retomados
pela validação com o backend ao voltar da suspensão ou reabrir o PWA.

O Chrome local, com perfil persistente e autenticação simulada, aprovou o
manifest, o controle pelo service worker e a elegibilidade de instalação sem
erros. Isso ainda não comprova instalação no domínio público: publicar o PHP,
concluir DNS/HTTPS e conferir no aparelho. O domínio confirmado continua sendo
`app.grupozanotto.com.br`; na última consulta de DNS, ele ainda não resolvia.

No Android/Chrome ou Edge, usar a opção de instalar do navegador quando
disponível. No iPhone, abrir no Safari e adicionar à Tela de Início. Não há APK
ou publicação em loja. As operações continuam dependendo de internet: somente
assets estáticos entram no cache, sem fotos privadas, páginas ou respostas API.

Guia atual: [Equipe, tipos e tarefas direcionadas, revisão v24](EQUIPE-E-TAREFAS.md).
Relatórios: [PDF e produtividade](RELATORIOS-PRODUTIVIDADE.md).

Evidência local atual: [relatórios e produtividade v23](VALIDACAO-RELATORIOS-2026-11-29.json);
[fila por espera e PWA v20](VALIDACAO-ESPERA-LIMPEZA-2026-11-29.json);
[avisos sonoros e PWA v19](VALIDACAO-AVISOS-SONOROS-2026-11-29.json);
[atendimento guiado e PWA v18](VALIDACAO-ATENDIMENTO-GUIADO-2026-11-29.json);
[produtividade por suíte e PWA v10](VALIDACAO-PRECOS-SUITE-2026-11-29.json);
[painel da camareira e PWA v9](VALIDACAO-PAINEL-CAMAREIRA-2026-11-29.json);
[instalação PWA anterior](VALIDACAO-PWA-2026-11-29.json). Referências:
[critérios de instalação do Chrome](https://web.dev/articles/install-criteria) e
[instalação pelo Safari](https://support.apple.com/en-az/guide/iphone/iphea86e5236/26/ios/26).
