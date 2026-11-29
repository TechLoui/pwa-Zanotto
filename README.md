# App Camareira (multi-empresa)

Evolução da base original em PHP, na branch `feat/casa-zanotto-php`.
Identidade Casa Zanotto por padrão, logo e cores por propriedade e login geral
com direcionamento por perfil. Auditoria do existente e das lacunas em
[docs/AUDITORIA.md](docs/AUDITORIA.md); publicação do backend em projeto Railway
separado em [docs/DEPLOY.md](docs/DEPLOY.md).

O localhost da Casa usa agora o Firebase e as acomodações reais. Operação,
onboarding e pendência de Storage estão em
[docs/AMBIENTE-REAL.md](docs/AMBIENTE-REAL.md). Para iniciar essa API, usar
`npm --prefix backend run dev:real`; os comandos `dev:api`/emuladores abaixo são
exclusivos da demonstração isolada.

| Parte     | Tecnologia                         | Onde roda           |
|-----------|------------------------------------|---------------------|
| Backend   | Node.js + Express + Firebase Admin | Railway (`backend/`) |
| Banco     | Firebase Firestore                 | Firebase            |
| Login     | Firebase Authentication (e-mail/senha) | Firebase        |
| Front     | PHP + JS (PWA instalável)          | `frontend/`         |

## Como funciona

1. O usuário faz login no front (PHP) usando o **Firebase Auth** no navegador.
2. O front chama a **API Node** enviando `Authorization: Bearer <idToken>`.
3. A API valida o token e lê as *custom claims* `role` e `empresaId`.
4. Todo dado de negócio fica em `empresas/{empresaId}/...` — o usuário só acessa a própria empresa.
5. O navegador **não** acessa o Firestore direto (regras bloqueiam tudo); só o backend.

### Perfis
- `super_admin` — dono da plataforma; cadastra empresas. Escolhe a empresa via header `X-Empresa-Id`.
- `gestor` — administra uma empresa (cadastra camareiras etc).
- `camareira` — usuária operacional.

### Firestore
```
empresas/{empresaId}            nome, documento, ativo
empresas/{empresaId}/<modulos>  (quartos, limpezas... a definir)
usuarios/{uid}                  nome, email, role, empresaId, ativo
```

## Fluxo da limpeza

```
check-out (Artax) ─┐
QR do hóspede ─────┼─> limpeza "pendente" ─> camareira inicia ─> "em_andamento" ─> finaliza ─> "concluida" (+ valor)
gestor (manual) ───┘        │                        │                                   │
                       quarto SUJO              EM LIMPEZA                             LIMPO   (cada mudança vai pro Artax)
                       WhatsApp p/ camareira
```

- **Check-out**: rotina `jobs/artaxSync.job.js` roda a cada `SYNC_INTERVAL_MIN` e abre a limpeza pela hora de saída do hóspede.
- **Hóspede**: cada quarto tem um QR (`/q/<token>`) — página sem login com o botão "Solicitar limpeza".
- **Camareira**: faz check-in/check-out do turno (`/api/presenca`). As limpezas são distribuídas por **rodízio justo** entre quem está em turno (`services/distribuicao.js`: menos limpezas no dia; empate → sorteio), dentro da mesma transação que cria a limpeza. Sem ninguém em turno → fila, distribuída no próximo check-in. Recebe WhatsApp (`notificacao.service.js`).
- **Financeiro**: o hotel cadastra o valor por limpeza (padrão + por tipo de quarto). O valor é gravado na limpeza ao concluir; gestor marca como pago.

### Integração Artax (PMS API v1.1)
- **Autenticação**: reutiliza `ClientId` e `ClientSecret` atuais no modo legado, com credenciais criptografadas por propriedade. Também suporta API Key privada em propriedades que já a utilizem. Não gera, troca nem revoga chaves na Artax.
- **Limite**: a Artax documenta 100 req/min e possível desativação em 102. O PWA usa orçamento conservador padrão de 30/min por credencial/processo, cache e deduplicação; reservar margem para as chamadas feitas pelo motor existente.
- **Check-out**: a sincronização de cinco minutos consulta os check-outs, busca detalhes ainda não processados e abre uma limpeza por unidade. Webhook é opcional; a operação inicial usa polling e mantém os webhooks existentes intactos. O modo legado não habilita recebimento de webhook.
- **Rede de segurança** (a cada `SYNC_INTERVAL_MIN`): check-outs do dia (`GET /bookings?status=4&checkout=hoje`), quartos/status (`GET /housekeeping`) e unidades `dirty` sem limpeza aberta.
- **Hóspede/gestor pede limpeza**: `PATCH /housekeeping/units/status` (dirty) + `POST /housekeeping` (ordem de serviço).
- **Camareira finaliza**: `PUT /housekeeping/{unitId}` fecha a ordem (unidade vira clean); se não houver ordem, `PATCH` clean.
- O Artax só tem `dirty`/`clean`; "em limpeza" existe só no app.
- Cálculo do "sujo pela hora de saída": o Artax informa só a **data** de check-out, então o gatilho é a reserva mudar para status **Check-out** (4).

### Firestore (dados por empresa)
```
empresas/{id}/quartos/{quartoId}      numero, tipo, camareiraId, statusLimpeza, statusArtax, artaxId, qrToken, limpezaAtivaId
empresas/{id}/limpezas/{limpezaId}    quartoId, camareiraId, origem, status, solicitadoEm, iniciadoEm, concluidoEm, valor, pago
empresas/{id}/config/financeiro       valorPadrao, valoresPorTipo
empresas/{id}/integracoes/artax       apiKeyEnc (criptografada), clientId?, ativo, ultimoSyncEm, ultimoWebhookEm
empresas/{id}/artax_reservas/{id}     check-outs já processados
empresas/{id}/artax_webhooks/{id}     entregas de webhook recebidas (evita duplicar)
qrcodes/{token}                       empresaId, quartoId
```
Publique os índices: `firebase deploy --only firestore` (usa `firebase.json`).

> 📄 O processo completo, explicado para o hotel, está em [docs/PROCESSO.md](docs/PROCESSO.md).

### Fotos da limpeza
- Camareira tira a foto **pela câmera dentro do app** (`assets/js/camera.js`, getUserMedia — sem opção de galeria; exige HTTPS). A foto sai com carimbo de hotel/quarto/data-hora, em JPEG de até 1600px, e vai para `POST /api/limpezas/:id/fotos`.
- Guardadas no **Firebase Storage** (`empresas/{id}/limpezas/{limpezaId}/…`), só o backend acessa (`storage.rules` bloqueia tudo); exibição por URL assinada de 1h.
- Mínimo de fotos para a camareira finalizar: `GET/PUT /api/limpezas/regras` (`minFotosConclusao`, padrão 1). Gestor finaliza sem foto.
- Ative o Storage no Console do Firebase. Bucket padrão `<project_id>.firebasestorage.app` (ou `FIREBASE_STORAGE_BUCKET`).

## Demonstração local (sem Firebase real)
Precisa de Java e do PHP do XAMPP (`C:\xampp\php\php.exe`). Em três terminais, ou pelo painel de preview do Claude (`.claude/launch.json`):
```powershell
npm --prefix backend run dev:emulators   # Firebase local: Auth, Firestore, Storage
npm --prefix backend run dev:api         # API + Artax de demonstração + dados de exemplo
C:\xampp\php\php.exe -S localhost:8080 -t frontend/public frontend/public/router.php
```
Abra http://localhost:8080. Os acessos (admin, gestora, camareiras) ficam em `backend/dev/ACESSOS-DEV.md`, fora do git.
Os dados somem quando os emuladores param; ao subir a API de novo, os dados de exemplo são recriados.

## Testes
```powershell
cd backend
npm run test:e2e
```
Sobe os emuladores do Firebase (Auth, Firestore, Storage; precisa de Java), um Artax falso e um WhatsApp falso, e percorre o processo inteiro: cadastro, sync do Artax, webhook de check-out, QR do hóspede, fotos, conclusão, financeiro, isolamento entre empresas.

## Endpoints
| Método | Rota                 | Quem                 |
|--------|----------------------|----------------------|
| GET    | `/api/health`        | público              |
| GET    | `/api/auth/me`       | logado               |
| GET/POST | `/api/empresas`    | super_admin          |
| GET/PATCH | `/api/empresas/:id` | super_admin        |
| GET/POST | `/api/usuarios`    | gestor / super_admin |
| PATCH  | `/api/usuarios/:uid` | gestor / super_admin |
| GET    | `/api/quartos`       | gestor |
| POST/PATCH | `/api/quartos`, `/api/quartos/:id` | gestor |
| GET    | `/api/quartos/:id/qr` | gestor (QR em data URL) |
| GET    | `/api/limpezas/ativas`, `/api/limpezas` | logado (camareira: só as dela) |
| POST   | `/api/limpezas/:id/iniciar`, `/concluir` | camareira / gestor |
| POST   | `/api/limpezas`, `/:id/cancelar`, `/:id/atribuir`, `/pagamento` | gestor |
| POST/GET/DELETE | `/api/limpezas/:id/fotos[/:fotoId]` | camareira (dela) / gestor |
| GET/POST | `/api/presenca/eu`, `/checkin`, `/checkout` | camareira |
| GET    | `/api/presenca`, `/api/presenca/turnos` | gestor (painel do turno e histórico) |
| POST   | `/api/presenca/:uid/checkout` | gestor (encerra turno esquecido) |
| GET/PUT | `/api/limpezas/regras` | logado / gestor |
| POST   | `/api/webhooks/artax/:empresaId` | Artax (assinatura HMAC) |
| GET/PUT | `/api/financeiro/config` | gestor |
| GET    | `/api/financeiro/resumo?de=&ate=` | logado (camareira: só o dela) |
| GET/PUT | `/api/integracoes/artax`, POST `/artax/sincronizar` | gestor |
| GET/POST | `/api/publico/quarto/:token[/solicitar-limpeza]` | público (hóspede) |

## Rodando local

### 1. Firebase
- Crie o projeto, ative **Authentication > E-mail/senha** e o **Firestore**.
- Publique `firestore.rules`.
- Use o JSON de serviço já existente do projeto. Não gerar nem rotacionar chaves.

### 2. Backend
```powershell
cd backend
copy .env.example .env   # cole o JSON da service account em FIREBASE_SERVICE_ACCOUNT
npm install
npm run seed:admin       # cria o primeiro super admin
npm run dev
```

### 3. Front
```powershell
cd frontend
copy app\config.local.example.php app\config.local.php   # preencha a config web do Firebase
php -S localhost:8080 -t public public/router.php
```

## Deploy no Railway
- **Backend**: serviço separado, branch `feat/casa-zanotto-php`, root `/backend`, builder `RAILPACK`, start `npm start`, healthcheck `/api/health` e uma réplica. Configurações e variáveis em [docs/DEPLOY.md](docs/DEPLOY.md).
- **Front PHP**: Hostinger, domínio `app.grupozanotto.com.br`, com document root `frontend/public/`, mantendo `app/` fora da raiz pública. Pacote e orientações em [docs/FRONTEND-HOSTING.md](docs/FRONTEND-HOSTING.md). Publicação dos arquivos, DNS e HTTPS pendentes.
- Adicione o domínio do front em Firebase Auth > Configurações > Domínios autorizados.
- Roteiro de homologação em [docs/GUIA-DE-TESTES.md](docs/GUIA-DE-TESTES.md).
- Resultados e pendências em [docs/RELATORIO-DE-TESTES-2026-11-29.md](docs/RELATORIO-DE-TESTES-2026-11-29.md), incluindo a conferência dos 26 status Artax.
- Padrão visual e navegação no celular em [docs/DESIGN-MOBILE.md](docs/DESIGN-MOBILE.md).

## Adicionando um módulo novo (ex.: quartos)
1. `backend/src/routes/quartos.routes.js` com `authenticate` + `resolveTenant`.
2. Use `tenantCollection(req.empresaId, 'quartos')` para ler/gravar.
3. Registre em `routes/index.js`.
4. No front: página em `app/views/pages/`, rota em `public/index.php`, link no menu do layout.
