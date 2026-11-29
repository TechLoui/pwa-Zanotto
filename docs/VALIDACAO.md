# Validação desta branch

Ambiente local em 29/11/2026, America/Sao_Paulo. Base original do Danilo
preservada; alterações em `feat/casa-zanotto-php`.

- Suíte completa final, incluindo o modo legado: 71 testes aprovados, nenhum
  falhou. Firebase Auth/Firestore/Storage emulados; Artax e WhatsApp falsos.
- Inclui o fluxo original, isolamento entre propriedades, fotos, financeiro,
  limite/cache/repetição Artax, recuperação de efeitos pendentes, primeira
  importação e conclusão concorrente com snapshot antigo de quartos sujos.
- Credenciais atuais ClientId/ClientSecret: headers sem Bearer, criptografia,
  preservação de campos vazios, respostas somente com máscaras e compatibilidade
  com configurações API Key existentes. Orçamento padrão de 30 chamadas/minuto.
- Marca por propriedade validada na API: permissões, logo/cor, bloqueio de
  conteúdo inválido, QR e propriedade inativa.
- Pagamentos validados: somente concluídos, transação atômica, reversão com
  eventos, concorrência e limite de 200 itens.
- PHP: 18 arquivos locais sem erro de sintaxe; 30 scripts inline renderizados e módulos
  JavaScript verificados. `git diff --check` sem problemas.
- Navegador: login de administrador, gestor e camareira, menus por perfil,
  troca rápida de propriedade, cadastro, início de limpeza e mínimo de fotos.
  Conferência visual em desktop e 390 × 844.
- Processamento real da logo no navegador: 650.018 bytes para 41.727 bytes;
  cor extraída `#c34300`, contraste com branco 5,09. O seletor automatizado de
  arquivos da extensão Chrome exige permissão de acesso a arquivos; o algoritmo
  foi validado carregando a logo local em uma página temporária, removida depois.

Credenciais Artax, configurações dos motores e webhooks da Artax não foram
alterados. As validações locais não substituem homologação do novo backend
separado com o Firebase real e as credenciais existentes.

## Ativação local com dados reais

Posteriormente, a pedido do usuário, o localhost passou ao projeto Firebase real
`cutroom-9104a`. Uma nova credencial Firebase foi gerada com autorização explícita;
as chaves Artax permaneceram iguais. Cadastro real da Casa e administrador foram
aplicados com o bootstrap idempotente, sem pessoas ou tarefas fictícias.

O login real e os endpoints de perfil, propriedades, 26 quartos, limpezas ativas,
equipe, presença, configurações e integração responderam HTTP 200. Após preparar
os dois índices no Console, o resumo financeiro também respondeu HTTP 200.
As regras Firestore privadas foram publicadas. A importação inicial das
acomodações não fez nenhuma escrita Artax.

O bootstrap ganhou dez testes e a proteção contra iniciar demonstração sobre
configuração real ganhou seis testes. O Storage ainda depende da vinculação
de cobrança escolhida pelo usuário; fotos e ativação das rotinas ficam pendentes
dessa etapa. Estado atual em `docs/AMBIENTE-REAL.md`.

## Backend publicado no Railway

Em 29/11/2026, o deploy `9455b70c-c3ea-4d74-aca6-5c9876395f04`, commit
`0263c6a` da branch separada, concluiu com sucesso em
`https://pwa-zanotto-production.up.railway.app`. Node 24.22.3, dependências de
produção, uma réplica; logs confirmaram `JOBS_ENABLED=false`.

- Health retornou 200, `status: ok`.
- Login Firebase real e perfil `super_admin` válidos; somente Casa Zanotto.
- Dez consultas autenticadas retornaram 200: perfil, propriedades, 26 quartos,
  limpezas ativas, equipe, presença, resumo/configuração financeira, regras e
  configuração Artax. Nenhuma limpeza ou pessoa fictícia foi criada.
- CORS de `https://app.grupozanotto.com.br` e localhost aceito; origem externa
  sem autorização. Consulta de quartos sem token retornou 401.
- O hostname final foi adicionado ao Firebase Auth preservando os anteriores.
- Pacote PHP: 16 arquivos sem erro de sintaxe, 33 entradas ZIP, hashes dos
  32 arquivos do manifesto conferidos. Backend, ambientes, service account,
  senhas e credenciais Artax excluídos; configuração localhost preservada.

Essa validação usou autenticação e consultas Firebase; não chamou Artax,
sincronização manual ou operações de limpeza. Não comprova upload de fotos,
WhatsApp nem o frontend na Hostinger. Storage e publicação PHP permanecem
pendentes. A falha inicial do serviço apontando para a raiz/main é histórica;
o deploy atual está online.

## Layout moderno e celular

A referência visual Fernly enviada pelo usuário foi adaptada ao frontend PHP,
com cores da Casa, Manrope, cards arredondados e navegação inferior com Mais.
As instruções React/Tailwind do texto de referência não foram aplicadas ao projeto.

- PHP: 18 arquivos sem erro de sintaxe; 30 scripts inline compilados em dez rotas.
  Módulos alterados e empacotador também passaram na verificação de sintaxe.
- QA visual isolado: 43 cenários representativos e uma rechecagem após compactar
  a primeira tela. Perfis admin, gestor, camareira e visitante; larguras 320,
  390, 430, 961, 1201 e 1440 px, além de paisagem 844 × 390.
- Nenhum overflow horizontal da página, imagem quebrada, erro JavaScript, asset
  404 ou acesso visual proibido por perfil. Tabelas largas têm rolagem contida.
- Mais abre acima da barra, fecha por Escape/toque externo e retorna o foco.
  Em paisagem, todas as opções continuam acessíveis por rolagem interna.
- O bootstrap chama `/auth/me` uma vez por página. Os widgets reutilizam as
  consultas de quartos, limpezas e presença; não foram adicionadas chamadas Artax.
- Os 12 PNGs ImageGen são RGBA com transparência, inspecionados e preservados.
  Prompts e metadados em [ICONES-MODERNOS.md](ICONES-MODERNOS.md).
- Captura separada com dados reais: login e cinco GETs, 26 quartos, 8 limpos,
  18 sujos, gráfico de 31% limpos; nenhuma mutação ou chamada Artax. Foram
  conferidos nomes longos, número entre parênteses e a logo vertical da Casa.

Os cenários isolados usam respostas em memória e bloqueiam serviços externos e
métodos de escrita. A captura real usa apenas login e consultas. A inspeção
visual de layouts não valida câmera/upload, integração WhatsApp nem o ciclo
operacional completo de limpeza. Essas etapas continuam no guia de testes.

## Rodada funcional completa

Em 29/11/2026, o acesso administrativo foi atualizado conforme solicitado e
foram executados 87 testes backend, 28 cenários de interface, 14 verificações
do navegador com login real e uma rodada isolada de API/Firebase real com
23 aprovações e um bloqueio por Storage ausente. Dois defeitos de interface
foram corrigidos e rechecados: seleção geral de pagamentos e câmera que podia
continuar ativa após cancelar uma abertura lenta.

O teste Artax fez oito requisições, com pico de seis por minuto, e confirmou
os 26 status iguais antes/depois. Todos os dados temporários do Firebase foram
removidos. O escopo, os resultados por fluxo e as pendências estão em
[RELATORIO-DE-TESTES-2026-11-29.md](RELATORIO-DE-TESTES-2026-11-29.md).

## Encaixe na altura útil de notebook

O usuário identificou rolagem no login e opções escondidas no menu lateral em
um monitor de 1366 × 768. A área efetiva da página, depois do Chrome e da barra
de tarefas, era de aproximadamente 1366 × 600. As verificações anteriores de
largura não tinham coberto bem essa altura.

O login agora dimensiona os painéis pela altura disponível e ajusta espaçamentos
nas janelas baixas. Os painéis autenticados mantêm cabeçalho e navegação fixos;
listas e formulários longos rolam dentro da área de conteúdo. O menu adapta
altura dos itens e espaços para manter as oito opções de gestão e Sair visíveis.

- 35 verificações visuais e três casos finais aprovados: login normal/com erro,
  alturas 520/600/720/900 em larguras 1280/1366, perfis, nove páginas, fronteira
  de 961 px e mobile de 390 px.
- Conferência complementar: 20 páginas desktop em 1366 × 600, 1280 × 600,
  1024 × 600 e 1280 × 520, além de cinco páginas mobile.
- Em 1366 × 600, o login passou de 856 px de documento para 600 px. Botão de
  entrada e ajuda ficam visíveis, inclusive no erro e em 520 px de altura.
- No menu lateral, a área de 574 px precisava comportar 741 px de conteúdo;
  agora conteúdo e área têm 574 px, sem rolagem necessária. A logo vertical e
  Sair também foram conferidos.
- A primeira linha do mapa de quartos passou a ficar inteira nas telas de
  600 px. Cabeçalho e menu permanecem no mesmo lugar ao rolar o conteúdo.
- Sem overflow horizontal, imagens quebradas, erros JavaScript ou requisições
  reais às integrações. As verificações usaram fixtures isoladas no navegador.

Formulários expandidos e listas extensas continuam acessíveis por rolagem na
área principal; nenhum conteúdo foi ocultado para simular o encaixe.
