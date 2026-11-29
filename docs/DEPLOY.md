# Publicação do PWA Zanotto

Usar um projeto Railway novo para este PWA. Os serviços de checkout existentes
não são o backend deste sistema. A branch de trabalho é `feat/casa-zanotto-php`;
`main` permanece como base do Danilo.

## Backend separado no Railway

Conectar `TechLoui/pwa-Zanotto`, escolher a branch de homologação e root
`backend/`. O arquivo `backend/railway.json` define `npm start` e healthcheck
`/api/health`. Manter **uma réplica**: o controle de quota e concorrência Artax
é compartilhado dentro do processo, sem coordenação entre réplicas.

Configurar no novo serviço, sem versionar valores privados:

| Variável | Origem/valor |
|---|---|
| `NODE_ENV` | `production` |
| `FIREBASE_SERVICE_ACCOUNT` | JSON privado da conta de serviço Firebase `cutroom-9104a`; a geração feita nesta sessão teve autorização explícita do usuário |
| `FIREBASE_STORAGE_BUCKET` | Bucket real das fotos; conferir no Console |
| `ENCRYPTION_KEY` | Segredo aleatório persistente, pelo menos 32 bytes; manter cópia segura |
| `CORS_ORIGINS` | Origem HTTPS exata do frontend PHP; múltiplas separadas por vírgula |
| `PUBLIC_APP_URL` | URL HTTPS do frontend, sem barra final |
| `API_PUBLIC_URL` | URL HTTPS deste backend, sem `/api` |
| `JOBS_ENABLED` | `false` durante configuração; `true` depois de homologar a integração |
| `SYNC_INTERVAL_MIN` | `5` inicialmente |
| `ARTAX_REQUESTS_PER_MINUTE` | `30` ou menos, reservando margem para o motor que usa as mesmas credenciais |
| `WHATSAPP_DRIVER` | `console` para homologação; `webhook` com provedor configurado |

Demais parâmetros e limites estão em `backend/.env.example`. Não trocar
`ENCRYPTION_KEY` depois de cadastrar integrações sem migrar os segredos existentes.
As credenciais Artax são cadastradas por propriedade na tela Integração Artax e
ficam criptografadas no Firestore. Para a Casa, selecionar o modo existente
`Client ID / Client Secret`: o backend envia os headers `ClientId` e
`ClientSecret`, como o motor atual. O modo API Key continua disponível para
propriedades que já o utilizem. Não gerar, trocar ou revogar chaves na Artax.
O orçamento local do PWA não controla as chamadas feitas pelo motor em outro
processo; manter margem e acompanhar o consumo total da propriedade.

## Firebase existente

Projeto identificado: `cutroom-9104a` (PWA Zanotto). `.firebaserc` apenas associa o
CLI ao projeto. Ainda é necessário configurar e verificar o ambiente real:

1. Habilitar login por e-mail/senha e conferir os domínios autorizados do frontend.
2. Confirmar Firestore, Storage, bucket e permissões da conta de serviço.
3. Publicar regras e índices: `firebase deploy --only firestore,storage`.
4. O primeiro administrador e a Casa já foram criados no projeto real pelo
   bootstrap idempotente `setupCasa.js`. Para revisar/reaplicar, usar
   `CASA_ADMIN_EMAIL` e `CASA_ADMIN_PASSWORD` privados e `npm run setup:casa`;
   gravar somente com `-- --apply`. Nunca colocar senha em commit/log.

Usar o JSON de serviço já preparado e armazená-lo somente nas variáveis privadas
do novo backend. Novas credenciais exigem autorização explícita. A chave Web
pública não é credencial administrativa. As chaves Artax atuais são preservadas.

## Frontend PHP

Publicar `frontend/` em hospedagem PHP com document root `frontend/public/`,
Apache com rewrite ou equivalente. `app/` deve ficar fora da raiz pública.
O Dockerfile existente também permite hospedar PHP em um serviço próprio.
Usar HTTPS para câmera e instalação PWA.

Configurar as variáveis de `frontend/.env.example`. O PHP lê o ambiente ou
`frontend/app/config.local.php`; ele **não carrega `.env` automaticamente**.
Para hospedagem sem injeção de ambiente, copiar `config.local.example.php` para
`config.local.php` e preencher. A configuração Web pública foi conferida no
Console: projeto `cutroom-9104a`, remetente `1098198821885`, app
`1:1098198821885:web:ce3def7da755be10060794`. Copiar a API Key Web diretamente
do Console para a configuração local. Não incluir a service account no PHP.

## Homologação com poucas chamadas

1. Entrar como super admin, cadastrar uma propriedade e logo; abrir a propriedade
   e criar gestor/camareiras. Conferir troca rápida e isolamento entre hotéis.
2. Entrar como gestor/camareira pela mesma tela e verificar os painéis corretos.
3. Cadastrar as credenciais Artax atuais no modo correspondente e executar **uma** sincronização manual.
   Conferir quartos, categorias e estado. O painel lê Firebase, não o Artax.
4. Os motores não usam webhook Artax. A sincronização de cinco minutos detecta
   check-outs e quartos sujos; conferir um caso controlado sem duplicação e depois
   finalizar um ciclo com fotos. Webhook é opcional e o modo legado usa polling.
5. Conferir financeiro, marcação/reversão de pagamento e histórico. Verificar
   falhas de integração pendentes e a recuperação no próximo ciclo.
6. Habilitar rotina de cinco minutos e observar volume antes de reduzir intervalo.

O fluxo público por QR atual não autentica a ocupação/CPF nem agenda horário.
Essas diferenças de requisito estão em `docs/AUDITORIA.md`; não anunciar o QR como
restrito ao hóspede atual antes de implementar esse vínculo.

## Validação local

`npm test` executa testes unitários. `npm run test:e2e` sobe emuladores Firebase e
usa Artax/WhatsApp falsos, sem consumir as APIs de produção. Requer Node 20+,
Java 21+ e dependências instaladas com `npm ci` em `backend/`.
O ambiente de demonstração existente continua disponível no README.

## Compatibilidade futura

O painel Artax consultado em 29/11/2026 avisa que a autenticação antiga deixará de
ser aceita em 01/01/2027. Este trabalho usa as credenciais atuais, conforme pedido,
sem alterar o motor. Uma futura migração precisa ser planejada para todas as
integrações da propriedade; não é executada automaticamente pelo PWA.
