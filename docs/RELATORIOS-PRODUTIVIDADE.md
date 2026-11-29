# Relatórios e produtividade

A aba **Relatórios**, exclusiva da gestão, reúne indicadores, gráficos e comparativos de quartos, áreas adicionais e tarefas avulsas. O Início fica dedicado à operação atual dos quartos e não consulta o histórico de produtividade. A comparação usa o mesmo agregado do PDF; os filtros aplicados identificam o período e as pessoas incluídas.

## Gerar um PDF

1. Entre como administrador ou gestor, abra **Relatórios** e use **Exportar PDF**. O atalho em **Serviços → Relatório PDF** continua disponível.
2. Escolha o período. **Conclusão** mostra a produção entregue nas datas escolhidas. **Solicitação** mostra as demandas recebidas nessas datas e sua situação atual.
3. Escolha toda a equipe, um funcionário ou várias pessoas nos cartões.
4. Escolha quartos, áreas, tarefas avulsas ou todos. Um serviço específico restringe o relatório aos quartos.
5. Personalize o título e escolha gráficos, comparativo e valores financeiros. Os valores ficam desmarcados inicialmente.
6. Confira o resumo e toque em **Baixar relatório PDF**.

O arquivo usa a logo e as cores da propriedade ativa. A exportação CSV da listagem continua disponível separadamente, com os filtros operacionais já existentes. Ela usa a data de solicitação; o PDF permite escolher o critério.

## Leitura dos indicadores

- **Concluídos:** serviços finalizados dentro do recorte escolhido. Pedidos de hóspedes são contados pela execução, sem duplicar pedido e serviço.
- **Tempo médio real:** diferença entre início e conclusão, somente em serviços concluídos com datas válidas. O relatório informa quantas conclusões têm duração registrada. O tempo mínimo configurado não substitui a duração real.
- **Quartos, áreas e tarefas avulsas:** identificados separadamente no comparativo. Áreas adicionais têm valor zero.
- **Serviços e suítes:** usam os nomes e valores históricos gravados na execução. Mudanças posteriores no catálogo não reescrevem o passado.
- **Valores opcionais:** valor histórico, pago e a pagar dos serviços concluídos incluídos no recorte. Pago representa a situação atual do serviço; não significa pagamentos realizados durante as datas consultadas. O registro de pagamentos continua no Financeiro.
- **Comparação:** volume e duração precisam ser considerados junto aos tipos de serviço e suíte. Não há pontuação automática de desempenho.

Sem registros, o documento informa a ausência de serviços. Duração indisponível aparece como traço, sem transformar ausência de informação em zero minuto.

## Limites e acesso

O período máximo é de 366 dias. É possível selecionar até 50 funcionários ou toda a equipe. A leitura usa paginação e detecta cobertura acima de 20.000 documentos por coleção; nesse caso, o PDF é bloqueado até reduzir o período, evitando exportar uma comparação incompleta.

O agregado é exclusivo de administrador/gestor e restrito à propriedade ativa. Funcionários veem suas atividades e recebimentos, sem o comparativo da equipe. Quartos e pedidos dos hóspedes permanecem exclusivos do tipo Camareira. CPF, contatos, fotos, observações de hóspedes e credenciais não entram no agregado.

Os relatórios consultam somente o histórico no Firestore. Não fazem sincronização, requisições ao Artax ou alterações de status. Consultas iguais compartilham cache de até 60 segundos no backend. A aba consulta o histórico ao entrar ou aplicar outro recorte; retomar a sessão respeita o cache. Não há polling de produtividade, e a navegação pelo Início não carrega os gráficos históricos.

## Roteiro de conferência

1. Gere um PDF de um funcionário e confira seu nome, período, critério e totais.
2. Selecione duas pessoas e confira a tabela e o gráfico comparativos.
3. Compare os números do mês com o recorte correspondente no dashboard.
4. Ative somente Áreas e confira a separação dos quartos e os valores zerados.
5. Inclua os valores financeiros e compare os serviços concluídos com o Financeiro usando a mesma data de conclusão e seleção de pessoas.
6. Consulte um período sem serviços: deve aparecer o estado vazio, sem atividade inventada.
7. Suspenda o app durante a preparação: o modal deve fechar e não iniciar um download atrasado.

A validação em 29/11/2026 consultou a base real de 01/11 a 29/11 e encontrou **zero serviços concluídos**, com cobertura completa. Os cenários com produção e gráficos foram testados com dados sintéticos isolados, sem inserir esses registros na propriedade nem alterar o Artax. As capturas em Chrome não substituem uma conferência de download no aparelho físico após a publicação do frontend.

## Dependência do PDF

jsPDF 4.2.1, distribuição UMD local sob licença MIT. O arquivo é carregado somente ao gerar o PDF, sem CDN ou nova dependência do backend. Licença em `frontend/public/assets/vendor/jspdf-LICENSE.txt`.

Origem oficial: [jsPDF](https://github.com/parallax/jsPDF), [versão 4.2.1](https://github.com/parallax/jsPDF/releases/tag/v4.2.1). Tarball oficial npm SHA-1: `6ba0d263999313f91f369ee80ecf235046b2acd8`.
