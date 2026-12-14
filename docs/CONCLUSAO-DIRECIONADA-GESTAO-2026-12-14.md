# Marcar pedido direcionado como feito

A gestão abre **Gerenciar serviço → Marcar como feito → Confirmar como feito** em Início, Quartos, Serviços ou Solicitações da governança.

A ação atende Limpeza/Arrumação pendente ou em andamento com uma camareira direcionada pela gestão. A confirmação mostra quarto, serviço e responsável. Pedidos do hóspede, fila sem responsável, serviços avulsos e registros cancelados não recebem esse atalho.

## Resultado

- O mesmo atendimento passa para `concluida` e o quarto fica `limpo`, liberando o vínculo ativo.
- A sincronização do Artax usa a rotina existente com intenção persistida e reconciliação.
- O valor registrado na abertura (`valorAplicado`) vira o valor concluído. O lançamento aparece no financeiro e histórico da responsável, como **a receber**. A ação não marca pagamento nem aceita preço enviado pelo navegador.
- `concluidoEm`, `concluidoPor` e `conclusaoModo: gestao` identificam a confirmação. Não se inventa um horário de início para serviço pendente, nem se altera início/fotos de serviço já em execução.
- A conclusão da gestão dispensa o tempo e as fotos do fluxo operacional, pois confirma trabalho já realizado. A conclusão normal da camareira continua exigindo ambos.

## Controles

`POST /limpezas/:id/concluir-gestao` recebe `camareiraIdEsperada`, relê a autorização do tipo de funcionário e o vínculo do quarto dentro da transação. Permite gestor, administrador ou gestão delegada em Quartos, Demandas, Solicitações ou Serviços. Não basta enviar flags no corpo da requisição.

Uma mudança de responsável exige reabrir a confirmação. Cliques concorrentes/repetidos reconhecem a mesma conclusão sem alterar seu horário, valor ou pagamento. Encerrar um pedido na fila não libera outro atendimento em execução.

## Verificação

326 testes unitários backend, 303 frontend, 8 verificações da API com Auth/Firestore locais e 4 cenários visuais em Chrome/WebKit, em 390 e 1366 px. Incluem recebível, preço original, repetição concorrente, autorização revogada, isolamento entre propriedades, vínculo desatualizado, relógio/fotos da camareira e recuperação de erro no modal.

Os testes usam dados demonstrativos; nenhuma demanda real foi concluída.

## Publicação

Atualizar o backend e o conteúdo completo de `output/public_html` na Hostinger, incluindo `.htaccess`. Enviar `app-version.json` por último.
