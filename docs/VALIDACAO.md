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
