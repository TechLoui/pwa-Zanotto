# WhatsApp da propriedade

O disparador faz parte do backend do PWA. A conexão usa QR Code e uma sessão
WhatsApp Web por propriedade, com Baileys. Não é necessário abrir Chromium no
servidor nem contratar um disparador externo.

## Conectar e testar

A tela é dividida em quatro seções, selecionadas por cards: **Conexão**,
**Avisos**, **Modelos** e **Teste de envio**. O resumo do número, do estado, dos avisos e da
última atividade continua visível ao trocar de seção. A próxima ação aparece
somente quando aponta para outra seção, sem repetir o controle já aberto.

**Conexão** reúne pareamento, QR, instruções no celular e desconexão.
**Avisos** concentra a preferência de envio, destinatários e conteúdo das
notificações. **Modelos** permite editar os textos com variáveis `{camareira}`, conferir uma
prévia e restaurar o padrão. **Teste de envio** tem somente o telefone de destino e a conferência
do recebimento. Abrir Modelos consulta o catálogo uma vez; editar e alternar entre os
modelos não faz requisições por tecla nem envia mensagens. As outras seções
continuam sem consultar a conexão apenas por uma troca de aba. Os cards
aceitam navegação por setas, Home e End, além de clique/toque.

1. Entrar como administrador ou gestor e escolher a propriedade correta.
2. Abrir **WhatsApp** em Gestão da casa, ou em **Mais** no celular.
3. Na seção **Conexão**, clicar em **Conectar WhatsApp**. No celular, abrir WhatsApp → Aparelhos
   conectados → Conectar um aparelho e ler o QR exibido no painel.
4. Aguardar o estado **Conectado** e conferir o número apresentado.
5. Em **Avisos**, salvar a preferência e conferir os números cadastrados em Equipe.
6. Em **Teste de envio**, para testar um envio real, informar o próprio número com DDD e clicar em
   **Enviar teste**. Há um intervalo mínimo de 30 segundos entre testes.

Pausar os avisos mantém o pareamento. **Desconectar** encerra e remove somente a
sessão desta propriedade; será necessário escanear outro QR para reconectar.
O QR expira e se renova durante o pareamento, e sai da tela ao conectar.

O aviso operacional informa quarto, serviço e observações. Um retorno de envio
não comprova leitura ou recebimento no aparelho: confira o WhatsApp de destino.
Os testes automatizados usam sockets e destinatários simulados.

Os textos dos serviços atribuídos, demandas de áreas, lembretes e teste manual
são configurados em **Modelos**. Cada propriedade tem seus próprios textos e
variáveis disponíveis. Salvar e restaurar não disparam avisos nem modificam a
conexão. Veja [Modelos de WhatsApp](MODELOS-WHATSAPP.md) para exemplos.

Alterações na preferência ficam identificadas como pendentes até salvar.
Trocar de seção ou consultar o estado não apaga essa edição. A atualização
manual do status permite uma tentativa a cada três minutos e mostra o contador
no botão. O acompanhamento automático continua restrito ao pareamento/reconexão,
com espera de cinco ou dez segundos e parada após três falhas seguidas.

Ao voltar da suspensão, a tela aguarda a validação da sessão do aplicativo e
consulta novamente a conexão. Controles e QR ficam indisponíveis enquanto o
estado não foi confirmado. A desconexão exige confirmação e o teste depende de
número conectado, avisos ativos e intervalo de 30 segundos; nada é enviado ao
simplesmente abrir uma seção. A pausa/suspensão não remove o pareamento.

## Persistência e execução

O conector consulta a versão de protocolo do WhatsApp Web antes de abrir o socket.
A consulta é compartilhada entre propriedades e reutilizada por seis horas. Se a
fonte falhar, uma versão confirmada há no máximo sete dias pode ser usada, com
nova tentativa limitada a cinco minutos. O conector não volta silenciosamente à
versão embutida que foi recusada com código 405 no diagnóstico de 01/12/2026.

A preparação tem prazo de 20 segundos; após criar o socket, o primeiro QR ou a
abertura da sessão deve chegar em até 30 segundos. Falhas temporárias mostram um
erro recuperável e preservam credenciais já pareadas e a preferência de avisos.
O estado inclui diagnóstico restrito a etapa, código numérico e data, sem QR,
telefone ou conteúdo de mensagens nos logs. O pareamento pelo telefone continua
sendo necessário para conectar uma conta pela primeira vez.

- Credenciais e chaves de sessão ficam criptografadas no Firestore, separadas
  por propriedade, usando a `ENCRYPTION_KEY` existente. Não trocar essa chave ao
  publicar. Nenhuma credencial WhatsApp fica em arquivos de sessão no Git.
- O QR existe somente na memória da instância que conduz o pareamento; consultas
  de estado são protegidas por login e permissão de gestão.
- O armazenamento de sessão não depende do Firebase Storage/Blaze usado pelas
  fotos. Auth e Firestore existentes continuam atendendo a conexão.
- A instância mantém o socket WhatsApp; a tela consulta o estado apenas durante
  pareamento/reconexão e enquanto estiver visível. Não há chamadas Artax nesse
  fluxo.
- No Railway, usar Node 24 e uma réplica. Uma reserva no Firestore impede que
  duas instâncias usem a mesma sessão ao mesmo tempo. O prazo de reserva é de
  120 segundos, renovado a cada 40 segundos enquanto a instância está ativa.
- Reinícios restauram sessões previamente pareadas. `WHATSAPP_AUTO_RESTORE=false`
  permite desabilitar essa restauração em um ambiente auxiliar. O encerramento
  normal do processo fecha os sockets e libera as reservas sem desparear a conta.

As variáveis antigas `WHATSAPP_DRIVER=webhook`, `WHATSAPP_WEBHOOK_URL` e
`WHATSAPP_TOKEN` permanecem apenas para compatibilidade de instalações anteriores
e testes isolados. A nova tela utiliza a conexão própria por QR.

## Referências de implementação

- [Baileys: conexão WhatsApp Web](https://github.com/WhiskeySockets/Baileys)
- [Persistência de credenciais e Signal keys](https://github.com/WhiskeySockets/docs/blob/main/authentication/session-management.mdx)
- [Ícones e prompts da nova gestão](ICONES-GESTAO.md)
