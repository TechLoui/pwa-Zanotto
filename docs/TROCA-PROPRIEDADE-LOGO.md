# Troca de propriedade pela logo

A faixa superior com nome da aba, contexto da propriedade e relógio foi retirada. No desktop, a logo do menu lateral abre o seletor, inclusive com o menu recolhido. No celular, o topo mantém somente a logo.

O administrador do grupo encontra as propriedades ativas com suas logos e o atalho **Cadastrar propriedade**. O atalho abre o cadastro guiado existente; saindo de outra aba, leva à página de propriedades com o cadastro já aberto. A Casa Zanotto usa a mesma logo horizontal do header. Uma propriedade sem logo aparece pelo nome.

A troca continua recarregando a página e aplicando o contexto, a logo e as cores da propriedade escolhida. Gestores e camareiras mantêm o acesso à própria propriedade; sua logo leva ao início. As permissões de cadastrar ou trocar propriedades continuam restritas ao administrador do grupo.

## Verificação de 29/11/2026

- 16 cenários do seletor aprovados: desktop, celular de 320 e 390 px, menu recolhido, teclado, foco, mudança de tamanho, troca de contexto, cadastro guiado, busca e permissões.
- 33 cenários da navegação dos três perfis aprovados.
- Abrir, buscar e fechar o seletor não faz consultas adicionais à API. Os testes usam Firebase e APIs simulados, sem alterações no Artax, mensagens reais ou gravações de produção.
- Dois arquivos PHP, três arquivos JavaScript e 16 scripts renderizados passaram na verificação de sintaxe.

O pacote `pwa-frontend-hostinger-logo-propriedades.zip` substitui o pacote anterior para publicação na Hostinger. São 115 arquivos, 114 hashes verificados e 109 arquivos correspondentes ao código-fonte conferidos. O cache do PWA está na versão v15. Esta alteração é de frontend; a publicação na Hostinger continua necessária para aparecer no domínio público.
