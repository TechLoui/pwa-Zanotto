# Navegação e carregamento — 29/11/2026

Registro histórico. A implementação atual está em [PERFORMANCE-NAVEGACAO-V38.md](PERFORMANCE-NAVEGACAO-V38.md).

A área do painel ficava vazia enquanto Firebase e `/auth/me` validavam a sessão. As transições também apagavam a página inteira e combinavam animações de seções e linhas, prolongando a sensação de espera. Os 31 ícones usados na interface eram PNGs de até 1254×1254 px, embora fossem exibidos principalmente entre 28 e 62 px.

## Alterações

- A página de saída permanece visível até a navegação nativa acontecer. A transição não reduz mais a opacidade do documento inteiro a zero.
- Durante a validação, aparece uma estrutura neutra de carregamento. O conteúdo protegido permanece oculto e `inert` até o perfil ser confirmado; não usamos dados ou permissões antigos para antecipar o painel.
- As entradas dos elementos passaram de até 685 ms para até 228 ms, sem animações sobrepostas de pais e filhos. Os números continuam animados, com duração menor. A preferência por reduzir movimentos continua respeitada.
- Clicar ou pressionar Enter na aba atual não recarrega o documento nem refaz as consultas. Histórico, Ctrl-click, nova aba e downloads conservam o comportamento nativo.
- Os módulos centrais são pré-carregados e importados em paralelo; as duas importações iniciais do SDK Firebase também ocorrem em paralelo. As conexões aos hosts são preparadas antecipadamente.
- Ícones e logo usam versões WebP de entrega, com proporção e transparência preservadas. Os PNGs originais permanecem intactos no repositório e não são incluídos no novo pacote de publicação.
- O pacote prepara cache de arquivos estáticos versionados. HTML/PHP e chamadas à API continuam sem cache de dados. O service worker está na versão v16.

Não houve migração de stack: a navegação continua usando as páginas PHP existentes. O uso das transições nativas segue a [documentação do Chrome](https://developer.chrome.com/docs/web-platform/view-transitions/cross-document); não adicionamos bloqueio de renderização aguardando respostas da API.

## Peso das imagens

| Conjunto | Fonte PNG | Entrega WebP |
| --- | ---: | ---: |
| 31 ícones e logo horizontal | 26.713.184 bytes | 596.248 bytes |

Redução de **97,77% nesse conjunto de imagens**. Os ícones de entrega têm até 192×192 px; a logo, até 640 px de largura. A decodificação dos WebP foi comparada, pixel a pixel, com o redimensionamento esperado, incluindo o canal alfa. Os hashes dos PNGs originais também foram conferidos. Detalhes em [VALIDACAO-ASSETS-2026-11-29.json](VALIDACAO-ASSETS-2026-11-29.json).

## Medição controlada

Foram usados PHP e JavaScript reais locais, com autenticação/API simuladas. Para reproduzir uma conexão lenta, `/auth/me` teve atraso fixo de 800 ms e as consultas da página, 300 ms. As medidas abaixo comparam o vazio anterior à primeira estrutura visível de carregamento após o ajuste, em viewport de 390 px.

| Aba | Antes: área vazia até | Depois: carregamento visível em | Dados prontos: antes → depois |
| --- | ---: | ---: | ---: |
| Quartos | 1.027 ms | 160 ms | 1.374 → 1.308 ms |
| Financeiro | 1.059 ms | 124 ms | 1.694 → 1.561 ms |

Esses resultados medem principalmente a melhora da tela de espera. A validação e os dados continuam dependendo das respostas da API. Não representam uma redução equivalente do tempo de resposta do backend; houve variação entre amostras, incluindo uma amostra de Início no desktop com tempo maior. As quantidades de consultas nos percursos comparados permaneceram iguais.

## Verificação

- 33 cenários de navegação/layout, 16 do seletor de propriedades e 2 de carregamento/aba atual: **51 aprovados**.
- 5 cenários de sessão e cronômetro; 10 testes de contexto da API: todos aprovados.
- 8 documentos medidos em navegação nativa, com filmstrips e testes de saída sem apagar a página.
- Sessão retida artificialmente em telas de 320, 390 e 1366 px, incluindo redução de movimentos: carregamento visível, conteúdo protegido bloqueado e nenhum carregamento dos dados antes da validação.
- Falha temporária 503 e nova tentativa; restauração real pelo BFcache com uma revalidação da sessão e sincronização antes de liberar ações.
- Sintaxe: 7 arquivos PHP, 12 arquivos JavaScript do frontend, script de empacotamento e 36 scripts renderizados.

Os testes não alteraram quartos no Artax, não enviaram WhatsApp e não gravaram dados reais. O tempo mínimo dos serviços, as fotos, os limites de atualização e as permissões foram preservados.

## Publicação

Pacote: `pwa-frontend-hostinger-navegacao-fluida.zip`, com 115 arquivos e aproximadamente 1,9 MB. Os 114 hashes do manifesto e 109 arquivos correspondentes ao código-fonte foram verificados. O pacote aponta para o backend existente no Railway e para `app.grupozanotto.com.br`; precisa ser enviado à Hostinger para disponibilizar a revisão no domínio público.
