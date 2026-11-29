# Auditoria funcional e preparação para produção

**Leitura do estado atual:** o inventário e o diagnóstico inicial abaixo são
históricos. Login/Firebase, backend Railway, catálogo/financeiro, WhatsApp próprio
e QR com hospedagem validada/agenda foram implementados nas rodadas posteriores.
A [consolidação dos fluxos](RELATORIO-DE-TESTES-2026-11-29.md#estado-consolidado-dos-fluxos)
registra o estado atual e as pendências que continuam abertas.

**Correção operacional do usuário:** não há turno nem rodízio. A camareira entra,
consulta todos os quartos da propriedade com estados/responsáveis e assume uma
demanda disponível. A primeira confirmação no servidor vence. A pendente assumida
e a execução em andamento aparecem separadamente; fotos e execução continuam
restritas à responsável. O [processo atual](PROCESSO.md) substitui as descrições
iniciais de check-in/rodízio abaixo.

**Painel pessoal da camareira:** Início, Quartos, Histórico, Valores e pedidos
dos hóspedes foram refinados para celular. Valores oferece os próprios saldos
a receber/recebidos e lançamentos, sem acesso a preços ou registro de pagamentos.
A autorização por UID/propriedade permanece no backend. O [relatório atual](RELATORIO-DE-TESTES-2026-11-29.md)
registra 239 testes backend e 58 cenários de interface aprovados.

**Atualização do ambiente real:** o localhost foi conectado ao projeto
`cutroom-9104a`, com uma única Casa Zanotto, administrador real e 26 acomodações
da Artax. O usuário autorizou uma nova credencial Firebase; as credenciais Artax
foram preservadas. O Blaze foi concluído e o Storage real passou em upload,
leitura privada, exclusão e conclusão pela camareira, em dados temporários sem
Artax. Estado atual em [AMBIENTE-REAL.md](AMBIENTE-REAL.md); as observações
iniciais de configuração abaixo registram o diagnóstico anterior à implantação.

Data: 29/11/2026. Repositório: `TechLoui/pwa-Zanotto`.

O projeto já possui uma base funcional de gestão de limpeza com separação por
propriedade. Ainda existem diferenças entre o comportamento implementado e o
contexto apresentado nos áudios. A configuração de produção também precisa ser
concluída antes de considerar o sistema pronto para uso real.

O inventário combina leitura do código, testes locais e consultas autenticadas
aos consoles. Os áudios servem como referência de requisitos; a transcrição
privada não integra o repositório. A homologação com os serviços reais permanece
pendente.

## Escopo do pedido e das referências

O pedido escrito solicita revisar o projeto, aplicar a identidade da Casa Zanotto,
permitir identidade por propriedade com cores extraídas da logo, preservar a troca
rápida de propriedade, oferecer login geral com direcionamento por perfil e
preparar Firebase, Artax e backend no Railway com economia de requisições.

Restrição atual do usuário: usar as credenciais **ClientID/ClientSecret já
existentes**, sem gerar, rotacionar ou revogar chaves. O PWA seguirá inicialmente
sem webhook, preservando a configuração do motor de reservas.

Os áudios acrescentam referências sobre serviços de limpeza e arrumação,
cronômetro e métricas de tempo, comprovação fotográfica, pagamentos e solicitações
do hóspede por QR com CPF e horário. Esses pontos estão separados abaixo para que
a existência da base atual não seja confundida com a conclusão de todo o escopo.

## Inventário do código existente

| Área | O que já existe | Evidência principal |
|---|---|---|
| Arquitetura | Backend Node/Express com Firebase Admin; frontend PHP/JavaScript instalável como PWA | `backend/src/app.js`, `frontend/public/index.php`, `frontend/public/sw.js` |
| Acesso | Firebase Auth por e-mail/senha; perfis `super_admin`, `gestor` e `camareira`; autorização no backend | `backend/src/middlewares/auth.js`, `frontend/public/assets/js/auth.js` |
| Propriedades | Empresas com usuários e dados próprios; super admin escolhe a empresa pelo cabeçalho `X-Empresa-Id` | `backend/src/routes/empresas.routes.js`, `backend/src/config/firebase.js` |
| Usuários | Cadastro e administração de usuários, telefone e ativação/desativação | `backend/src/services/usuarios.service.js`, `frontend/app/views/pages/usuarios.php` |
| Quartos | Cadastro, importação Artax, situação de limpeza e QR individual revogável | `backend/src/services/quartos.service.js`, `frontend/app/views/pages/quartos.php` |
| Distribuição | Rodízio entre camareiras em turno, com contagem diária; fila quando ninguém está disponível; troca manual antes de iniciar | `backend/src/services/distribuicao.js`, `backend/src/services/presenca.service.js`, `backend/src/services/limpezas.service.js` |
| Operação | Estados pendente, em andamento, concluída e cancelada; uma limpeza ativa por quarto; transações Firestore | `backend/src/services/limpezas.service.js` |
| Fotos | Câmera no navegador, redução e carimbo da imagem; armazenamento privado; URLs temporárias; mínimo configurável | `frontend/public/assets/js/camera.js`, `backend/src/services/fotos.service.js`, `backend/src/services/operacao.service.js` |
| Financeiro | Valor padrão ou por categoria de quarto; valor gravado ao concluir; total, pago e a pagar por camareira e período | `backend/src/services/financeiro.service.js`, `frontend/app/views/pages/financeiro.php` |
| Pagamentos | Gestor pode marcar como pago ou não pago em lote; transação atômica aceita somente concluídas e preserva eventos com autor e data | `backend/src/services/limpezas.service.js`, `frontend/app/views/pages/limpezas.php` |
| Artax | Importação de quartos, check-outs, webhook, abertura/encerramento de ordem e atualização de situação | `backend/src/services/artax/adapter.js`, `backend/src/services/integracao.service.js`, `backend/src/jobs/artaxSync.job.js` |
| WhatsApp | Mensagem montada pelo backend e envio opcional para webhook de provedor; modo console para desenvolvimento | `backend/src/services/notificacao.service.js` |
| Hóspede | Página pública por QR com observação e botão para solicitar limpeza | `backend/src/routes/publico.routes.js`, `frontend/app/views/pages/hospede.php` |
| Testes | Suíte de fluxo com emuladores Firebase, Artax falso e WhatsApp falso; testes unitários do cliente Artax e suíte de auditoria financeira nesta branch | `backend/test/fluxo.e2e.test.js`, `backend/test/artax.unit.test.js`, `backend/test/financial-audit.e2e.test.js` |

## Alterações observadas nesta branch

As alterações de código lidas durante esta auditoria incluem:

- Identidade Casa Zanotto na interface, no login e no painel; recursos de logo e
  composição visual; tela de identidade por propriedade.
- Preparação de logo no navegador, extração de cor predominante, ajuste de
  contraste, compactação e validação de formato/tamanho no backend.
- Persistência de marca na propriedade e aplicação das cores/logo ao contexto
  selecionado; nova rota de marca e apresentação da marca no acesso por QR.
- Validação de propriedade ativa no backend, além da identificação pelo token ou
  seleção do super admin.
- Proteções Artax: orçamento compartilhado pela mesma credencial dentro do processo,
  espaçamento das chamadas, cache curto de GET, reaproveitamento de consultas
  simultâneas, prazo de fila, tratamento de `Retry-After` e pausa em falhas de
  autenticação.
- Bloqueio de sincronizações concorrentes/repetidas e intenções de sincronização
  gravadas no Firestore para reconciliar falhas de atualização do quarto no Artax.
- Suporte ao modo legado `ClientId`/`ClientSecret` no backend, reutilizando as
  credenciais atuais. A tela de integração apresenta somente status, logs e
  métricas do PWA. A suíte cobre esse modo; a homologação do ciclo operacional
  com os serviços reais ainda está pendente.
- Associação local do Firebase ao projeto `cutroom-9104a` em `.firebaserc`.
- Pagamento com booleano validado, limite de 200 itens, validação de conclusão
  antes de qualquer gravação e histórico em
  `empresas/{empresaId}/limpezas/{limpezaId}/pagamentos/{eventoId}`. Cada evento
  preserva `autorId`, `registradoEm`, `pagoAnterior` e `pagoNovo`; requisições que
  repetem o estado atual não geram outro evento. A reversão continua disponível.

## Validações executadas na sessão

Validação final em **29/11/2026**, no fuso `America/Sao_Paulo`; o trabalho começou
na noite de 28/11/2026.

- **Suíte completa final: 71 testes aprovados, nenhuma falha**, em ambiente local.
- **Interface no navegador:** login de admin, gestor e camareira, troca de
  propriedade e layout móvel de 390 × 844 aprovados.
- **Logo real processada por `prepareLogo` no navegador:** 650.018 → 41.727 bytes;
  cor extraída `#c34300`, contraste 5,093:1. A seleção automatizada no seletor de
  arquivos foi bloqueada pela permissão da extensão; o processamento da imagem
  real foi testado localmente. O fluxo completo pelo seletor permanece sem essa
  verificação automatizada.

Na suíte financeira dedicada, os sete testes aprovaram reversão com histórico,
autor do token, validação estrita, atomicidade, permissões e isolamento. Cinco
chamadas concorrentes iguais geraram um evento; 200 alterações com eventos foram
confirmadas e um lote de 201 foi rejeitado. As fixtures são exclusivas, sem reset
global dos emuladores. Esses resultados não equivalem a uma implantação pronta
para produção.

## Diferenças funcionais em relação aos áudios

| Referência | Situação real | Trabalho que ainda falta |
|---|---|---|
| Limpeza e arrumação como serviços distintos | Implementado catálogo por propriedade e seleção na gestão/QR; tipo preservado nas tarefas, notificações e relatórios | Homologar os serviços reais com a operação; [guia](SERVICOS-FINANCEIRO.md) |
| Preço de cada tipo de serviço | Casa configurada com quatro famílias de suíte para Limpeza/Arrumação; oito tarifas, 26 quartos cobertos; nome/preço ficam registrados na solicitação | Tabela fornecida pelo usuário aplicada; categorias desconhecidas exigem conferência e registros anteriores preservam o valor |
| Camareira escolhe e assume quarto | Mapa compartilhado por propriedade, responsável visível e aceite atômico pela primeira camareira; vale para limpezas internas e pedidos agendados, sem turno/rodízio | Assumir não inicia a execução nem altera o PMS; início continua separado |
| Amarelo assim que a limpeza é assumida | A pendente atribuída continua com quarto `sujo`; amarelo (`em_limpeza`) aparece quando inicia | Definir se "atribuída/assumida" terá estado e cor próprios, separados da execução |
| Cronômetro visível na execução | HH:mm:ss baseado no início persistido, referência do servidor e relógio monotônico entre sincronizações; retoma após fechar/reabrir; histórico usa início/fim | Mínimo por serviço é fixado ao iniciar e validado no backend; Casa usa cinco minutos para Limpeza/Arrumação |
| Tempo médio por camareira/serviço | Não há cálculo ou relatório de duração; há apenas timestamps e contagens | Calcular duração de execuções válidas e médias por pessoa, período e serviço; separar espera até início de tempo efetivo de execução |
| Tempo e faixa horária em que o quarto ficou sujo | Não há histórico de transições do quarto nem intervalos persistidos de sujeira | Registrar entrada/saída de cada estado e origem da mudança; definir como representar atrasos de detecção quando a mudança vem de consulta periódica ao Artax |
| Até três fotos | Upload funciona, mas `MAX_FOTOS` é **10** e o mínimo padrão é **1** | Alinhar a regra de máximo com o limite de três descrito no áudio; manter mínimo e exceção do gestor explícitos |
| Admin solicita serviço a pessoa específica | A abertura fica sem responsável; gestão pode corrigir a atribuição pendente, sem rodízio | A escolha inicial direta de uma pessoa continua separada da demanda disponível assumida pela camareira |
| Pagamento reversível | **Implementado e reforçado nesta branch**: pago/não pago, apenas concluídas, booleano estrito, limite de 200 itens e transação atômica; chamadas repetidas não duplicam eventos | A interface já permite reversão; motivo/comprovante podem ser acrescentados se necessários à operação |
| Histórico permanente de recebimentos e reversões | Gravado em subcoleção por execução e apresentado na gestão financeira, com autor, data e estados anterior/novo | Homologar o uso com os responsáveis financeiros; pagamentos bancários não são efetuados pela plataforma |
| Identificação do titular da hospedagem atual | Implementada confirmação de telefone/e-mail do titular, status hospedado, datas e unit_id no PMS; grant curto, identificadores opacos e revalidação para ações | CPF não é retornado pela API atual; confirmação tem até aproximadamente 40 segundos de observação em cache |
| Horário escolhido dentro de faixa do admin | Implementada agenda por propriedade, horário em Brasília, pedidos separados das execuções, aceite pela primeira camareira e lembrete | Configurar horários/serviços reais na gestão e parear WhatsApp para envio; [guia](SERVICO-DE-QUARTO.md) |
| WhatsApp conectado por QR | Implementado disparador próprio com sessão WhatsApp Web, tela de QR e credenciais criptografadas por propriedade | Parear o número pelo celular e validar recebimento real; o aviso ainda abre a raiz do app. [Guia](WHATSAPP.md) |

## Economia de requisições e limites atuais

O painel consulta a própria API e o Firestore. A atualização visual do painel não
precisa consultar o Artax a cada navegador aberto. A leitura do PMS é concentrada
no backend. **Webhook não é obrigatório:** a sincronização padrão a cada cinco
minutos detecta check-outs e quartos sujos. Essa será a operação inicial; webhook
é uma opção futura para reduzir a latência, sem substituir a rotina periódica.

O cliente Artax desta branch usa, por padrão, até 30 chamadas por minuto por credencial
no mesmo processo, com espaço entre chamadas, cache de GET de dez segundos e
deduplicação de consultas simultâneas. O detalhe da reserva não é mantido no cache
para não ocultar uma mudança recebida por webhook. Escritas não são repetidas
automaticamente pelo cliente HTTP; a reconciliação trata as intenções pendentes
usando o estado atual do quarto.

Limitações operacionais que permanecem:

- O orçamento é **em memória e por processo**. Para a configuração atual,
  executar uma réplica do backend. Várias réplicas, workers ou outros sistemas
  usando a mesma credencial exigem orçamento compartilhado externamente.
- O limite local de 30 reserva margem para o motor diante da
  [documentação oficial Artax](https://artaxnet.com/developer/documentation),
  consultada na sessão: acima de 100 requisições em 60 segundos retorna `429`;
  chegar a 102 pode desabilitar a chave. Homologar os endpoints com as credenciais
  existentes e considerar também o consumo do motor de reservas que as utiliza.
- Paginação, check-outs e pendências consomem chamadas. Monitorar volume e latência
  antes de reduzir o intervalo de sincronização.
- A sincronização periódica observa mudanças entre consultas; não garante
  atualização instantânea de todo evento. O painel se atualiza a cada minuto.
- O resumo financeiro ainda lê as limpezas concluídas do período e agrupa em
  memória; filtros por camareira também são aplicados em memória. Com crescimento
  do histórico, adotar consultas indexadas/agregados e paginação para economizar
  leituras do Firestore.
- O histórico de limpezas limita a consulta a 1.000 registros antes de alguns
  filtros em memória. Relatórios extensos precisam de paginação para não omitir
  resultados além desse limite.

## Pendências concretas para produção

### Firebase

O projeto existente identificado na sessão é `cutroom-9104a`. A consulta ao Console
durante a sessão não encontrou usuários cadastrados. A associação em `.firebaserc`
não configura credenciais do servidor nem cria contas automaticamente. A conta
de serviço `firebase-adminsdk-fbsvc@cutroom-9104a.iam.gserviceaccount.com` existe;
a pendência é receber/localizar o **JSON existente do usuário**, mantido fora do
Git. Não será gerada outra chave.

Ainda é necessário confirmar/configurar:

1. Authentication com e-mail/senha, aplicativo Web e domínio autorizado do frontend.
2. Credencial de serviço do backend em `FIREBASE_SERVICE_ACCOUNT`, mantida fora do
   Git, e configuração pública Web nas variáveis do frontend.
3. Firestore e publicação de regras/índices de `firebase.json`,
   `firestore.rules` e `firestore.indexes.json`.
4. Storage para fotos, nome real do bucket em `FIREBASE_STORAGE_BUCKET`, regras
   privadas e permissões para gerar URLs assinadas.
5. Primeiro super admin com perfil/claims válidos; depois propriedade, gestor e
   camareiras. O script `backend/src/scripts/seedAdmin.js` já existe.

Não se deve confundir o sucesso dos emuladores com a conclusão dessas etapas no
projeto real.

### Artax

O checkout existente usa cabeçalhos **`ClientId` e `ClientSecret`**, conforme
`server/src/artaxnet.js` do projeto de checkout. O PWA originalmente usava API Key
PMS como Bearer; o suporte aos cabeçalhos legados foi acrescentado e validado para
usar somente as credenciais atuais. São mecanismos distintos, tratados
explicitamente pelo cliente de integração.

Na [página autenticada de API Artax](https://artaxnet.com/developer/api), a Casa
Zanotto apresentou `clientId`/`clientSecret` legados, com aviso de que deixarão de
ser aceitos em **01/01/2027**. Esse prazo do fornecedor permanece registrado;
nenhuma criação, rotação ou revogação de chave está autorizada nesta tarefa.

Os motores não usam webhook Artax, conforme esclarecido pelo usuário. Há uma
configuração antiga e inativa no painel: **Rota única** aponta para
`https://motor-villazanotto-production.up.railway.app/` e aparece como **NÃO
VALIDADO**. A configuração foi preservada. A conexão do novo PWA exige coordenar
o roteamento por evento ou fan-out apenas se o webhook for adotado futuramente.
O PWA seguirá por consulta periódica, sem trocar esse destino. A documentação
oficial confirmou Bearer e HMAC com timestamp para o mecanismo moderno; isso não
obriga sua ativação no fluxo legado escolhido.

Falta homologar o acesso legado aos endpoints utilizados, com poucas chamadas:
importação de quartos, detecção periódica de check-out e ciclo controlado de
limpeza. Preservar o `ENCRYPTION_KEY` existente ao gravar/ler credenciais
criptografadas; sua troca impediria a leitura dos segredos já armazenados.

### Railway e frontend

O PWA deve utilizar um **projeto/serviço próprio**, separado do backend de checkout
da Casa Zanotto. O backend deste repositório usa root `backend/`, `npm start` e
healthcheck `/api/health`, configurados diretamente no novo serviço Railway
com builder `RAILPACK`. O arquivo legado `backend/railway.json` foi removido;
os parâmetros atuais estão em `docs/DEPLOY.md`.

Preparar variáveis privadas Firebase/criptografia e URLs públicas
(`CORS_ORIGINS`, `PUBLIC_APP_URL`, `API_PUBLIC_URL`), manter uma réplica e conectar
o repositório/branch de implantação. Definir o destino do frontend PHP e apontar
`API_URL` para o backend correto; o repositório também contém Dockerfile para o
frontend, caso ele seja hospedado como serviço separado.

HTTPS e domínio final precisam estar ativos para câmera/PWA e nos domínios
autorizados do Firebase. Após publicar, verificar login de cada perfil, troca de
propriedade, marca, QR, câmera, fotos privadas e isolamento entre propriedades.

### Notificações e operação

Escolher e configurar o provedor WhatsApp, política de retenção das fotos e
observabilidade das falhas de integração. O driver padrão apenas escreve no log.
Uma resposta de limpeza criada não comprova entrega de WhatsApp nem atualização
imediata no PMS; as pendências Artax devem ser acompanhadas até reconciliar.

## Ordem recomendada de conclusão

1. Concluir configuração real de Firebase, identidade por propriedade e login;
   validar os perfis e o isolamento com usuários de homologação.
2. Homologar Artax com os ClientID/ClientSecret existentes e sincronização a cada
   cinco minutos, sem webhook; publicar backend separado no Railway e frontend
   em HTTPS, usando o JSON Firebase existente.
3. Fechar as diferenças operacionais: serviço/arrumação, atribuição, regras de foto,
   métricas de tempo agregadas; cronômetro e histórico financeiro já existem.
4. Concluir autenticação do hóspede por ocupação/CPF e agenda antes de apresentar
   o QR público como um fluxo restrito ao hóspede atual.
5. Integrar WhatsApp e validar o ciclo completo em uma propriedade antes de ampliar.
