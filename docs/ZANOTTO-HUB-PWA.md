# Zanotto Hub — identidade instalada

O aplicativo usa **Zanotto Hub** em `name`, `short_name`, metadados de instalação, favicon e diálogo Instalar. A identificação de cada propriedade continua nos painéis e nas suas logos.

## Marca oficial

Fonte: monograma presente no header e no favicon do [site oficial do Grupo Zanotto Hotelaria](https://grupozanottohotelaria.com.br/).

- Arquivo original: [zanotto-monogram.png](https://grupozanottohotelaria.com.br/images/optimized/zanotto-monogram.png), obtido em 30/11/2026.
- Cópia preservada: `frontend/public/assets/img/pwa/grupo-zanotto-monogram.png`, 180 × 131, 42.940 bytes.
- SHA-256 da fonte: `b59b2445b310aee78d1d540f9d2f9b18621c0d0440b99883a1fb500cb4a2b6af`.
- As versões de instalação preservam o desenho e as cores do arquivo oficial. Foram aplicados somente redimensionamento proporcional e margens sobre `#f9f5ed`, a cor de fundo usada no site institucional.

Ícones: `zanotto-hub-192.png`, `zanotto-hub-512.png`, `zanotto-hub-maskable-512.png` e `zanotto-hub-apple-touch.png` (180 × 180). Todos são PNG quadrados e opacos. O ícone maskable contém o desenho inteiro dentro do círculo seguro de raio 40% da dimensão, para preservar o monograma nos recortes do Android.

## Aplicativos já instalados

Continuam iguais: origem, `/manifest.webmanifest`, `id: /`, `start_url: /` e `scope: /`. A troca não cria outra identidade de aplicativo.

Os ícones receberam **URLs novas**. Desde Chrome 144, ícones cujo campo `icons` não mudou podem ser tratados como imutáveis; apenas sobrescrever os PNG antigos pode impedir a atualização visual. Alterações de nome e ícone podem depender de revisão/aceite pelo usuário no navegador. A mudança no aparelho não é comprovada por testes de manifesto ou por aumentar a versão do service worker.

Depois do upload, abra novamente o aplicativo e confira se o Chrome oferece revisar a atualização. A reinstalação não é necessária como procedimento padrão e não foi executada pelo agente.

Fonte técnica: [Chrome — melhorias nas atualizações de aplicativos web](https://developer.chrome.com/blog/improvements-to-web-app-updates).

Cache estático: `zanotto-static-v47`. HTML e API continuam fora do cache. Nenhuma alteração foi feita em chaves, Firebase, Artax, perfis ou operações do backend.

## Verificação da entrega

Em 30/11/2026, passaram 20 testes existentes do instalador e cinco verificações de fonte oficial, ícones, telas mobile/desktop, navegação SPA e service worker real local. O Chrome não reportou erros de manifesto ou instalabilidade. Não foi feita instalação no sistema operacional ou validação da atualização de identidade em Android físico.

O pacote para Hostinger passou na auditoria de 168 arquivos, 167 hashes, 25 arquivos PHP, 91 módulos inline, 19 rotas e 108 assets. O `APP_NAME` gerado, os nomes do manifesto e suas URLs de ícones foram conferidos no pacote. Nenhum upload do frontend foi executado pelo agente.
