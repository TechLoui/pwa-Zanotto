# Atualização do PWA instalado

O aplicativo consulta a versão publicada no próprio frontend, sem chamar o backend, Firebase ou Artax para verificar uma atualização. A versão representa o conteúdo entregue, incluindo JavaScript, CSS, imagens, fontes, áudio e templates PHP. Alterar apenas uma tela PHP também produz uma nova versão.

O pacote da Hostinger gera `app-version.json` com um identificador SHA-256 e uma lista de assets públicos com suas identidades. Ele não contém dados de hóspedes, senhas, sessão ou credenciais do backend. Os endereços dos assets usam o hash do conteúdo, evitando que datas preservadas ao extrair um ZIP mantenham arquivos antigos em cache.

O identificador também é gravado no service worker durante o empacotamento. O arquivo de versão recebe `Cache-Control: no-store`; o service worker e o manifesto são revalidados. Não é necessário mudar o endereço do aplicativo ou reinstalar o ícone a cada publicação.

A atualização deve ser baixada sem bloquear o painel. Aplicar uma versão espera um momento seguro, preservando atendimento ativo, câmera, envio de fotos e formulários. O sistema operacional pode suspender um PWA fechado; a verificação ao retornar cobre esse caso. O primeiro pacote com esse mecanismo precisa chegar ao aparelho em uma nova navegação após a publicação, sem forçar uma tela antiga que possa estar em atendimento.

## Publicação

Use o pacote único preparado por `scripts/package-frontend.mjs`. Os arquivos continuam sendo extraídos diretamente na `public_html`. O ZIP posiciona `app-version.json` por último, depois dos arquivos que ele anuncia. Em uma transferência de arquivos individual, envie o descritor por último também. A identificação é determinística: empacotar novamente o mesmo conteúdo não inventa uma atualização.

O vídeo da intro fica fora do download antecipado e mantém seu carregamento normal com suporte a Range. Arquivos mestres de ImageGen também não entram no download de atualização; o sistema usa as versões de entrega já otimizadas.
