# Gestão por tipo de funcionário

Atualização de 30/11/2026, v49. A gestão é uma configuração do **tipo de funcionário**. Uma pessoa herda a função operacional e as abas autorizadas do tipo ao qual está vinculada. Não existe uma autorização individual para Camareira Adm.

## Configurar uma governanta

1. Entre como administrador ou gestor da propriedade e abra **Equipe → Tipos de funcionário → Cadastrar tipo**.
2. Em **Dados**, informe **Governanta** e escolha a atuação **Camareira**, para manter os quartos e os pedidos dos hóspedes no painel de trabalho.
3. Em **Gestão**, ative a opção e marque as abas que esse tipo poderá acessar.
4. Confira **Revisão** e salve.
5. Abra **Equipe → Pessoas → Editar dados** na funcionária e selecione o tipo **Governanta**. Salve as alterações.

Na próxima conferência de sessão ou ao atualizar o aplicativo, a funcionária terá **Governança, Admin e Histórico**. Em **Admin**, aparecem somente as áreas autorizadas. Governança continua mostrando o trabalho que ela pode assumir; Histórico continua sendo pessoal. Durante um atendimento em execução, a saída permanece bloqueada até concluir ou cancelar com justificativa.

## Seleção de abas

Podem ser autorizados: Solicitar serviços, Início, Quartos, Serviços, Equipe, Demandas, Financeiro, Relatórios, Serviço de quarto, Configurações, WhatsApp, Integração Artax e Perfil da propriedade. **Propriedades**, que permite administrar as casas do grupo, permanece exclusiva do administrador do grupo.

**Solicitar serviços** é a opção simples para quem apenas distribui Limpeza e Arrumação. O início de **Admin** abre diretamente os quartos, com filtros de situação e o botão **Solicitar serviço**. A solicitação tem três etapas: quarto, serviço e camareira responsável. Todas as camareiras ativas aparecem como destinatárias, incluindo a própria solicitante. Direcionar para si mesma deixa o serviço pendente; o início e a execução continuam em Governança. Uma camareira ocupada pode receber o serviço na fila. Essa autorização não libera áreas, tarefas avulsas, recorrências, alterações de quartos ou configurações. Para executar serviços, a solicitante usa **Governança**, como as demais camareiras.

Cada autorização abre a área correspondente. Algumas ações pertencem a outra área: distribuir um serviço em quarto exige Quartos ou Demandas; configurar o catálogo e a conferência exige Configurações; registrar pagamentos exige Financeiro. Integração Artax delegada permite consultar o estado e os registros, sem alterar as credenciais nem forçar sincronização.

A aba Equipe delegada não permite criar gestores, editar administradores ou configurar tipos e autorizações. Também não permite atribuir um tipo com acessos superiores aos de quem está operando. Configurar os tipos permanece exclusivo de administrador e gestor.

## Tipos e vínculo

O tipo Camareira padrão pode ter a gestão configurada, mas seu nome, sua atuação e sua disponibilidade são preservados. Alterar a gestão de um tipo vale para **todas as pessoas vinculadas a ele**. Para separar uma governanta das demais camareiras, cadastre um tipo próprio e vincule apenas as pessoas desejadas.

Tipos de outras funções continuam com suas demandas direcionadas e seu histórico. A função Camareira permite realizar trabalhos em quartos e pedidos dos hóspedes; selecionar abas de gestão, por si só, não concede essa função operacional.

Os tipos anteriores ficam com gestão desativada por padrão. O boolean antigo `camareiraAdmin` deixa de ser uma fonte de autorização e não promove automaticamente nenhuma pessoa ou tipo. A configuração do tipo ativo é a fonte de autorização.

## Validação de acesso

As permissões são derivadas do tipo ativo no backend. O menu e os links do frontend refletem essas permissões; chamadas diretas à API também são verificadas. Histórico pessoal e consultas de gestão usam contextos distintos. Uma alteração de tipo ou de abas é detectada na conferência da sessão e invalida as telas anteriores em memória, preservando a autenticação do dispositivo.

Não foram alteradas chaves, quartos ou reservas no Artax. Os testes usam respostas simuladas e emuladores, sem disparos reais de WhatsApp.
