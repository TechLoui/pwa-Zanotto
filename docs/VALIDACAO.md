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

Credenciais reais, configurações dos motores e webhooks da Artax não foram
alterados. As validações locais não substituem homologação do novo backend
separado com o Firebase real e as credenciais existentes.
