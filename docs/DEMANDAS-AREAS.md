# Demandas de áreas adicionais

A aba **Demandas** concentra os cuidados das áreas comuns da propriedade. O gestor administra as áreas, descreve o que precisa ser feito e deixa a demanda disponível ou a direciona para uma camareira. Os dados pertencem à propriedade e são independentes dos quartos e do Artax.

Áreas solicitadas para a Casa Zanotto:

- Quiosque piscina
- Quiosque beira rio
- Deck hidro
- Deck beira rio
- Restaurante
- Recepção
- Móveis de área externa

Nesta entrega, áreas e demandas não geram remuneração adicional: **R$ 0,00**. A conclusão registra a execução e sua responsável no histórico de Demandas, sem criar pagamentos nem alterar a produtividade das suítes.

## Operação

1. O gestor abre **Demandas → Nova demanda** e seleciona uma área ativa.
2. Informa o título, a descrição e a responsável, ou deixa disponível para a equipe.
3. Uma demanda disponível pode ser assumida pela primeira camareira que confirmar. A reserva é feita por transação; duas pessoas não assumem a mesma demanda.
4. A responsável toca em **Iniciar** quando começar. O servidor registra o início e o tempo mínimo da área naquele momento; o padrão é **5 minutos**.
5. O contador continua ao fechar o app. Ao retornar, o aplicativo consulta o estado do servidor antes de liberar ações.
6. A responsável envia as fotos exigidas pela configuração geral de conferência e finaliza depois de cumprir o tempo mínimo. O servidor valida os dois requisitos.
7. O histórico mostra a área, a descrição, a responsável, os horários e as evidências. A camareira vê seu próprio histórico; o gestor acompanha a propriedade.

O gestor pode direcionar ou devolver à fila uma demanda ainda não iniciada. Demandas encerradas conservam as evidências. Uma área pode ser desativada para impedir novas solicitações sem apagar seus registros anteriores.

## WhatsApp

A atribuição direcionada usa o mesmo disparador da propriedade. O aviso inclui a área, o título, a descrição e o acesso ao app. Repetir a mesma atribuição não envia outro aviso. A gravação da demanda não depende de o WhatsApp estar conectado; uma falha de envio não desfaz o trabalho cadastrado.

Para testar o canal, primeiro pareie a sessão pelo QR Code e ative os avisos. A aceitação pelo disparador não comprova o recebimento no celular. Não é necessário criar uma limpeza nem alterar status do Artax para testar o canal.

## Verificações

- Gestão de áreas com valor zero, validação de nomes e isolamento entre propriedades.
- Cadastro e atribuição de demandas apenas por gestores.
- Aceite concorrente, acesso exclusivo da responsável às ações e privacidade das fotos.
- Início persistente e bloqueio da conclusão antes do tempo mínimo e das fotos.
- Upload e remoção concorrentes com encerramento ou troca de responsável.
- Interface em desktop e celular, filtros em cards e cadastros em janelas guiadas.

Os testes automatizados usam emuladores e dados simulados. O cadastro das áreas reais é feito separadamente, sem criar demandas fictícias nem enviar avisos para a equipe.

## Validação de 29/11/2026

A suíte completa aprovou **276 testes de backend**, mais **16 cenários da interface** e **4 verificações da navegação**. A checagem pelo navegador com acessos reais aprovou quatro verificações adicionais, somente de leitura.

As sete áreas foram cadastradas na Casa Zanotto com valor zero e mínimo de cinco minutos. Os 26 quartos conservaram seus estados; não houve chamada ao Artax, criação de demanda fictícia ou envio real de WhatsApp. O backend foi publicado no Railway no commit `b1e9f50`. O pacote do frontend está em `output/pwa-frontend-hostinger-demandas-areas.zip`, ao lado da pasta do repositório, para instalação na Hostinger.

O WhatsApp estava desconectado e com avisos pausados na conferência. O teste de recebimento depende de parear a sessão e ativar os avisos. Evidências resumidas: [VALIDACAO-DEMANDAS-AREAS-2026-11-29.json](VALIDACAO-DEMANDAS-AREAS-2026-11-29.json).
