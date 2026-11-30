# Carregamento e navegação do painel — v38

Atualização de 30/11/2026. O frontend continua em PHP na Hostinger e a API em Node no Railway.

## O que causava a espera

Cada aba abria um documento novo, restaurava o Firebase e consultava `/auth/me` antes de buscar os dados. Na medição em produção, a sessão da camareira levou 1,93 s e as consultas seguintes, em paralelo, mais 1,60 s. O HTML chegava rapidamente; a sequência de validação e consultas dominava a espera.

## Comportamento atual

- O login é conferido no primeiro acesso. Menu, marca, sessão e avisos de serviço de quarto permanecem carregados durante a navegação.
- Na primeira visita a outra aba, o painel anterior continua visível enquanto o PHP e os estilos necessários chegam. Os dados são consultados pela própria aba.
- Telas já visitadas reaparecem imediatamente, conservando filtros, formulários e posição de rolagem. A atualização dos dados acontece em segundo plano conforme as regras de cada tela.
- Até três telas ficam montadas em memória; até oito modelos vazios de HTML podem ser reaproveitados. Ao atingir esses limites, a tela menos recente é descartada.
- Abas inativas pausam seus temporizadores, observadores e consultas periódicas. Os avisos compartilhados continuam em uma única instância.
- O primeiro carregamento mostra uma estrutura neutra, com o conteúdo protegido bloqueado até a conferência da sessão. As transições curtas respeitam a preferência por reduzir movimentos.

## Sessão e operação

Navegar recentemente entre abas não exige nova consulta de perfil a cada clique. Após 30 segundos sem conferência, a próxima navegação valida `/auth/me` novamente, compartilhando essa consulta entre cliques simultâneos. Mudanças de usuário, perfil, tipo ou permissão operacional exigem recarregamento. O backend continua verificando o acesso a cada requisição.

Ao suspender o aplicativo, perder a conexão ou revalidar a sessão, os dados das telas em memória são descartados. Ao retornar, o perfil e o atendimento atual são conferidos antes de montar a tela novamente. Dados operacionais não são gravados em localStorage, no cache do service worker ou em arquivos HTML persistentes.

Um atendimento em execução continua bloqueando a saída até a conclusão ou o cancelamento com justificativa, inclusive pelos botões de voltar e avançar do navegador. Câmera e formulários em diálogo aberto impedem a troca de aba durante a operação. URLs diretas, nova aba, downloads e envio de formulários conservam seu comportamento normal.

## Backend

Consultas GET/HEAD simultâneas com o mesmo token compartilham somente a validação que estiver em andamento; o resultado não é armazenado após terminar. Mutações fazem sua própria conferência de revogação. As leituras independentes do contexto de sessão são paralelas. Para validar a propriedade, o middleware consulta apenas `ativo`, evitando transportar a logo de aproximadamente 91 KB em cada requisição.

Nenhuma alteração exige novas chaves ou chamadas ao Artax. O limite de atualização manual de três minutos permanece.

## Publicação

O backend acompanha a branch `feat/casa-zanotto-php` no Railway. O frontend precisa ser substituído na pasta pública da Hostinger pelo conteúdo do pacote `output/SUBIR-NA-PUBLIC_HTML.zip`. O pacote contém os novos módulos `page-router.js` e `page-scope.js`, as páginas PHP correspondentes e o service worker v38; envie o conjunto completo.

As medidas de navegação controlada e os testes estão registrados em `VALIDACAO-NAVEGACAO-V38-2026-11-30.json`. Tempos de API continuam dependendo da conexão e dos serviços externos. Uma tela ainda não visitada precisa buscar seu HTML e seus dados; a navegação não antecipa requisições de todas as abas.

## Resultado medido

Nas telas de 320, 390 e 1366 px, 30 trocas de abas da equipe mantiveram um único documento, SDK Firebase e carregamento inicial de perfil por cenário. As telas visitadas reapareceram em 55–233 ms no ambiente local com API simulada. Foram aprovadas também 168 trocas administrativas, além de retorno ao app, resposta atrasada, revogação de permissão, logout, troca de propriedade, câmera e bloqueio de saída do atendimento.

Após o deploy do backend `75bd1fd`, oito consultas reais retornaram HTTP 200. A sessão da camareira passou de 1.933 para 812 ms, e o lote seguinte, de 1.602 para 777 ms. A sequência caiu de 3.535 para 1.589 ms nessa comparação pontual; a consulta de perfil do administrador variou na direção oposta, de 521 para 848 ms. São amostras, sem garantia de tempo fixo.

Validação automatizada: 225 testes unitários do backend, 25 cenários E2E em emuladores e 97 testes do frontend aprovados. O pacote final contém 160 arquivos, com 25 PHP válidos, 87 módulos inline analisados e 105 assets acessíveis. Nenhum teste alterou quartos no Artax ou enviou mensagens reais.
