# Movimento da interface

A navegação continua usando os links e documentos PHP. `motion.css` habilita
transições nativas entre documentos quando o navegador oferece suporte, com
troca curta do conteúdo e estrutura de navegação estável. Não há prefetch,
interceptação de links ou consultas extras à API para animar a interface.

`motion.js` anima títulos, indicadores, painéis e a primeira carga das listas
com entradas curtas e intervalos limitados. O conteúdo que chega depois da
autenticação também recebe a entrada. Atualizações automáticas não repetem a
animação da lista inteira. O CSS base não oculta elementos para animá-los.

`animateNumber(elementOrId, value, options)` é exportado por `app.js` para os
indicadores de Início, Quartos, Serviços e Financeiro. O primeiro valor parte de zero;
mudanças posteriores partem do valor atual. Valores iguais não reiniciam o
contador. As opções `format: 'integer' | 'currency' | 'percent'`, `decimals` e
`suffix` mantêm a formatação brasileira; percentuais usam escala de 0 a 100.
Identificadores, datas e valores operacionais das tabelas permanecem estáticos.
Durante a contagem, leitores de tela encontram o valor final, sem ler cada quadro.

A preferência de movimento reduzido desliga efeitos e mostra os números finais
imediatamente. Alterar essa preferência durante uma animação também a encerra.
Sair da página, ocultar a aba ou imprimir finaliza os contadores. O histórico
preserva scroll e foco nativos, sem reiniciar autenticação ou consultas.

Referências de implementação: [transições entre documentos no Chrome](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document)
e [movimento acionado por interações no W3C](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html).
