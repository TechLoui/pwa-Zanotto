# Casa Zanotto no localhost

Atualizado em 29/11/2026. O ambiente local passou a usar os dados reais da Casa,
sem emuladores na configuração ativa.

O administrador usa `zanotto@admin.com`, com a senha definida pelo usuário e
armazenada apenas nos arquivos privados locais. O UID e as permissões originais
foram preservados. A validação completa desta rodada está no
[relatório de testes de 29/11](RELATORIO-DE-TESTES-2026-11-29.md).

## Serviços e dados

- Frontend PHP em `http://localhost:8080`, com a configuração Web do projeto
  Firebase `cutroom-9104a` e sem Auth Emulator.
- Frontend local apontando para a API publicada no Railway. O backend em
  `http://localhost:3000` é uma opção de execução local com `npm run dev:real`
  em `backend/`; não é a API usada pela configuração ativa do frontend.
- Configuração privada em `backend/.env.real`; configuração Web local em
  `frontend/app/config.local.php`. Ambos são ignorados pelo Git.
- Uma única propriedade real, `Casa Zanotto`, com logo oficial e um administrador
  de plataforma. Não foram criadas camareiras, pagamentos ou tarefas fictícias.
- 26 acomodações reais importadas da Artax. A consulta inicial identificou
  18 sujas e 8 limpas. A importação inicial não escreveu na Artax.
- Credenciais Artax atuais, no modo `ClientId`/`ClientSecret`, criptografadas no
  Firestore. Não houve criação, rotação ou revogação de chaves Artax, nem alteração
  do motor de reservas ou configuração de webhook.

O usuário autorizou separadamente a geração de uma credencial de serviço Firebase,
que foi criada e mantida fora do repositório. Ela não deve ser copiada para o
frontend, commits ou documentação.

## Onboarding seguro

`npm run setup:casa` faz a prévia sem gravar. `npm run setup:casa -- --apply`
aplica o cadastro usando as variáveis privadas `CASA_ADMIN_EMAIL`,
`CASA_ADMIN_PASSWORD`, `ARTAX_CLIENT_ID`, `ARTAX_CLIENT_SECRET` e uma
`ENCRYPTION_KEY` estável.

O script recusa emuladores e qualquer projeto diferente de `cutroom-9104a`.
Preserva propriedade, conta, senha e credenciais já existentes; detecta conflitos
em vez de assumir outro perfil. Não importa quartos, chama PMS ou inicia jobs.
Foram aprovados dez testes unitários específicos deste bootstrap.

## Conclusão do armazenamento

O usuário concluiu o Blaze e provisionou o bucket
`cutroom-9104a.firebasestorage.app`, em US-EAST1. A conferência real de 29/11/2026
aprovou upload, metadados, URL assinada, download íntegro e exclusão. As regras
publicadas já eram equivalentes ao `storage.rules` privado do repositório:
leitura/escrita direta negadas, sem bindings IAM públicos. Não foi preciso gerar
credenciais nem ampliar permissões. O CLI tentou consultar Service Usage e recebeu
403; a Rules API permitiu verificar a política existente, sem alterar regras.

**13/13 verificações reais aprovadas**, mais o fluxo da interface em Chrome com
câmera nativa simulada: captura/carimbo JPEG, upload real, miniaturas privadas,
remoção, conclusão pela camareira e galeria do histórico. A regra mínima de uma
foto foi exigida, outra camareira e acesso anônimo foram recusados, e o Financeiro
preservou R$ 42 pendentes no serviço temporário. O teste usou quarto virtual sem
Artax; 55 consultas/ações na API do PWA, zero PMS. Todos os recursos temporários
foram removidos e os hashes/contagens originais ficaram iguais.

A correção de concorrência das fotos está publicada no backend `1556015`, deploy
`7036c650-851f-46fb-b0cf-05c240d41936` SUCCESS, com **208/208 testes emulados**
aprovados. Evidência: [fotos e Storage](VALIDACAO-FOTOS-STORAGE-2026-11-29.json).
O nome do bucket configurado já atendia o backend, sem mudança de variáveis.

O bloqueio de Storage foi resolvido. A câmera física no domínio HTTPS final e o
ciclo completo com governança Artax ainda exigem homologação operacional. A
sincronização automática PMS permanece pausada (`JOBS_ENABLED=false`): habilitá-la
pode criar tarefas/ordens para quartos reais e não faz parte do teste isolado.
Os módulos administrativos e consultas reais já estão acessíveis.
O disparador próprio WhatsApp por QR está implementado e já gerou um QR real;
o pareamento e o recebimento no celular continuam pendentes. A rotina de
lembretes de serviço de quarto é independente da sincronização PMS.

## Regras e índices

As regras Firestore privadas do repositório foram publicadas no projeto real.
Os índices `limpezas(status, concluidoEm)` e `limpezas(status, camareiraId)` foram
criados no Console e estão prontos no projeto real.

O Firebase Admin funciona com a conta de serviço. A conta tem acesso aos dados e
regras, mas não ao Service Usage e à criação de índices; essas configurações
foram realizadas no Console pela conta já autorizada, sem ampliar permissões.

## Backend Railway publicado

O usuário criou o projeto `4536dfa8-cde8-42de-a8b4-26a59d22890a`, serviço
`pwa-Zanotto`, ambiente `production`. A implantação inicial estava apontando
para `main`, sem raiz Node definida, e falhou na detecção do projeto.

Foram aplicadas as configurações: branch `feat/casa-zanotto-php`, root
`/backend`, Railpack com Node 24, healthcheck `/api/health`, uma réplica e
as credenciais Firebase/chave de criptografia já existentes. Nenhuma chave
Artax foi gerada ou alterada; não é necessário usuário root.

API publicada: `https://pwa-zanotto-production.up.railway.app`.
O deploy `9455b70c-c3ea-4d74-aca6-5c9876395f04` concluiu com sucesso. Login,
perfil administrativo, Casa, 26 acomodações e consultas de módulos responderam
HTTP 200. O CORS aceitou o domínio final e localhost; uma origem externa não
recebeu autorização. A consulta protegida sem login retornou 401.
`JOBS_ENABLED=false` mantém
as rotinas pausadas; sincronização pela API legada e ações de limpeza continuam
podendo alterar a operação Artax. A tela Integração Artax é somente de
monitoramento e não aciona sincronizações. O frontend local aponta para a API
Railway. O domínio PHP confirmado é `app.grupozanotto.com.br`, na
Hostinger. Esse hostname já está autorizado no Firebase Auth, preservando os
domínios anteriores. DNS, HTTPS e envio dos arquivos PHP ainda estão pendentes.

O [guia de testes](GUIA-DE-TESTES.md) separa consultas das ações que alteram
dados ou a operação real.

## Serviço de quarto

Backend `bd72779` publicado com sucesso no deploy
`19f6022f-c84b-4405-b8ac-8f706064b6f9`. O localhost apresenta a nova aba com
Pedidos, QR dos quartos e Configuração. Os 26 QR Codes existentes foram mantidos;
abrir e imprimir não os regenera. A rota anônima antiga de pedido imediato foi
substituída pela confirmação de hospedagem e agendamento.

A API Artax acessível fornece telefone e e-mail do titular, mas não CPF.
Uma verificação somente de leitura confirmou a hospedagem atual no quarto correto
e recusou outro quarto, sem guardar dados pessoais, criar pedidos ou mudar status.

Na conferência real, pedidos pelo QR estavam **desabilitados** e a agenda usava
os padrões iniciais. A gestão deve habilitar a operação e liberar cada serviço
para hóspedes no catálogo quando horários e valores estiverem definidos.
Camareiras só veem a fila agendada quando o pedido entra na janela de aceite
(padrão: 15 minutos antes). A primeira que aceita fica responsável, sem iniciar
turno. Nas limpezas internas, a camareira vê o mapa de quartos e escolhe a demanda
disponível; não existe distribuição por rodízio.

Lembretes usam uma rotina própria, sem consultas ao PMS; `JOBS_ENABLED=false`
continua preservado. O aviso fica no painel e tenta o WhatsApp da responsável,
dependendo do pareamento. Armazenamento de fotos, publicação do PHP e configuração
operacional seguem as condições já registradas acima. Detalhes e limites em
[Serviço de quarto](SERVICO-DE-QUARTO.md).

## Operação sem turno, com primeiro aceite

Conforme a correção do usuário, camareiras não iniciam turno e não há rodízio.
O backend `3a34810`, deploy `7d408af7-211c-477e-bf20-30cb81756841` SUCCESS,
oferece mapa com estado/responsável e reserva atômica pela primeira camareira.
Uma demanda pendente sem responsável pode ser assumida; um quarto sujo sem
demanda cria sua Limpeza no mesmo ato, sem chamar Artax. Início é uma etapa
separada e preserva os efeitos de governança. A fila agendada mantém a janela
de aceite, sem exigir presença/turno. Endpoints antigos de presença são passivos.

**216/216 testes emulados e 5/5 contextos de interface aprovados.** O novo fluxo
passou também em 13 verificações reais, com propriedade/quarto temporários sem
Artax: primeiro aceite, repetição idempotente, conflito da segunda camareira,
mapa com responsável, início sem turno, fotos, conclusão e Financeiro. Foram
56 requisições à API do PWA, nenhuma chamada de turno e zero PMS/mensagens.
Dados temporários removidos; hashes/contagens originais preservados. Evidência:
[primeiro aceite](VALIDACAO-PRIMEIRO-ACEITE-2026-11-29.json).

PWA validado no Chrome local, incluindo ícones oficiais 192/512, maskable e
registro do service worker após carregamento tardio. A publicação pública e a
instalação no aparelho ainda dependem de DNS/HTTPS/Hostinger. A última consulta
de `app.grupozanotto.com.br` retornou ENOTFOUND.

## Sessão persistente e duração mínima dos serviços

Backend `2ef0734` publicado no deploy
`125be66c-f8fd-4bd7-8e1b-eb344b31e2ae` SUCCESS; frontend `45e7bcf`
enviado à branch de trabalho. Limpeza e Arrumação da Casa agora têm mínimo de
**5 minutos**, conforme solicitado. Foram alterados somente os mínimos; preços
e demais campos funcionais dos serviços foram preservados.

A sessão Firebase permanece salva no mesmo navegador/aparelho após o primeiro
login. Suspender ou fechar o PWA não reinicia a execução: ao voltar, o acesso e
os dados são validados e o relógio usa o início persistido no servidor. Sair,
revogação/bloqueio ou limpar os dados do navegador continuam exigindo novo acesso.
Erros temporários de rede não removem a sessão; as ações ficam bloqueadas até
conseguir validar novamente. Senhas não são guardadas pelo aplicativo.

O mínimo é fixado ao clicar em Iniciar e validado no backend em toda conclusão.
A contagem visual não faz chamadas por segundo. O teste com Firebase/Storage e
API reais fechou o navegador por 277.719 ms e retomou sem senha: o contador passou
de `00:00:22` para `00:05:05`, então a camareira concluiu pela interface. Antes do
prazo, a conclusão com foto foi recusada. Foram 13/13 verificações aprovadas e
234/234 testes na suíte emulada global. Os dados temporários e o perfil de
navegador foram removidos; hashes e contagens originais conferem. Nenhuma chamada
ao PMS ou alteração de status real foi feita nessa rodada.

Pacote PHP atualizado: `../output/pwa-frontend-hostinger-sessao-contador.zip`,
89 arquivos. A publicação na Hostinger e a conferência em aparelho físico no
domínio HTTPS continuam pendentes. Evidência:
[sessão e contador](VALIDACAO-SESSAO-CONTADOR-2026-11-29.json).

## Painel da camareira e recebimentos pessoais

Backend `b297741`, deploy
`cfa4d913-4947-45e7-a78b-0c8bb05daab0` SUCCESS, uma réplica e nenhuma mudança
pendente no serviço. Frontend `1008c8d` enviado à branch `feat/casa-zanotto-php`.
O acesso pessoal a `/financeiro/lancamentos` é somente leitura e força o UID
da sessão; consultas de outra camareira/propriedade não são permitidas. O índice
de status/camareira já existente atende a leitura, sem criar índice adicional.

Início prioriza serviços assumidos, contador e fotos; Quartos traz o mapa
completo; Histórico usa cards pessoais; Valores reúne A receber e Recebido,
inicialmente de todo o período; Mais abre os pedidos dos hóspedes. As cinco abas
foram conferidas em 320/390/768/1366 px, com marca da Casa, ícones existentes,
ações de toque e estados de erro/vazio. **58/58 cenários de interface**, PWA v9
e **239/239 testes backend** aprovados. API/SDK dessa rodada de interface eram
simulados; nenhum dado financeiro ou status Artax real foi alterado.

O pacote atual é `../output/pwa-frontend-hostinger-painel-camareira.zip`, com
92 arquivos. Substitui o pacote anterior de sessão/contador. Frontend público
na Hostinger e câmera/instalação em aparelho físico ainda precisam de conferência.
Detalhes: [painel da camareira](VALIDACAO-PAINEL-CAMAREIRA-2026-11-29.json).

## Tabela de produtividade da Casa por suíte

Revisão `f85d406` publicada no deploy
`59c013ae-1522-4254-91be-8188928d8ff6` SUCCESS, uma réplica. Em 29/11/2026 às
09:05 de Brasília, as configurações de Limpeza e Arrumação foram atualizadas
pelo acesso administrativo existente e conferidas por nova leitura da API.

| Família | Quartos | Limpeza | Arrumação |
|---|---:|---:|---:|
| Standard e Gold | 21 | R$ 6,00 | R$ 3,00 |
| Gold Master | 3 | R$ 9,00 | R$ 4,50 |
| Presidencial | 1 | R$ 12,00 | R$ 6,00 |
| Bangalô Colonial | 1 | R$ 18,00 | R$ 9,00 |

As 26 acomodações, em oito categorias importadas, estão cobertas pela tabela.
Foram dois PATCH de catálogo e sete consultas à API do PWA, sem chamar o PMS,
criar execuções ou alterar status. Hashes dos quartos e do histórico financeiro
conferem antes/depois; mínimo de cinco minutos, flags e campos anteriores dos
serviços foram preservados. O modo por suíte exige uma família reconhecida e
não usa padrão zero para categorias desconhecidas. Os valores fixados nas
execuções anteriores continuam iguais.

**252/252 testes backend**, **11/11 cenários de interface**, sete verificações
puras independentes (52 preços nas 26 acomodações) e PWA v10 aprovados.
Pacote atual: `../output/pwa-frontend-hostinger-precos-suite.zip`, 93 arquivos;
substitui o pacote anterior do painel. Publicação PHP na Hostinger e conferência
física no domínio HTTPS seguem pendentes. Evidência:
[preços por suíte](VALIDACAO-PRECOS-SUITE-2026-11-29.json).

## Identificação do administrador do grupo

A conta administrativa passou a exibir **Grupo Zanotto** e o perfil
**Administrador do grupo**. Nome conferido no Firebase Auth, perfil e `/auth/me`.
UID, e-mail, senha, permissões, escopo global e sessões foram preservados.
A página já aberta precisa ser recarregada para atualizar o texto da conta.
O pacote PHP mais recente é `../output/pwa-frontend-hostinger-grupo-zanotto.zip`.

## WhatsApp organizado em seções

Frontend `d90ff30`: Conexão, Avisos e Teste de envio separados por cards, com
resumo persistente do número e do estado. Resumo/abas compactos deixam o botão
Conectar visível antes da rolagem; conexão confirmada esconde as instruções já
cumpridas. O rascunho dos avisos é preservado ao navegar e só é aplicado ao salvar.
Atualização manual tem espera de três minutos; teste mantém intervalo de 30
segundos. A retomada confirma o acesso e consulta o estado antes de liberar ações.

**41/41 cenários de interface aprovados**, com SDK/API simulados e nenhuma
conexão, mensagem ou escrita real. Backend permaneceu no deploy
`76551f6d-0b78-4985-9cd8-a074604fd8ac` SUCCESS, sem alterações pendentes.
Pacote PHP atual: `../output/pwa-frontend-hostinger-whatsapp-organizado.zip`,
93 arquivos; envio à Hostinger continua pendente. Evidência:
[seções do WhatsApp](VALIDACAO-WHATSAPP-SECOES-2026-11-29.json).

## Abas sem blocos de apresentação

Frontend `cfa6e20` remove as apresentações iniciais das 12 páginas privadas,
incluindo os perfis de gestão e camareira. Os botões ficam em uma barra compacta
e os títulos acessíveis não ocupam espaço visual. **33/33 conferências de
interface aprovadas**, com SDK/API simulados; nenhum dado real foi alterado.
Pacote PHP atual: `../output/pwa-frontend-hostinger-paineis-compactos.zip`,
93 arquivos. Publicação na Hostinger permanece pendente. Evidência:
[abas compactas](VALIDACAO-ABAS-COMPACTAS-2026-11-29.json).
