# Layout da Casa Zanotto

Revisão de 29/11/2026 na branch `feat/casa-zanotto-php`.

## Referência visual

A composição segue a [referência visual Fernly](design-reference.png) enviada pelo usuário: painéis
claros, cards arredondados, tipografia sem serifa, indicadores individuais e
hierarquia compacta. O exemplo React é referência de desenho; o sistema mantém
PHP, CSS e JavaScript existentes, sem incorporar seus dados fictícios ou dependências.

A identidade usa o cobre acessível `#b9470b`, texto `#2a211c`, fundo neutro quente
`#f3f0eb` e cards brancos. Manrope é usada na interface. A marca usa a imagem
original, com símbolo e lettering, sem recriar o nome em HTML. As fontes são
servidas pelo próprio frontend e suas licenças OFL acompanham `public/assets/fonts/`.

Os ícones são bitmaps originais gerados pela ferramenta integrada ImageGen,
com transparência RGBA. A família cobre início, quartos, limpezas, equipe,
financeiro, propriedades, identidade, integração, Mais e os estados de limpeza.
Não há biblioteca de ícones ou emojis nas telas. Os [prompts e arquivos](ICONES-MODERNOS.md) estão
documentados. Os PNGs são apresentados com sua transparência e cores originais.
Ações, seleções e demais cores da interface acompanham a marca da propriedade.
Os estados dos quartos mantêm significado fixo: **Limpo em verde, Sujo em
vermelho e Limpando em amarelo**, incluindo ícones, badges, indicadores e gráfico.
Os três PNGs de estado foram gerados novamente com ImageGen; arquivos e prompts
atuais em [ICONES-ESTADOS.md](ICONES-ESTADOS.md).
Os acessos de Serviços e WhatsApp também têm PNGs próprios, com originais e
prompts em [ICONES-GESTAO.md](ICONES-GESTAO.md).

## Navegação e organização

Até 960 px, a navegação fica fixa na parte inferior, em uma linha. Administrador
e gestor veem Início, Quartos, Limpezas, Equipe e Mais. Camareiras veem Início,
Histórico e Mais. O menu Mais abre para cima com os acessos permitidos ao perfil,
identificação da conta e saída. Fecha por Escape, botão Fechar ou toque externo;
em telas baixas, seu conteúdo possui rolagem interna.

O topo mantém logo e seleção da propriedade. A Casa Zanotto usa a versão
horizontal oficial no cabeçalho e no topo da lateral, mesmo quando o perfil tem
a logo vertical cadastrada. Outras propriedades mantêm sua imagem completa,
sem acrescentar texto para simular o lettering. No desktop, a navegação fica na
lateral.

O painel prioriza quatro cards de resumo e o mapa de quartos. O primeiro card
usa cobre em destaque; os demais são claros. Widgets usam a distribuição atual
dos quartos e a equipe real, sem inventar séries históricas. Busca e filtros operam
sobre os dados já carregados. Cadastro, regras, configuração de valores e filtros
secundários ficam em seções recolhíveis. Listas recebem rótulos no celular;
ações permanecem identificadas por texto. A apresentação não muda os dados
persistidos, a atribuição de tarefas ou as ações Artax.

## Validação

PHP e scripts renderizados foram conferidos. A revisão visual usa Chrome
headless isolado, sem controlar a sessão do usuário. Os testes de perfis e
operações usam respostas em memória e bloqueiam mutações e conexões externas.
Uma captura separada com autenticação real confirmou os 26 quartos da Casa;
ela fez somente login e consultas de leitura ao backend, sem chamar Artax.

Resultados e limites completos em [VALIDACAO.md](VALIDACAO.md). A publicação PHP
na Hostinger continua uma etapa própria, descrita em
[FRONTEND-HOSTING.md](FRONTEND-HOSTING.md).
