O launcher local usa a API real da Casa Zanotto com `backend/.env.real` e o frontend PHP com sua configuração atual. Ele não inicia emuladores, Artax falso ou dados de demonstração.

A API é iniciada diretamente com `node`, equivalente a `npm run dev:real` no diretório `backend`, pois esta máquina não tem `npm` no PATH.

O PHP desta máquina fica em `../tmp/php-runtime/php.exe`, relativo à raiz do repositório. Ajuste `runtimeExecutable` em `launch.json` ao usar outra instalação do PHP ou outra máquina.

Os comandos de demonstração permanecem separados no diretório `backend/dev`. O setup recusa uma configuração PHP real ou desconhecida sem `--force`; essa opção substitui intencionalmente a configuração local e deve ser reservada à demonstração.
