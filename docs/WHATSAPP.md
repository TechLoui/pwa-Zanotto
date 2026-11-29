# WhatsApp da propriedade

O disparador faz parte do backend do PWA. A conexão usa QR Code e uma sessão
WhatsApp Web por propriedade, com Baileys. Não é necessário abrir Chromium no
servidor nem contratar um disparador externo.

## Conectar e testar

1. Entrar como administrador ou gestor e escolher a propriedade correta.
2. Abrir **WhatsApp** em Gestão da casa, ou em **Mais** no celular.
3. Clicar em **Conectar WhatsApp**. No celular, abrir WhatsApp → Aparelhos
   conectados → Conectar um aparelho e ler o QR exibido no painel.
4. Aguardar o estado **Conectado** e conferir o número apresentado.
5. Salvar a preferência de avisos e conferir os números cadastrados em Equipe.
6. Para testar um envio real, informar o próprio número com DDD e clicar em
   **Enviar teste**. Há um intervalo mínimo de 30 segundos entre testes.

Pausar os avisos mantém o pareamento. **Desconectar** encerra e remove somente a
sessão desta propriedade; será necessário escanear outro QR para reconectar.
O QR expira e se renova durante o pareamento, e sai da tela ao conectar.

O aviso operacional informa quarto, serviço e observações. Um retorno de envio
não comprova leitura ou recebimento no aparelho: confira o WhatsApp de destino.
Os testes automatizados usam sockets e destinatários simulados.

## Persistência e execução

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
