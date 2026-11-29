# Modelos de WhatsApp

Em **WhatsApp → Modelos**, a gestão pode personalizar os textos dos quatro disparos existentes da propriedade:

| Modelo | Quando é usado | Variáveis específicas |
| --- | --- | --- |
| Serviço atribuído | Ao direcionar um serviço de quarto a uma camareira | `{camareira}`, `{primeiro_nome}`, `{quarto}`, `{servico}`, `{origem}`, `{observacao}` |
| Demanda direcionada | Ao direcionar um cuidado de área adicional | `{camareira}`, `{primeiro_nome}`, `{area}`, `{demanda}`, `{descricao}` |
| Lembrete de serviço de quarto | No lembrete de um atendimento agendado, respeitando a configuração existente | `{camareira}`, `{primeiro_nome}`, `{quarto}`, `{servico}`, `{horario}`, `{observacao}` |
| Teste de conexão | No envio manual da seção Teste de envio | Variáveis comuns |

Todos aceitam `{propriedade}` e `{link}`. O link leva à tela correspondente ao aviso; nos lembretes, identifica o pedido. `{horario}` usa a data e a hora de Brasília. Dados de identificação do hóspede, credenciais e telefones não são oferecidos como variáveis.

## Editar

1. Selecione o modelo pelo card.
2. Escreva o texto. Toque em uma variável para inseri-la na posição do cursor.
3. Confira a prévia, que usa dados ilustrativos e preserva as quebras de linha.
4. Toque em **Salvar modelo**. Os próximos avisos desse tipo usam o texto salvo.

Exemplo para uma demanda de área:

```text
Olá, {primeiro_nome}!
Precisamos de um cuidado em *{area}*.

*{demanda}*
{descricao}

Abra o atendimento: {link}
```

Cada tipo mostra somente suas variáveis disponíveis. Nomes desconhecidos, chaves incompletas e chaves duplicadas, como `{{area}}`, são recusados. O limite do modelo é de 3.000 caracteres; a mensagem gerada também é validada antes de enviar, com máximo de 4.000 caracteres. A substituição é literal e feita uma vez, sem executar código ou interpretar HTML.

Os rascunhos são preservados ao alternar entre modelos e seções da mesma página. **Restaurar padrão** pede confirmação e afeta apenas o modelo selecionado. Atualizar os dados preserva rascunhos ainda não salvos.

## Envio e consumo

Editar, visualizar, salvar e restaurar não enviam mensagens, não conectam o WhatsApp e não mudam a preferência de avisos. O editor funciona com o disparador desconectado. O envio real continua exigindo sessão conectada e avisos ativos.

A prévia é calculada no navegador, sem requisições por tecla. O catálogo é consultado ao abrir a seção e ao atualizar ou revalidar a sessão; o backend usa cache de 60 segundos por propriedade, invalidado ao salvar e restaurar. Os limites de envio existentes, o intervalo de 30 segundos dos testes e a proteção contra avisos duplicados continuam em vigor.

Sem modelos personalizados, o sistema usa os textos padrão. Salvar um modelo não dispara novamente demandas já atribuídas nem lembretes já processados.

## Validação de 29/11/2026

A suíte completa passou em **296 testes de backend**, incluindo os quatro disparos com modelos personalizados e transportes simulados. As **14 verificações da interface** cobriram telas de 320, 390 e 1366 pixels, prévia, variáveis, rascunhos, salvar, restaurar, teclado e retomada de sessão.

O backend foi publicado no Railway no commit `2642337`. A conferência com acesso real aprovou três verificações no navegador: catálogo e editor, prévia pela API sem persistência e layout móvel. Os textos já salvos e os status dos 26 quartos foram preservados; nenhuma mensagem real foi enviada.

O pacote do frontend está em `output/pwa-frontend-hostinger-modelos-whatsapp.zip`, ao lado do repositório, pronto para instalação na Hostinger. Evidências: [VALIDACAO-MODELOS-WHATSAPP-2026-11-29.json](VALIDACAO-MODELOS-WHATSAPP-2026-11-29.json).
