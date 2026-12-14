# Serviços e visualização dos quartos — 14/12/2026

## Operação

- Limpeza e Arrumação deixam o quarto **Limpo** ao concluir. Ambas sincronizam a conclusão com o Artax, com retentativa durável em caso de indisponibilidade.
- Uma nova solicitação manual de Limpeza ou Arrumação marca o quarto como **Sujo**. O checkout continua abrindo uma nova limpeza.
- Arrumação continua permitida durante a hospedagem. A restrição de ocupação da limpeza automática é independente da regra de conclusão.
- Pedidos do hóspede mantêm o agendamento e o aceite próximos ao horário. Ao iniciar o atendimento, aplicam a governança do serviço; concluir Arrumação também limpa o quarto. Solicitar pelo QR não antecipa o início nem cria uma limpeza aberta para qualquer pessoa em uma suíte ocupada.
- O cancelamento de Arrumação preserva o pedido: solicitações públicas retornam à fila; direcionadas ficam para redirecionamento, com motivo e aviso. Preparar um pedido sem iniciar continua preservando o estado anterior do quarto ao desistir.

## Gestão e orientações

Em **Início → Ver serviço → Gerenciar serviço**, na **aba Quartos → Gerenciar serviço**, ou tocando no quarto com serviço no painel da governanta:

1. Edite **Orientações**, no início da janela.
2. Salve as alterações. O campo suporta até 1.000 caracteres.
3. A atualização preserva a atribuição, o contador, a etapa e as fotos. A responsável recebe a atualização no fluxo existente.

Serviço e responsável só podem ser trocados antes de iniciar. As permissões administrativas continuam sendo verificadas no servidor. Versões concorrentes das orientações geram conflito, sem sobrescrever silenciosamente a alteração de outra pessoa.

## Cards

- Serviço identificado por nome e ícone.
- Atribuição pendente: borda âmbar suave, etapa **Aguardando início** e flag com a responsável.
- Execução de Limpeza: borda âmbar animada; execução de Arrumação: borda azul-petróleo animada.
- Serviço ainda público: borda tracejada e **Disponível para a equipe**.
- Quarto sem serviço ativo não mostra responsável ou etapa inventada.
- O status de higiene e a etapa de execução são sinais independentes, permitindo continuar mostrando mudanças recebidas do Artax.
- Animação em CSS, sem novos contadores, consultas ou polling; desativada com a preferência de movimento reduzido.
- A aba Quartos mantém ordem numérica. A operação preserva check-in próximo e solicitações de hóspedes; trabalho assumido por outra pessoa permanece depois do que a camareira pode atender.

## Validação

- 325 testes unitários do backend e 299 do frontend passaram.
- Integrações em emuladores verificaram ocupação, Arrumação, conclusão no PMS simulado, reabertura por nova solicitação, cancelamento, execução única, orientações, concorrência e retentativas do Artax.
- Chrome e WebKit: gestão pelo início, governanta e Quartos; cards em 320, 390 e 1280 pixels; edição de orientações, movimento reduzido e preservação do relógio/fotos.
- Testes não alteram atendimentos reais nem enviam mensagens de operação.

## Publicação

Backend: publicar esta revisão no repositório conectado ao Railway.

Frontend: pacote `Zanotto-Hub-Hostinger-2026-12-14-servicos-e-cards.zip`, preparado para o `public_html` do subdomínio `app.grupozanottohotelaria.com.br`. Inclui as orientações da revisão anterior e os novos cards. Extrair o conteúdo na raiz pública, preservando `.htaccess`; enviar `app-version.json` ao terminar para anunciar a versão completa ao PWA. Não há migração nem reescrita em massa do histórico de serviços concluídos.
