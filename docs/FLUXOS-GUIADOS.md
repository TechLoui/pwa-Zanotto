# Formulários e experiência no celular

Revisão de 29/11/2026, na branch `feat/casa-zanotto-php`.

## Organização dos processos

| Processo | Etapas |
| --- | --- |
| Nova demanda | Área → Cuidado → Equipe → Revisão |
| Cadastro ou edição de serviço | Dados → Atendimento → Valores → Revisão |
| Atendimento pelo QR | Acesso → Atendimento → Agendamento → Equipe → Revisão |
| Pedido do hóspede | Confirmação da hospedagem; depois Serviço → Horário → Revisão |
| Modelo de WhatsApp | Escolher o modelo; depois Mensagem → Prévia e salvar |
| Cadastro de camareira | Dados → Acesso → Revisão |
| Cadastro de propriedade | Propriedade → Identidade → Revisão |

Cadastro e edição de área ficam em uma janela curta: nome, tempo mínimo e valor adicional zerado. Login, preferência de avisos, teste de WhatsApp, regra de fotos e escolha de período continuam diretos por exigirem pouco preenchimento.

Financeiro e relatório de serviços mantêm as datas e o botão de aplicar visíveis. Camareira e tipo de serviço ficam em **Mais filtros**, com contador das seleções. Seleções restauradas abrem esse grupo automaticamente.

## Comportamento

- Título, etapas e botões permanecem no enquadramento do modal. Conteúdo maior rola dentro da etapa atual.
- No celular, a etapa atual mostra seu nome; as demais usam números. O fechamento fica no botão circular com X vermelho.
- Campos são validados antes de avançar. Voltar preserva os valores. Enter em uma etapa intermediária apenas avança após validar.
- A gravação só ocorre na revisão, mediante o botão final. Avançar, voltar e visualizar a prévia não consultam a API.
- A altura disponível acompanha `visualViewport`, inclusive alterações de altura e posição do teclado. Movimentos respeitam a preferência de reduzir animações.
- Observação do hóspede e variáveis de mensagens ficam recolhidas até serem necessárias. A prévia usa texto, sem executar HTML.
- Modelos de WhatsApp preservam rascunhos ao fechar ou alternar modelos. Restaurar o padrão exige confirmação separada. Editar e salvar modelos não dispara mensagens.
- Configuração de atendimento bloqueia a edição durante salvamento e suspensão da sessão. Erros de gravação preservam os campos; reabrir após cancelar usa a configuração salva.

## Verificação

**120 cenários de navegador aprovados, sem falhas**, com PHP e JavaScript reais locais e Firebase/API simulados. Incluem operação de demandas, preços por suíte, filtros, rascunhos, validação, duplicidade, expiração e retomada de sessão, além da navegação de gestor, administrador e camareira.

O enquadramento dos formulários foi verificado em 320×740, 390×844, 390×420 e 1366×590. A altura de 420 px simula o espaço reduzido pelo teclado; não substitui uma verificação em celular físico. Nos cenários avaliados, não houve rolagem horizontal nem rolagem do modal inteiro, e as ações permaneceram visíveis.

Também passaram a validação de sintaxe de dez arquivos PHP, seis arquivos JavaScript e 36 scripts renderizados. O [registro de resultados](VALIDACAO-FLUXOS-GUIADOS-2026-11-29.json) discrimina as suítes.

As verificações não alteraram quartos no Artax nem enviaram WhatsApp real. Regras de aceite, tempo mínimo, fotos, preços e limites de atualização foram preservadas.

## Publicação

O pacote `pwa-frontend-hostinger-fluxos-guiados.zip` está preparado para `app.grupozanotto.com.br`, conectado ao backend existente no Railway. Contém 115 arquivos; os 114 hashes do manifesto e 109 arquivos correspondentes ao código-fonte foram conferidos. Arquivos privados foram excluídos.

O cache do PWA foi atualizado para v14. Esta revisão altera o frontend; não exige nova publicação do backend. A publicação do pacote na Hostinger continua necessária para disponibilizar o novo visual no domínio público.
