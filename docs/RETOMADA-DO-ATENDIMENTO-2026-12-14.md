# Retomada do atendimento e câmera — 14/12/2026

O relato de travamento, tela de recuperação e dificuldade para tirar fotos levou à revisão do fluxo de suspensão do PWA.

## Correções

- Suspender a sessão para reconectar não fecha mais a câmera. Ao ocultar a página, as tracks são encerradas; ao voltar, a mesma captura pode retomar, sem cancelar a promessa da foto. Uma foto já capturada mantém a prévia até confirmar ou descartar.
- Uma permissão de câmera que termina depois de cancelar ou enquanto a página está oculta não deixa tracks ativas. A troca de câmera mantém uma geração própria e descarta respostas antigas.
- A resolução ideal é 1280 × 960, com JPEG e carimbo, reduzindo uso de memória. Continua sendo captura ao vivo, sem galeria.
- Uma falha transitória na sessão de um serviço já aberto mantém a tela, a etapa, o relógio e as fotos visíveis. O aviso compacto oferece Reconectar; há até duas tentativas automáticas em primeiro plano. Ações de operação ficam suspensas até revalidar o acesso. Revogação/expiração efetiva de credencial continua seguindo a autorização do servidor.
- A consulta do mapa de quartos ou da lista de áreas pode falhar sem impedir a câmera de uma limpeza já em execução, desde que o registro da própria camareira e as regras de fotos tenham sido consultados com sucesso. Regras ou registro desatualizados continuam bloqueando ações.
- O instalador do PWA adia o aquecimento dos arquivos de uma nova versão durante atendimento/câmera. A atualização volta a preparar os arquivos quando o atendimento termina; não força recarga durante execução.

## Validação

- 300 testes unitários do frontend.
- Chrome e WebKit: desconectar e reconectar na conferência preserva o mesmo DOM das fotos; a finalização fica bloqueada durante a falha e é liberada depois da verificação; não há logout nem alteração de atendimento pelos testes.
- Chrome e WebKit: permissão concluída em segundo plano, retomada da captura, prévia preservada e confirmação de JPEG.
- Chrome e WebKit: falha simultânea no mapa e nas áreas não bloqueia a câmera de uma limpeza em execução quando o registro e as regras estão válidos.
- Registros reais foram apenas consultados. Não se cancelou, reiniciou ou concluiu serviço de operação como parte da verificação.

## Publicação

Pasta completa `output/ZANOTTO-HUB-PUBLIC_HTML`. Enviar seu conteúdo, inclusive `.htaccess`, diretamente à raiz pública vazia do subdomínio do aplicativo. O empacotador agora usa pasta como padrão e mantém ZIP somente com `--format zip` explícito. Os pacotes antigos desse PWA são removidos após conferir a pasta nova. Código, relatórios e outros projetos são preservados.

## Nome da própria solicitante

A regra anterior da governanta continua excluindo a própria pessoa da lista de direcionamento no Admin. Para atender pessoalmente, ela assume pelo painel Governança. Mudar essa regra exige também atualizar a autorização no servidor; não basta acrescentar o nome no seletor.
