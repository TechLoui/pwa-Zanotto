# Estado persistente do atendimento — 14/12/2026

## O que é preservado

- **Tempo:** calculado a partir do início gravado no servidor, sem recomeçar ao atualizar, fechar ou reabrir o app. Uma reconexão suspende ações até validar a sessão; não inicia, cancela ou reinicia serviços.
- **Etapa:** Detalhes, Execução e Conferência são salvas no aparelho por usuário, propriedade, tipo e ID do atendimento. Um novo serviço não herda a etapa de outro. A retomada continua obedecendo ao status real no servidor.
- **Orientações e fotos enviadas:** voltam do registro do atendimento. As prévias assinadas são consultadas novamente depois da retomada.
- **Foto ainda não enviada:** a captura é salva em IndexedDB antes de exibir sua confirmação. A conferência mostra a foto pendente e o botão **Retomar foto salva**. Reabrir esse botão apresenta a mesma foto; não exige uma nova captura.
- **Justificativa digitada:** o rascunho fica no aparelho, separado por pessoa e atendimento. Reabrir o formulário recupera o texto, sem confirmar um cancelamento automaticamente.

## Confirmação do envio

A captura tem um identificador estável. A API confirma o reenvio do mesmo conteúdo sem anexar uma segunda foto. Outro conteúdo usando o mesmo identificador é recusado. Se a confirmação da transação se perder, o objeto já vinculado à prova é preservado.

O rascunho só sai da interface após confirmar o envio ou retomar uma leitura do servidor que já contém essa captura. A finalização aguarda a consulta dos rascunhos e não prossegue enquanto há uma foto local pendente. A existência de um rascunho não conta como foto enviada.

## Aparelho e falhas de armazenamento

As fotos pendentes ficam no aparelho onde foram capturadas. São guardados os bytes JPEG como ArrayBuffer, evitando a falha de gravação de Blob observada no teste WebKit. Não são armazenadas credenciais no rascunho.

Se o navegador bloquear ou ficar sem armazenamento, o app mantém a foto em memória e informa para enviá-la antes de fechar. O aviso não promete gravação persistente nesse caso. Limpar os dados do site também remove rascunhos locais; registros já enviados continuam no servidor.

## Evidências

- 302 testes unitários do frontend e 325 do backend.
- 11 testes com transações locais e Storage simulado: edição autorizada, concorrência, imutabilidade após encerramento, reenvio, conteúdo divergente e perda da confirmação do commit.
- Chrome e WebKit, em Limpeza e Demanda: fechar/reabrir na conferência, foto capturada antes do envio, justificativa preenchida, falha de upload, recuperação da mesma captura e horário de início preservado.
- Regressão de câmera, reconexão e falha das listas secundárias passou nos dois motores.
- Nenhum atendimento real foi iniciado, cancelado ou concluído por esses testes.

## Publicação

Publicar o backend antes de enviar a pasta completa `output/ZANOTTO-HUB-PUBLIC_HTML`. A API mantém compatibilidade com clientes anteriores, sem `capturaId`. O frontend novo envia esse identificador no POST de fotos de limpeza e demanda. A pasta continua sem ZIP e deve ser enviada inteira à raiz pública do subdomínio.
