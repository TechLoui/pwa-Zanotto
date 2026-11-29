# Relatório de testes — Casa Zanotto

29/11/2026, horário de Brasília. Branch `feat/casa-zanotto-php`.

## Estado consolidado dos fluxos

Consolidação após a operação sem turno/rodízio, o mapa compartilhado com primeiro
aceite, seleção por cards, Storage real, sessão persistente, contador com mínimo
de cinco minutos, recebimentos pessoais e revisão das abas da camareira. Esta consolidação
prevalece sobre as descrições das rodadas anteriores abaixo. Após o usuário
concluir o Blaze, a suíte global foi executada novamente e os fluxos antes
bloqueados por fotos foram testados no Firebase/Storage reais, em dados temporários.

**Ambiente de 29/11/2026:** backend `2c4de2f`, deploy Railway
`76551f6d-0b78-4985-9cd8-a074604fd8ac` SUCCESS, uma réplica.
Frontend revisado em `cfa6e20`, enviado à branch de trabalho.
O frontend PHP local
usou essa API publicada para primeiro aceite, início sem turno, câmera, fotos,
finalização e histórico. Nenhuma consulta PMS, alteração de
quarto da Casa ou mensagem foi feita para essa validação.

O frontend PHP local usa o backend publicado no Railway e os dados reais da
Casa Zanotto. O frontend em `app.grupozanotto.com.br`, na Hostinger, ainda não
foi homologado. O pacote mais recente preparado é
`output/pwa-frontend-hostinger-paineis-compactos.zip`, fora da pasta do repositório,
com 93 arquivos e sem credenciais privadas.

### Situação por fluxo

| Fluxo | Como funciona agora | Validação e condição restante |
|---|---|---|
| Login e permissões | Login único e sessão persistente no aparelho; retomada valida acesso/dados; rede temporariamente indisponível não encerra sessão; Sair/bloqueio continuam efetivos | SDK Firebase conserva a sessão; módulos versionados evitam misturar código antigo de autenticação |
| Propriedades e marca | Cadastro em etapas; seleção com logo; perfil para anexar/remover logo; cores automáticas e laranja sem logo; contexto da propriedade fixado por página | Troca, recarga, isolamento entre abas, erros e marca aprovados em testes isolados; Casa real consultada |
| Início | Camareira vê primeiro seus serviços assumidos, etapas, contador e fotos; atalhos para quartos/pedidos, valores do mês e até seis quartos por filtro | Mapa completo na aba Quartos; filtros locais; atualização manual dos quartos tem espera de três minutos |
| Quartos | Importação Artax; busca e filtros em cards; Limpo verde, Sujo vermelho, Limpando amarelo | 26 acomodações reais consultadas; filtros locais; sem cadastro manual nem QR nesta aba |
| Equipe e responsáveis | Cadastro guiado, telefone, perfis e ativação; não há entrada/saída de turno nem rodízio | Camareira ativa escolhe a demanda disponível; gestão acompanha responsáveis |
| Limpeza interna | Mapa compartilhado; primeira camareira que assume fica responsável; início separado; uma execução ativa por quarto; reatribuir enquanto pendente | Outra camareira vê responsável/estado, sem acessar fotos ou executar a tarefa alheia; ciclo com governança Artax real ainda separado |
| Fotos e conferência | Câmera, prévia, carimbo, redução, envio privado e URLs temporárias; mínimo geral configurável em Configurações | Upload real, leitura assinada, exclusão e finalização pela camareira aprovados em propriedade temporária; câmera Chrome simulada; aparelho físico no HTTPS final ainda a conferir |
| Serviços e relatórios | Período, camareira, serviço e situação; gráficos, CSV e impressão; gestão operacional separada dos pagamentos | Interface e leitura real aprovadas; limite de 1000 registros com aviso de resultado parcial, inclusive na exportação |
| Catálogo | Limpeza/Arrumação; edição guiada; produtividade por quatro tipos de suíte; liberação para hóspedes e tempo mínimo separados | Tabela do usuário para 26 acomodações; Standard/Gold 6/3, Gold Master 9/4,50, Presidencial 12/6, Bangalô 18/9; mínimo cinco minutos e valores históricos preservados |
| Contador e retomada | Começa em Iniciar, usa o início persistido e o relógio do servidor; a conclusão exige o mínimo e as fotos; não consulta a API por segundo | Navegador real fechado por 4 min 37,7 s; retomou de 00:00:22 para 00:05:05 sem senha e concluiu; falhas temporárias preservam sessão e bloqueiam ações até sincronizar |
| Financeiro | A pagar/Pagos/Total, valores por camareira, filtros, registrar/reverter até 200 concluídos por lote; histórico com autor e data | Consultas reais aprovadas; pagamentos/reversões testados isoladamente e em propriedade temporária; não efetua transferência bancária |
| Valores da camareira | A receber/Recebido e serviços correspondentes; começa em todo o período, com mês/sete dias/datas; somente leitura e somente da pessoa autenticada | UID e propriedade forçados no backend; totais completos mesmo com lista limitada a 1000; filtros de pagamento locais, datas de conclusão e pagamento identificadas |
| Histórico da camareira | Cards próprios com situação, serviço, horários, duração e fotos; filtros de situação/tipo e período em janela | Sem tabela, gráficos, controles de gestão ou pagamentos; serviço em aberto oferece retorno ao Início |
| QR do quarto | Aba Serviço de quarto reúne pedidos, 26 QR Codes existentes e configuração; impressão sem regenerar token | Consultas reais e impressão aprovadas; QR retirado do Início e de Quartos |
| Acesso do hóspede | Confirma telefone ou e-mail do titular, hospedagem atual, datas e quarto antes de liberar catálogo/pedidos; sessão de até 15 minutos em memória e revalidação das ações | Vínculo real correto aprovado e quarto errado recusado; CPF não é retornado pela API disponível; observação do PMS pode ter até cerca de 40 segundos de cache |
| Agendamento | Hóspede escolhe serviço liberado, dia, horário e observação; agenda em Brasília; limites e proteção contra duplicação | Implementado e testado; configuração real estava desabilitada na última consulta; definir agenda e liberar os serviços para hóspedes |
| Aceite da camareira | Pedido só aparece perto da hora, padrão 15 minutos configurável; primeira camareira ativa que aceita fica responsável, sem turno; iniciar a partir do horário | Agendar/aceitar não muda status Artax; iniciar gera a execução vinculada |
| Lembretes | Aviso persistido no painel com resumo e tentativa de WhatsApp para a responsável; rotina própria a cada minuto, sem consulta PMS | Testado com transporte falso; entrega real depende do pareamento, telefone e avisos; rotina independente de JOBS_ENABLED |
| WhatsApp | Seções Conexão/Avisos/Teste de envio, resumo persistente e ação contextual; disparador próprio por QR e sessão por propriedade; atualização manual com espera de três minutos | 41/41 cenários isolados da organização e dos fluxos aprovados; QR real gerado em rodada anterior, pareamento e recebimento real ainda não comprovados |
| Integração Artax | Somente status, última tentativa, métricas e logs sanitizados; consulta do monitor não chama PMS | Leitura real aprovada; sincronização PMS automática segue pausada; sem necessidade de webhook para o fluxo previsto |
| Layout e navegação | Marca da Casa, logo oficial, ícones próprios, relógio com segundos, transições e contadores; camareira tem Início/Quartos/Histórico/Valores/Mais; pedidos com cards Para assumir/Meus pedidos | Conferência isolada em 320/390/768/1366 px; exclusão de fotos com X e alvo de toque de 44 px; testar câmera e experiência final em aparelhos físicos após HTTPS |

### O que falta para usar a operação completa

1. **Dispositivo físico:** Storage resolvido e fluxo aprovado; conferir a câmera
   do aparelho da equipe no domínio HTTPS final durante um serviço operacional.
2. **WhatsApp:** parear o celular da propriedade, conferir telefones/avisos e
   confirmar o recebimento de uma mensagem real.
3. **Frontend público:** publicar o pacote PHP na Hostinger e conferir DNS,
   HTTPS, login, links QR e câmera em `app.grupozanotto.com.br`.
4. **Configuração operacional:** conferir a tabela de produtividade configurada,
   equipe real, horários e janela
   de aceite; habilitar pedidos e liberar os serviços disponíveis ao hóspede.
5. **Automação Artax:** homologar um ciclo operacional real com a recepção e
   habilitar a rotina de sincronização depois dessa conferência. Enquanto
   JOBS_ENABLED=false, não há detecção periódica automática de check-outs/sujeira.

### Diferenças funcionais ainda abertas

- Médias agregadas de duração por camareira/serviço; o cronômetro individual já existe.
- Histórico do tempo e das faixas horárias em que o quarto ficou sujo.
- Máximo atual de 10 fotos; a referência em áudio solicita até 3. O mínimo é
  configurável por propriedade, padrão 1.
- A camareira escolhe um quarto sujo disponível; não há turno/rodízio. A criação
  administrativa já direcionada a uma pessoa continua separada: gestão pode
  corrigir a atribuição pendente depois da abertura.
- Toda conclusão exige início válido e tempo mínimo cumprido, inclusive pela
  gestão. A permissão própria do gestor quanto às fotos permanece distinta.
- CPF não disponível no PMS acessível. A alternativa implementada é o telefone
  ou e-mail do titular, validado contra a hospedagem atual e a unidade.

### Economia de requisições e preservação da operação

O cliente Artax centraliza o tráfego no backend, com orçamento padrão de
30 chamadas/minuto por credencial **neste processo**, cache de GET, reaproveitamento
de consultas simultâneas, fila e tratamento de Retry-After/429. Esse orçamento
não contabiliza os outros motores que usam a mesma credencial. Uma réplica está
ativa no Railway. A sincronização prevista é de cinco minutos quando habilitada;
o monitor e seus filtros não disparam consultas ao PMS. A validação da hospedagem
consulta o PMS quando necessário e reaproveita resultados por um prazo curto.

O intervalo de três minutos dos botões de atualização manual é um controle da
interface; não significa que todas as consultas automáticas do app tenham esse
intervalo. O Início mantém sua leitura periódica da API do aplicativo, enquanto
o monitor Artax faz uma carga inicial e atualização manual. Os filtros operam
nos dados já carregados.

Nenhuma chave Artax foi girada ou configuração do motor alterada. A rodada
controlada anterior restaurou **26/26 status ao snapshot inicial**, com zero
diferenças: naquele momento eram 18 sujos e 8 limpos. Isso é evidência da
restauração, não uma nova leitura do estado atual dos quartos. Testes temporários
foram removidos; não foram deixados pedidos, contas de equipe, serviços executados
ou pagamentos fictícios na Casa.

### Resultado dos testes disponíveis

- **Abas sem apresentação: 33/33 conferências de interface aprovadas.** As 12
  páginas privadas, incluindo as versões de gestão e camareira, abrem nos
  controles e no conteúdo. Foram retirados chamada, título visual grande e
  descrição inicial; títulos acessíveis não ocupam espaço. Botões de atualizar,
  cadastrar e exportar continuam disponíveis. Conferidos celular/desktop,
  modais e ausência de erros JavaScript, sem consultas ou escritas reais.

- **Organização do WhatsApp: 41/41 cenários de interface aprovados**, incluindo
  as três seções em 320/390/768/1366 px, teclado, rascunho de preferência, QR,
  estados da conexão, intervalos, erros, suspensão e BFCache. Trocar de seção
  não consulta a API nem envia mensagens. O botão Conectar ficou visível na
  primeira tela em celular e desktop. A conferência usou SDK/API simulados,
  sem conectar números, enviar mensagens ou alterar dados reais.

- **Última suíte global backend: 252/252 aprovados**, 32 arquivos, zero falhas,
  ignorados ou cancelados; 64,0 segundos. Auth/Firestore/Storage emulados e tráfego
  externo bloqueado. Substitui as contagens históricas de 71/87/136/199/208/216/234/239.
- **Produtividade por suíte:** 11/11 cenários de interface, sete verificações
  puras independentes e PWA v10 aprovados. Conferidos 52 preços (dois serviços
  nas 26 acomodações), quatro famílias e oito categorias Artax, além de tabela
  incompleta/desconhecida, decimais, legado, modalidades e isolamento. A suíte
  global inclui pedidos de hóspedes, primeiro aceite e manutenção do preço
  anterior após editar o catálogo. Sem novas chamadas de PMS nesses testes.
  A configuração real foi aplicada às duas tabelas da Casa e lida novamente:
  26 acomodações cobertas, sete leituras da API do PWA e dois PATCH de catálogo,
  zero PMS. Mínimos, permissões, campos anteriores, status dos quartos e registros
  financeiros preservados. Não foram criados serviços reais para validar preços.
- **Sessão e contador:** 10/10 testes da API cliente e 5/5 cenários de interface
  isolados aprovados, incluindo rede indisponível, retomada, relógio do aparelho
  alterado, contexto da propriedade e tempo mínimo combinado com fotos.
- **Painel da camareira: 58/58 cenários de interface aprovados**, com PHP e
  módulos reais e API/SDK simulados: cinco abas em 320/390/768/1366 px, navegação,
  filtros, valores próprios, ausência de dados alheios, datas, limites, erros,
  vazio, retomada, fotos e mínimo. Inclui seis regressões da gestão. Corrigido
  o caso em que repetir uma consulta com saldos iguais deixava os números em
  branco: a limpeza do valor agora cancela a animação anterior e reinicia a
  referência. PWA com cache v9 aprovado separadamente. Essa rodada não criou
  contas, pagamentos ou serviços em produção e não chamou Artax.
- **Retomada real e mínimo de cinco minutos: 13/13 verificações aprovadas.**
  Firebase, API e Storage reais em propriedade temporária; navegador inteiramente
  fechado durante parte da execução e reaberto sem senha. Tentativa antecipada
  com foto recusada pelo backend; conclusão pela interface após cinco minutos.
  Contagens e hashes originais restaurados; zero chamadas Artax.
- **Serviço de quarto:** 3/3 fluxos de UI isolados (gestão, hóspede e camareira),
  2/2 verificações focais, consultas reais e vínculo real da hospedagem aprovados.
- **Menu lateral retrátil:** 8/8 cenários aprovados; o último ajuste do menu Mais
  foi conferido em 320/390 px, com fechamento, foco, Escape e toque externo,
  sem consultas adicionais.
- **Fotos reais após Blaze: 13/13 verificações aprovadas**, incluindo o fluxo de
  câmera/captura, upload, miniaturas privadas, exclusão, conclusão e histórico na
  interface. O Chrome usou câmera simulada; armazenamento, autenticação e API
  eram reais. WhatsApp/serviço operacional com Artax não foram homologados nessa rodada.

As contagens de rodadas históricas e regressões não são somadas entre si.
Evidências: [abas compactas](VALIDACAO-ABAS-COMPACTAS-2026-11-29.json),
[organização do WhatsApp](VALIDACAO-WHATSAPP-SECOES-2026-11-29.json),
[produtividade por suíte](VALIDACAO-PRECOS-SUITE-2026-11-29.json),
[painel e recebimentos da camareira](VALIDACAO-PAINEL-CAMAREIRA-2026-11-29.json),
[sessão e mínimo](VALIDACAO-SESSAO-CONTADOR-2026-11-29.json),
[primeiro aceite](VALIDACAO-PRIMEIRO-ACEITE-2026-11-29.json),
[Storage real da rodada anterior](VALIDACAO-FOTOS-STORAGE-2026-11-29.json),
[suíte anterior de serviço de quarto](VALIDACAO-SERVICO-QUARTO-TESTES-2026-11-29.json),
[serviço de quarto real](VALIDACAO-SERVICO-QUARTO-REAL-2026-11-29.json),
[vínculo de hospedagem](VALIDACAO-HOSPEDAGEM-REAL-2026-11-29.json) e
[menu retrátil](VALIDACAO-MENU-RETRATIL-2026-11-29.json).
O [guia de testes](GUIA-DE-TESTES.md) separa consultas das ações operacionais.

## Registro histórico das rodadas

As seções seguintes preservam a evolução dos testes. Descrições de QR anônimo,
agenda ausente, QR no Início, Storage bloqueado, turno/rodízio, telas antigas ou contagens anteriores foram
substituídas pelas implementações e pela consolidação acima.

O administrador foi atualizado para **zanotto@admin.com**, com a senha solicitada.
O mesmo UID, perfil e permissões foram preservados. A senha não faz parte deste
relatório nem do repositório.

**Os 26 quartos terminaram com os mesmos status que tinham antes dos testes no
Artax: 18 sujos e 8 limpos. Nenhuma ordem de serviço foi criada ou encerrada.**

## Ambientes e significado dos resultados

- **Real:** Firebase `cutroom-9104a`, login e consultas locais, mais um teste
  limitado de status no Artax usando as credenciais atuais.
- **Emulado:** Auth, Firestore e Storage locais, projeto `demo-camareira`, Artax
  e WhatsApp falsos. Nenhuma credencial de produção foi carregada nessa suíte.
- **Interface simulada:** PHP e JavaScript reais em Chrome isolado, com SDK de
  autenticação/API substituídos por respostas em memória. A câmera usa dispositivo
  falso do navegador. Isso valida a interface, sem aprovar os serviços externos.

As rotinas automáticas permaneceram desligadas no localhost e no Railway para
evitar alterações fora do teste controlado. A Casa não recebeu contas, tarefas
ou pagamentos fictícios.

## Testes automatizados e navegador real

| Camada | Resultado | Evidência |
|---|---|---|
| Backend: unitários e E2E emulados | **87/87 aprovados**, sem ignorados; 47 unitários + 40 E2E | Dez arquivos de `backend/test/`; execução de aproximadamente 73 segundos |
| Interface com serviços simulados | **28/28 cenários aprovados**, após corrigir dois defeitos | PHP e módulos reais; login, perfis, cadastros, limpeza, fotos/câmera, financeiro, QR, integração e erros |
| Login e painel com Firebase real | **14/14 verificações aprovadas** | Senha errada recusada, novo acesso aceito, redirecionamento, Casa real, 26 quartos, gráfico, filtros, busca, Mais, recarga, saída e proteção de páginas |
| API local + Firebase real em dados temporários isolados | **23 aprovados, 1 bloqueado, 0 falhas** | 62 chamadas à API local, zero PMS; upload real bloqueado por Storage ausente |
| Câmera após a correção | **7/7 cenários aprovados** | Captura normal, trocar/refazer/descartar, permissão negada, cancelamento durante abertura, respostas fora de ordem, callback de imagem atrasado e falha ao gerar imagem |
| Sintaxe | Aprovada | PHP e scripts inline renderizados; módulos JavaScript alterados |

Os 47 unitários já estão incluídos nos 87: não são 134 testes distintos.
Os sete testes de câmera também estão incluídos nos 28 cenários de interface.
As evidências de UI foram consolidadas pelo último resultado de cada cenário;
os casos inalterados não foram repetidos depois de correções localizadas.

## Fluxos exercitados

| Fluxo | Resultado e ambiente | Limite da conclusão |
|---|---|---|
| Login geral e redirecionamento por perfil | Admin real aprovado; gestor e camareiras validados também com contas temporárias no Firebase real | Nenhuma pessoa fictícia permaneceu cadastrada na Casa |
| Sessão, renovação de token, saída e bloqueio sem login | Aprovados no navegador; caso de 401/renovação exercitado com API simulada | Não foram revogadas sessões administrativas apenas para provocar erro |
| Propriedades e troca rápida | Cadastro, seleção, marca por contexto e restrições exercitados | Propriedades de teste não são hotéis reais |
| Logo, cores e identidade | Prévia, extração de cor, salvar/remover, formatos inválidos e persistência exercitados | Não foi substituída a marca da Casa |
| Quartos | Cadastro, busca, filtros, nomes longos, status e regras exercitados | Os testes administrativos usam dados isolados |
| Turnos e distribuição | Check-in/out, rodízio, fila, troca de responsável e encerramento pelo gestor exercitados | Sem enviar mensagens a funcionários reais |
| Limpeza | Solicitação, idempotência, início, conclusão, cancelamento e acesso por responsável exercitados | Ciclo completo com Artax real e fotos continua pendente |
| Fotos e câmera | Captura, JPEG, prévia, carimbo, remoção, mínimo de fotos e encerramento de stream testados | Upload no Storage real está bloqueado pela configuração descrita abaixo |
| Financeiro | Valores por categoria, resumo, pagamento, reversão, seleção, atomicidade e eventos exercitados | Marcar pago registra o estado; não realiza transferência bancária |
| QR público | Consulta, solicitação única, repetição, erro, código inválido e propriedade inativa exercitados | Não valida CPF ou ocupação atual |
| Artax | Autenticação atual, cache, fila, quota, 429/backoff, falhas e reconciliação nos testes isolados; leitura/escrita de status reais aprovadas | Não foi provocada uma sobrecarga na API real nem executada sincronização geral |
| Layout e navegação | Menus por perfil, Mais/dropup, teclado, celular e desktop conferidos | Dispositivos físicos e hospedagem final não foram homologados nesta rodada |

## Firebase real: operação isolada e limpeza

Uma propriedade temporária, sem integração Artax, foi criada para exercitar
persistência real sem operar os quartos da Casa. Foram usados um gestor, duas
camareiras e quatro quartos virtuais com `artaxId=null`, sem telefones de equipe.

Passaram cadastro e marca, permissões, regras, valores, fila/idempotência,
atribuição, rodízio 2/2, isolamento de tarefas, início, bloqueio de saída em
execução, exigência de fotos, conclusão pelo gestor, financeiro, pagamento e
reversão idempotentes, rejeição atômica de lote inválido, cancelamento, repasse de
fila, headers forjados e bloqueio de propriedade/QR inativos.

O upload de imagem válida retornou HTTP 500 por Storage não provisionado.
A camareira **não** concluiu sem as fotos exigidas; a regra não foi reduzida
para obter uma aprovação artificial. A conclusão pelo gestor foi testada como
uma permissão própria e separada.

Ao final foram removidos os três usuários e perfis de teste, os quatro índices
QR e toda a propriedade temporária, incluindo tarefas e eventos financeiros.
Nenhuma foto foi armazenada.

| Recurso | Antes | Depois |
|---|---:|---:|
| Usuários Auth | 1 | 1 |
| Perfis | 1 | 1 |
| Propriedades | 1 | 1 |
| Índices QR | 26 | 26 |
| Quartos da Casa | 26 | 26 |
| Limpezas da Casa | 0 | 0 |

Além das contagens, os hashes dos dados funcionais desses seis grupos ficaram
iguais. No Auth, foram comparados UID, e-mail, permissões e ativação; metadados
normais de login foram excluídos. O administrador solicitado permanece ativo.

## Artax: fotografia inicial, teste e restauração

Foi obtido um snapshot novo das duas páginas de governança, antes de alterar
qualquer status. O teste usou somente **Suíte Standard(01), ID 25142**, inicialmente
limpa, sem ordens futuras e sem limpeza ativa no aplicativo.

| Etapa | Resultado |
|---|---|
| Snapshot inicial | 26 quartos: 18 `dirty`, 8 `clean` |
| Verificação imediatamente anterior | Quarto continuava `clean`, sem ordens |
| Alteração de teste | `clean → dirty`, confirmada por nova leitura |
| Restauração | `dirty → clean`, confirmada por nova leitura |
| Conferência final de todas as páginas | **26/26 iguais ao snapshot inicial**, diferença zero |
| Ordens | Zero criadas/encerradas; ordens do quarto preservadas |

**Consumo desta rodada:** 8 chamadas Artax, sendo 6 GETs e 2 PATCHes. O pico
medido foi de **6 requisições em uma janela de um minuto**. A autenticação,
credenciais e configurações dos motores foram preservadas. Esses números são
das chamadas deste teste, não do consumo agregado de outros motores.

O Artax não oferece CAS/If-Match pelo cliente atual. Foram usadas leituras novas,
um único quarto e um intervalo curto; não houve PATCH de restauração em massa.
A verificação final confirmou o resultado, sem assumir que a API oferece uma
transação atômica de restauração.

A comparação por quarto está em [RESULTADO-ARTAX-2026-11-29.json](RESULTADO-ARTAX-2026-11-29.json).
O resumo dos resultados e a prova de limpeza estão em
[EVIDENCIAS-DE-TESTES-2026-11-29.json](EVIDENCIAS-DE-TESTES-2026-11-29.json).

## Defeitos encontrados e corrigidos

1. **Seleção de pagamentos:** após atualizar o histórico, a opção de selecionar
   todas podia ficar marcada com zero itens selecionados. O controle agora
   reflete os itens concluídos elegíveis, incluindo seleção parcial e ausência
   de itens; pagamento, reversão e filtros foram rechecados.
2. **Câmera após cancelar:** um `getUserMedia` lento podia entregar um stream
   depois de fechar a tela. A câmera agora para resultados atrasados e ignora
   gerações antigas. Também descarta callbacks de imagem após cancelar e espera
   um frame válido antes da captura. Os cenários de regressão foram aprovados.

Os timeouts de espera do próprio harness foram corrigidos na automação e
reexecutados; não foram classificados como defeitos do sistema.

## O que ainda falta

| Prioridade | Pendência | Ação necessária |
|---|---|---|
| Antes de usar fotos reais | Firebase Storage ainda sem bucket; usuário confirmou que o Blaze não foi concluído | Concluir cobrança, criar bucket, conferir regras/permissões e testar upload, URL assinada e exclusão |
| Antes de liberar a automação | Rotina Artax permanece pausada | Homologar um ciclo real com a recepção e fotos; habilitar apenas uma instância de sincronização |
| Antes de divulgar o endereço final | Frontend PHP/HTTPS/domínio da Hostinger sem homologação nesta rodada | Publicar o pacote atualizado e conferir DNS, HTTPS, Firebase Auth e câmera no celular |
| Para entrega de mensagens | Disparador próprio e conexão WhatsApp por QR implementados | Parear pelo celular e verificar um envio real no número informado |
| Antes de divulgar QR | QR sem CPF, vínculo à ocupação e expiração no check-out | Implementar e testar a autorização ligada à reserva |
| Requisitos operacionais anteriores | Agenda/horário e escolha livre de quarto | Implementar os fluxos restantes definidos na auditoria; catálogo Limpeza/Arrumação e preços já disponíveis |
| Indicadores e regras adicionais | Cronômetro/médias/tempo de quarto sujo e limite solicitado de três fotos | Completar implementação e ampliar a validação correspondente |

O limite implementado de fotos continua sendo dez; não foi anunciado como três.
Os eventos financeiros são preservados no backend e agora apresentados em
**Ver histórico**, com pagamentos e reversões. As demais lacunas estão em
[AUDITORIA.md](AUDITORIA.md).

Não foi aprovada a conclusão real pela camareira com fotos enquanto o Storage
estiver ausente. Sucesso em emuladores não substitui essa validação.

## Ajuste posterior — cores automáticas pela logo

O envio da logo passou para **Perfil da propriedade** (`/propriedade`), acessível
pelo cabeçalho e por **Editar perfil** em Propriedades. O item Identidade visual
e o seletor manual de cores foram removidos; o endereço antigo redireciona para
o perfil. Sem logo, inclusive com cor antiga armazenada, o tema usa `#b9470b`.

O fluxo foi verificado em **1366 × 600** e **390 × 844**, com autenticação e API
simuladas somente em memória: upload de PNG azul, extração automática, envio
otimizado, salvamento, recarga, troca de propriedade, remoção e retorno ao
laranja. O cadastro inicial com logo também foi exercitado. A cor extraída
`#2456a6` apresentou contraste **7,10:1** com texto branco.

Os módulos foram versionados de forma consistente para evitar misturar o HTML
novo com o editor antigo no cache do PWA. Houve exatamente **uma consulta de
perfil por navegação**, sem duplicação do bootstrap. Os **cinco testes unitários
de marca** passaram. Nenhuma chamada real ao Firebase ou Artax foi feita nessa
regressão; a marca e os status da Casa Zanotto foram preservados.

## Ajuste posterior — ícones e cores dos estados

Os quartos passaram a usar **Limpo (verde), Sujo (vermelho) e Limpando
(amarelo)** nos indicadores, filtros, badges e gráfico. Três PNGs transparentes
gerados com ImageGen substituem os anteriores: toalha com brilhos, pegadas com
sujeira e vassoura varrendo. Originais e prompts em
[ICONES-ESTADOS.md](ICONES-ESTADOS.md).

**4/4 casos aprovados:** painel e cadastro de quartos em 1366 × 600 e
390 × 844, com três quartos simulados e uma marca azul para comprovar que os
estados não herdam a cor da propriedade. Contagens, gráfico e ícones conferidos;
**12 filtros por estado** retornaram o quarto correto sem requisições adicionais.
Sem overflow, erros JavaScript, imagens ausentes ou alterações reais. Os valores
internos da API e os status Artax foram preservados.

## Gestão de serviços, financeiro e WhatsApp por QR

- **Serviços:** catálogo por propriedade com Limpeza e Arrumação, cadastro,
  edição, ativação e preços por serviço/categoria. A execução preserva o nome e
  preço aplicado; alterações futuras da tabela não reescrevem o histórico.
- **Financeiro:** lançamentos por data de conclusão, filtros, pagamentos e
  reversões de até 200 itens e sequência de eventos com identificação do autor.
- **WhatsApp:** disparador próprio com QR, sessão criptografada no Firestore,
  isolamento por propriedade, reconexão limitada, fila de envios e desconexão.
  As consultas de estado não iniciam conexão. Não usa um provedor externo.

Validação isolada: **136/136 testes globais aprovados**, com Auth/Firestore/Storage
emulados, chaves efêmeras de teste, jobs desligados e fetch externo bloqueado.
Após a suíte global, quatro casos de concorrência encontrados na revisão foram
acrescentados: a suíte final da sessão passou **17/17**; authstore **7/7** e
reserva de sessão **3/3** também passaram. Não somar esses resultados como se
fossem uma segunda execução global. A revisão independente confirmou que
desconectar impede um envio que aguardava a renovação da sessão.

Interface: **9 cenários de serviços/financeiro**, **2 de nomes de responsáveis**,
**6 da conexão QR**, um caso adicional de intenção de sessão e duas janelas de
notebook de 520 px de altura aprovados. Nove links e Sair permanecem visíveis;
os filtros locais não disparam chamadas PMS. Os testes usaram respostas em memória
e sockets simulados, sem mensagens reais ou alterações na Casa.

Guias: [Serviços e financeiro](SERVICOS-FINANCEIRO.md) e [WhatsApp](WHATSAPP.md).
O pareamento e a confirmação de recebimento no celular dependem da leitura do
QR pelo responsável.

### Validação real após publicar

O backend foi publicado no Railway, com instalação limpa de produção e versão
do npm fixada em 11.6.2. O lockfile também foi validado pelo npm 12 para Linux,
sem alterar versões de dependências de execução.

Com login real do administrador, as novas consultas de Serviços e Financeiro
retornaram HTTP 200; os totais corresponderam aos lançamentos existentes. A
conexão real do WhatsApp produziu um **QR PNG de 320 px**, validado pelo cabeçalho
do arquivo, e entrou em **aguardando_qr**. Não houve leitura pelo celular nem
envio de mensagem. O QR expirou normalmente sem pareamento; clicar em Conectar
gera outro.

O frontend PHP no localhost foi conferido contra o backend publicado, com login
real pelo navegador e leitura das três telas, sem erros JavaScript, overflow,
requisições de escrita na API ou chamadas PMS. Evidências sanitizadas, sem
senha, token ou conteúdo do QR:

- [Geração real do QR e consultas](VALIDACAO-QR-REAL-2026-11-29.json).
- [Interface real e conexão com o backend](VALIDACAO-GESTAO-REAL-2026-11-29.json).

Durante essa verificação, o login revelou uma submissão nativa antecipada antes
de o módulo de autenticação carregar. O envio agora fica bloqueado até o handler
estar pronto, há prevenção síncrona de submissão e o fallback utiliza POST para
não colocar a senha na URL. O login real passou após a correção. Uma regressão
com o módulo atrasado aprovou **2/2 casos**: Enter e submissões antecipadas não
navegam nem enviam credenciais; depois de carregar, o login redireciona corretamente.

A revisão automática bloqueou iniciar um novo processo de backend local, sem
detalhar o motivo. Por isso, a configuração local ignorada pelo Git aponta o
frontend no localhost ao backend Railway já autorizado, preservando os processos
locais anteriores. O pacote Hostinger utiliza esse mesmo backend.

## Acessos rápidos dos quartos no Início

Os cards agora permitem solicitar Limpeza ou Arrumação, consultar o serviço
ativo e abrir/imprimir o QR existente do quarto. O gerenciamento abre o histórico
filtrado por quarto, incluindo serviços antigos ainda em andamento.

Validação com respostas simuladas: **4/4 cenários de interface** aprovados para
gestor e camareira em 1366×600 e 390×844; **3/3 cenários do filtro por quarto**
também aprovados. Erros preservam serviço e observação; submissões simultâneas
geram somente um POST. O catálogo carrega uma vez ao abrir a solicitação e o QR
fica em cache ao reabrir o modal, sem regeneração do token.

Sem erros JavaScript, imagens ausentes ou overflow horizontal. A camareira não
recebe ações ou consultas de gestão. Lint PHP e compilação dos scripts passaram.
Esses testes não fizeram requisições reais à API nem alteraram status no Artax.

## Transições e contadores da interface

Transições curtas entre documentos PHP, entrada escalonada de títulos, painéis
e listas, modais e preenchimento do gráfico de quartos. Quinze indicadores de
Início, Quartos e Financeiro contam a partir de zero na abertura, com formatação
de quantidades, percentuais e reais. Atualizações partem do valor atual; valores
iguais não reiniciam a contagem. Leitores de tela recebem o valor final.

**4/4 contextos aprovados:** 1366×600 e 390×844, cada um com movimento normal e
reduzido. Conferidos navegação PHP Início → Quartos → Financeiro → Início,
conteúdo inserido depois da API, contagem inicial, atualizações, filtros, modal
de solicitação, dropup e links com Ctrl/clique e nova aba. As listas não repetem
a entrada a cada atualização. Movimento reduzido exibe os valores imediatamente
e não executa entradas WAAPI.

**1/1 caso adicional aprovado:** com o arquivo de animações indisponível, o
painel e o login continuam funcionando e os indicadores mostram valores finais.
Não foram encontrados erros JavaScript inesperados ou overflow horizontal.
Todas as respostas de API foram simuladas; nenhuma chamada real ou alteração
de status no Artax foi feita. A navegação mantém uma autenticação por documento,
sem requisições extras para executar as animações.

**2/2 verificações focais aprovadas:** o evento `pagereveal` confirmou uma
transição nativa entre Início e Quartos com movimento normal e nenhuma com
movimento reduzido. Trocar a preferência para reduzir durante uma contagem
exibiu imediatamente R$ 9.876.543,21, sem quadro ou animação pendente.

Detalhes e referências: [Movimento da interface](MOVIMENTO-INTERFACE.md).

## Atualização manual do Início

O botão Atualizar permite uma tentativa a cada três minutos por usuário e
propriedade. Depois do clique, fica desabilitado com o tempo restante no próprio
botão; o prazo permanece ao navegar, recarregar ou abrir outra aba. O relógio
monotônico mede a espera na página ativa, sem liberar o botão por um ajuste no
relógio do sistema. O limite é reservado antes das consultas, inclusive em caso
de erro; abas simultâneas usam Web Locks quando disponível. O contador não faz
consultas à API. A primeira carga e o polling existente não consomem o limite
do botão manual.

**2/2 contextos aprovados** em desktop e celular: cliques repetidos e duas abas
simultâneas geraram apenas três GETs para uma atualização; contador e cliques
bloqueados não fizeram consultas. Conferidos expiração dos 180 segundos,
persistência, isolamento por usuário/propriedade, erro 503 e avanço do relógio.
Os nove GETs observados durante três minutos virtuais vieram somente do polling
existente de 60 segundos. Sem overflow ou erros JavaScript inesperados; todas
as consultas foram simuladas, com zero chamadas reais ao Artax/PMS.

## Relógio do cabeçalho

Data e horário HH:mm:ss aparecem em duas linhas compactas, no fuso
America/Sao_Paulo. O relógio atualiza localmente a cada segundo e retoma a hora
atual ao voltar à página. Conferência em 1366×600 aprovada, inclusive com o
navegador configurado em UTC: data/hora corretas, avanço dos segundos, sem
overflow, erros JavaScript ou consultas adicionais à API.

## Organização de Quartos, Configurações e Serviços

Quartos utiliza cards Todos, Limpo, Limpando e Sujo, com contagens da coleção
carregada e busca combinável. O cadastro manual de quartos foi retirado. As
acomodações vêm da Artax; nenhum cadastro, status ou credencial real foi alterado.

Configurações reúne a conferência geral da propriedade e o acesso ao Catálogo
de serviços. O mínimo de 0 a 10 fotos vale para todos os quartos e serviços da
propriedade selecionada. O catálogo fica em `/configuracoes/servicos`; a aba
`/servicos` é destinada ao acompanhamento e relatórios. `/limpezas` redireciona
preservando os filtros. Pagamentos são gerenciados no Financeiro.

- Quartos: **3/3 verificações aprovadas** em 320, 390 e 1366 px. Contagens,
  combinação de busca/status, teclado, solicitação e QR conferidos com mocks,
  sem GET de regras, POST de cadastro ou consultas extras ao trocar os cards.
- Configurações/navegação: **5/5 verificações aprovadas**. Testados 0/3/10 fotos,
  rejeição de 11, erro e retentativa, preservação do campo e envio duplicado.
  Gestão e superadministrador tiveram contexto correto; camareiras não acessaram
  Configurações nem o catálogo. Conferidos mobile, desktop e notebook de 520 px
  de altura, com menu completo visível e sem overflow.
- API: **6/6 testes nos emuladores aprovados** para o modo opcional `meta=1`,
  que informa `{itens, parcial, limite}`. A leitura continua limitada; um registro
  adicional detecta truncamento antes dos filtros por camareira/quarto. O modo
  antigo permanece em array. Datas, autenticação e isolamento foram conferidos.
- O backend foi publicado no Railway (commit `7efe743`). Login real e duas
  consultas de leitura confirmaram o contrato: zero registros no período
  consultado, `parcial: false`, limite 1000. Sem escritas na API ou chamadas PMS.

Serviços foi conferido em **3/3 contextos**: gestão em 1366×600 e 390 px, e
camareira em 390 px. Status e tipo filtram os dados carregados sem GET adicional;
datas e camareira exigem Aplicar filtros e impedem exportar dados antigos.
Tabela, somas dos gráficos e linhas CSV corresponderam ao mesmo conjunto.
Conferidos BOM UTF-8, acentos, aspas, separadores, quebras e proteção contra
fórmulas de planilha. Uma resposta parcial com apenas um item foi identificada
na tela, no arquivo CSV e na impressão/PDF. Os PDFs foram gerados e a
visibilidade de tabela, gráficos e aviso foi verificada, sem controles de gestão
ou navegação. Filtro de quarto incluiu um registro antigo e preservou tipo e
situação ao remover o contexto. Camareira não consultou usuários ou catálogo e
não recebeu ações de gestão ou financeiras.

O teste real de leitura da interface no localhost, conectada ao Railway,
também passou: login real, tela
Serviços, zero registros atuais e gráficos vazios corretos, sem erros ou
overflow. Houve somente os GETs normais da tela e autenticação, incluindo uma
única consulta de relatório; nenhuma escrita ou chamada PMS. Evidências
sanitizadas: [contrato da API](VALIDACAO-RELATORIOS-REAL-2026-11-29.json) e
[interface local com backend publicado](VALIDACAO-SERVICOS-UI-REAL-2026-11-29.json).

Um foco adicional validou atribuição, cancelamento e erro 503 em um contexto de
gestão, com três POSTs somente em memória. Cada ação recarregou o relatório;
controles simultâneos ficaram desabilitados e eventos duplicados não repetiram
requisições. O erro restaurou o responsável original. Nenhuma chamada real foi
feita nesse teste. PHP e scripts das páginas também passaram na validação.

## Cadastros em modal

Equipe apresenta o botão **Cadastrar camareira**; o formulário fica fechado
até o clique. Propriedades e Catálogo de serviços seguem o mesmo padrão. Os
modais usam foco nativo, Cancelar/Fechar/Escape, altura limitada à viewport e
rolagem interna quando necessário. Durante o envio, não fecham nem duplicam
requisições. Erros preservam os dados; sucesso fecha o cadastro e atualiza a lista.

Equipe passou em **2/2 contextos** (1366×600 e 390×844), com validação, foco,
erro, envio duplicado, sucesso e senha ausente da URL. A conferência visual
estática em 390 px mostrou o formulário inteiro dentro da viewport, sem overflow.
Propriedade e serviço foram conferidos em um contexto com escritas em memória:
erro/sucesso de propriedade, erro/cadastro/edição de serviço e foco após recarga.
O logo e as categorias foram preservados nos erros. Os dois modais também
couberam em 390 px; a propriedade rola internamente. Nenhum usuário, propriedade
ou serviço real foi criado, e nenhuma chamada real às integrações foi feita.

## Contexto das configurações de serviço e do Financeiro

Preços ficam em **Configurações → Catálogo de serviços → Configurar serviço**,
na seção Valores do serviço. Preço padrão e categorias são próprios de cada
serviço; o Financeiro não possui editor de preços nem encaminha pagamentos para
a operação de Serviços. O Financeiro mostra A pagar, Pagos e Todos · Total,
visão por camareira sempre visível, detalhes e histórico no próprio painel.

Uma única leitura de lançamentos atende cada período, pela data de conclusão.
Camareira, tipo e visualização filtram localmente; totais e grupos somam centavos
inteiros do valor final histórico. Zero é legítimo. Ausência de valor é indicada
e impede selecionar o registro para pagamento. Trocar datas invalida seleção e
ações até aplicar o novo período. Filtros legados preservam a escolha, mesmo
quando o novo período não contém registros dessa pessoa ou tipo.

O QA principal passou com centavos exatos, zero, valor ausente, filtros locais,
período inválido, erro 503 e registrar/reverter com envio duplicado bloqueado.
Foram três POSTs somente mockados e quatro leituras de lançamentos (inicial,
troca de período e duas recargas após pagamento), sem consulta duplicada de
resumo. Auditoria foi consultada só ao clicar, com foco, Escape, nomes e resposta
atrasada conferidos. O foco de 320 px confirmou valor de R$ 1.234.567,89 sem corte,
inputs de 16 px e filtros legados preservados.

O preço por serviço também passou em mock: uma atualização com padrão zero e
categoria de R$ 42,50 permaneceu restrita à Limpeza; Arrumação conservou seu valor.
Nenhum pagamento real ou integração Artax foi acionado. As verificações PHP e
compilação dos scripts passaram.

## Cadastros guiados por etapas

Os três cadastros agora abrem em janelas com progresso, Voltar, Continuar e
revisão final. Propriedade segue Dados → Identidade → Revisão; equipe segue
Dados → Acesso → Revisão; catálogo segue Serviço → Valores → Revisão, inclusive
na edição. Campos obrigatórios são validados por etapa, e o envio final confere
novamente o formulário inteiro. Enter nas etapas iniciais avança sem fazer POST.
Voltar preserva o preenchimento; reabrir um cadastro novo limpa o rascunho.

Equipe passou em **2/2 contextos**, desktop 1366×600 e celular 390×844, com
validação de campos, senha mínima, troca de perfil, foco, preservação dos dados,
erro/sucesso e envio duplicado bloqueado. A revisão indica apenas “Senha
definida”, sem revelar a senha ou colocá-la na URL.

Propriedade passou no fluxo funcional em 390 px: logo opcional, cor laranja
padrão, preparo da imagem bloqueando navegação, revisão com logo, retorno,
cancelamento, erro 503 e nova tentativa com sucesso simulado. Serviço passou
em 390 px e no foco de layout de 320 px: cadastro e edição, preço zero,
categorias vazias/duplicadas, revisão segura e erro preservando os dados.
Durante os envios, Escape, fechamento e ações repetidas ficaram bloqueados.

Uma conferência visual adicional confirmou a mensagem de erro acima dos botões
no celular, sem sobreposição, e a logo separada da legenda na revisão. Os botões
se adaptam à largura disponível. As três páginas usam o mesmo controlador de
etapas, com animação curta que respeita a preferência de movimento reduzido.

Esses testes usaram respostas e escritas somente em memória, sem criação de
usuários, propriedades ou serviços reais e sem consultas Artax ou outras
integrações externas. Os resultados não substituem a futura homologação do
Storage ou o pareamento real do WhatsApp.

## Integração Artax: status, logs e métricas

A tela Integração Artax passou a ser somente leitura. Foram removidos os campos
de credenciais, configuração de webhook e acionamento da sincronização. O painel
distingue configuração pronta, integração habilitada e rotina automática ativa
ou pausada. A data registrada pelo backend aparece como última tentativa, sem
ser apresentada como prova de comunicação atual.

O endpoint protegido `GET /integracoes/artax/monitoramento` lê a configuração
existente e métricas em memória. O cliente contabiliza tentativas HTTP reais,
sucessos/falhas, 429 e latência, separando cache, deduplicação e bloqueios locais.
Há 24 faixas horárias e até 50 eventos sanitizados por propriedade. A interface
informa início do processo, reinício dos contadores e escopo exclusivo do PWA.
Não inclui tráfego dos motores nem histórico anterior à instrumentação.

**Backend:** 98 testes unitários aprovados, incluindo 36 focados em cliente
Artax/telemetria; 4 testes E2E aprovados, sem skips, com emuladores isolados do
projeto demo. Conferidos contagem de retries, economia por cache/deduplicação,
falhas de rede, 429, limites de memória, expiração e isolamento de propriedade.
O GET não descriptografou credenciais, criou cliente Artax, alterou documentos
ou disparou sincronização. Testados 401 sem login, 403 camareira, seleção de
propriedade obrigatória para administrador e impossibilidade de forjar outra
propriedade com token de gestor.

**Interface simulada:** layouts de 1366, 390 e 320 px aprovados. Conferidos
carregamento sem zeros inventados, medições vazias, dados existentes, filtros
locais dos eventos, textos escapados, erro inicial e erro de atualização que
preserva dados/horário. O botão limita leituras manuais a três minutos, com
contador, proteção contra duplicação e persistência após recarga. Não houve
polling, PUT, POST ou tráfego externo nesses testes. O foco final de 320 px
confirmou gráfico com largura disponível e de conteúdo iguais (258 px).

**Ambiente real:** backend `446b822` publicado com sucesso no Railway,
deploy `06de2f5d-eab9-4dc4-be19-c835267182ce`. Login real e tela localhost
aprovados em 1366×600. A Casa Zanotto apareceu configurada e habilitada, com
`JOBS_ENABLED=false` e rotina automática pausada. Uma leitura inicial e uma
atualização manual retornaram HTTP 200; filtros e clique duplicado não repetiram
consultas. Totais e logs permaneceram zerados, sem chamadas Artax, escritas na
API, alterações de status dos quartos ou mudanças de credenciais. Consulta
sem login retornou 401. Não houve erros JavaScript ou overflow.

Evidência sanitizada: [validação real do monitoramento](VALIDACAO-ARTAX-MONITORAMENTO-REAL-2026-11-29.json).
PHP e compilação dos 31 scripts inline passaram. Pacote Hostinger atualizado
com 67 arquivos, sem configurações ou credenciais privadas. Detalhes do escopo
e da retenção em [Monitoramento Artax](MONITORAMENTO-ARTAX.md).

## Troca rápida de propriedade no cabeçalho

O seletor nativo foi substituído por um menu próprio, com logo, nome, indicação
da casa ativa, busca local quando há mais de cinco propriedades e acesso separado
ao gerenciamento. O perfil da propriedade continua acessível pelo cabeçalho.
Gestor e camareira recebem identificação estática da própria casa, sem listar
outras propriedades. Logos inválidas usam iniciais; não são carregadas imagens
externas pelo novo componente.

**Interface isolada: 8/8 casos aprovados.** Conferidos clique físico para trocar,
recarregamento completo, tema e header de tenant na consulta seguinte, exclusão de
propriedades inativas, seleção atual sem recarga, busca com acentos, nomes tratados
como texto, Escape/setas/Home/End, foco e clique fora. Os layouts de 1366, 390 e
320 px passaram sem overflow ou aumento da altura do cabeçalho. Se o módulo
visual falhar ao carregar, o acesso continua com nome e link para Propriedades.

**Contexto entre abas: 3/3 casos aprovados.** Trocar na segunda aba recarregou a
primeira para o novo contexto validado; cenários com nenhuma propriedade ou com
várias e preferência inválida mantiveram a ausência de seleção. O cliente da API
passou a fixar o tenant validado por página, em vez de reler a preferência global
a cada chamada. Os imports versionados compartilham a mesma instância do cliente.
Uma verificação isolada com autenticação/transporte falsos aprovou **7/7 casos**,
incluindo token pendente, limpeza do contexto e repetição após 401 conservando
o tenant original. Esses testes estão preservados em
`frontend/test/api-context.test.mjs`; executar com
`node --experimental-vm-modules --test frontend/test/api-context.test.mjs`.

**Conferência real:** login e consulta da única Casa Zanotto aprovados em
1366×600, 390×844 e 320×844. Logo oficial visível, menu dentro da viewport,
cabeçalho com 58 px no desktop e 74 px no celular. Abrir/fechar o menu e selecionar
a casa já ativa não adicionaram GETs nem recargas. Nenhuma escrita na API,
consulta Artax, alteração de credenciais ou status de quartos. Não houve erros
JavaScript. Evidência sanitizada:
[seletor com a Casa real](VALIDACAO-SELETOR-PROPRIEDADE-REAL-2026-11-29.json).

PHP, sintaxe dos módulos e compilação dos 31 scripts inline passaram. Os testes
de troca entre casas e falhas foram feitos somente em fixtures locais, sem
cadastros fictícios no ambiente real. Pacote PHP atualizado com 69 arquivos,
sem configurações ou credenciais privadas.

## Serviço de quarto com hospedagem validada e agenda

A nova aba **Serviço de quarto** centraliza pedidos, QR Codes e configuração.
Os QR Codes existentes foram preservados e retirados de Quartos e dos atalhos do
Início. O catálogo passou a exigir liberação explícita por serviço para hóspedes.
O fluxo público confirma telefone/e-mail do titular da hospedagem atual antes de
mostrar catálogo ou pedidos. O acesso Artax disponível não fornece CPF.

Conforme a escolha do usuário, a fila da camareira só mostra os pedidos perto do
horário, com janela de aceite configurável e padrão de 15 minutos. POST de aceite
antecipado é recusado pelo servidor. A primeira camareira em turno que aceita
fica responsável; repetir o aceite próprio é idempotente e outro aceite recebe
conflito. Agendamento/aceite não criam execução nem alteram quartos no PMS.

O início no horário revalida titular, hospedagem, turno, responsável e quarto,
criando a execução com nome e preço históricos. Fotos, conclusão, relatórios e
Financeiro seguem o fluxo existente. Lembretes persistem aviso no painel e fazem
uma única tentativa de WhatsApp para a responsável, com lease e proteção contra
duplicação. Ausência de confirmação não é apresentada como entrega.

**Backend final: 199/199 testes aprovados**, zero falhas, skips ou cancelamentos,
em 26 arquivos, em 59,7 segundos. A rodada global foi executada depois das
correções e da mudança solicitada na janela de aceite, sobre o código final
`bd72779`. Auth, Firestore e Storage foram emulados no projeto demo; não foram
carregadas credenciais de produção e requisições externas ficaram bloqueadas.
Inclui concorrência de aceite, idempotência, janela antecipada, mudança de regra
durante a validação, 205 agendamentos futuros sem bloquear a fila atual, troca
de titular, revogação do QR, expiração, cancelamento, preço, fotos e Financeiro.
Resultado sanitizado: [testes locais e interface](VALIDACAO-SERVICO-QUARTO-TESTES-2026-11-29.json).

**Identidade:** 12/12 testes com transporte falso passaram, incluindo status,
datas em Brasília, unidade, titular, ambiguidades, revogação, cache, paginação,
erros transitórios e identificadores opacos. A verificação real somente de leitura
também passou: confirmou uma hospedagem atual no quarto correto, recusou outro
quarto e não criou sessão/pedido nem gravou dados pessoais. Foram seis GETs PMS
no total entre inspeção de formatos/schema e essa verificação, sem escritas.

**Interface:** 3/3 fluxos isolados passaram — gestão, hóspede e camareira — e
2/2 focos finais confirmaram impressão e bloqueio visual de aceite antecipado.
Verificados filtros em cards sem GET, período inválido, partial200, falha503,
cliques duplicados, QR lazy/cache sem regenerar, configuração por telefone/e-mail,
agenda somente dentro da hospedagem, chave idempotente preservada na nova
tentativa, expiração/401 removendo o acesso e ausência de tokens em storage/URL.
O público não carrega Firebase Auth ou consulta `/auth/me`. A Home da camareira
mostra a fila e os atendimentos próprios, com resumo do lembrete.

Layouts de 320, 390 e 1366 px passaram sem overflow. Em 1280×520, os dez links do
menu e Sair couberam sem rolagem do sidebar. A impressão do QR gerou uma página
A4; os cards/gestão foram excluídos do layout de impressão. O foco de erro de
datas também passou após corrigir/reverter o período sem consulta adicional.

**Ambiente real:** backend `bd72779`, deploy
`19f6022f-c84b-4405-b8ac-8f706064b6f9`, publicado com sucesso. Login, nova aba,
configuração, pedidos vazios e 26 QR Codes aprovados. Reabrir o mesmo QR usou uma
única consulta. Página pública mostrou o estado desabilitado sem catálogo ou
acesso Firebase. Nenhuma escrita na API ou chamada PMS nesse smoke da interface.
As credenciais e os status reais dos quartos foram preservados.

Evidências sanitizadas: [vínculo real da hospedagem](VALIDACAO-HOSPEDAGEM-REAL-2026-11-29.json)
e [interface com backend publicado](VALIDACAO-SERVICO-QUARTO-REAL-2026-11-29.json).
Sintaxe dos módulos, PHP e 43 scripts inline em 14 rotas passaram. O pacote PHP
final contém 75 arquivos e exclui configurações privadas.

Para colocar a operação de hóspedes em uso, a gestão precisa habilitar pedidos,
definir a agenda e liberar os serviços desejados. O WhatsApp exige pareamento;
fotos reais continuam dependendo da conclusão do Firebase Storage/Blaze. Não
houve pedidos, pagamentos, notificações ou serviços fictícios no ambiente real.
Detalhes em [Serviço de quarto](SERVICO-DE-QUARTO.md).

## Menu lateral retrátil

O botão na borda do menu alterna o painel de 224 px para uma faixa de 80 px.
O espaço de conteúdo acompanha a largura. No modo recolhido, o brasão original
fica no topo, os nomes dos links são preservados para acessibilidade e os ícones
ganham uma animação curta ao passar o cursor ou focar pelo teclado. Um card de
rótulo aparece à direita, fora da área de rolagem, e mantém a navegação nativa.
A preferência fica no navegador e é aplicada antes da primeira pintura. Os
controles móveis não mudam.

O brasão foi apresentado por recorte CSS da logo original, sem alterar seus
pixels. Outras propriedades mostram a própria logo inteira. O ícone Sair foi
gerado pelo ImageGen integrado, com fundo transparente; prompt, origem e limites
do alpha estão em [Ícone de saída](ICONE-SAIDA.md).

**8/8 contextos de interface aprovados**, com autenticação e API simuladas:
recolher/expandir, foco e hover, card clicável, navegação/recarregamento preservando
o estado, saída, perfis de gestor/camareira, celular 320/390 px, outra marca,
movimento reduzido e armazenamento de preferência indisponível. Recolher,
expandir e abrir os rótulos não adicionaram consultas. Não houve erros JavaScript,
escritas reais ou chamadas externas. Em 1280×520, os dez links, avatar e Sair
couberam na faixa, com altura de conteúdo igual à disponível (494 px).

PHP, módulos e scripts inline passaram. Pacote PHP atualizado com os novos assets,
sem configurações privadas. Nenhuma alteração no backend, dados ou credenciais.

## Escolha de serviços em cards

As solicitações do Início, de Quartos e da página do hóspede substituem o select
por cards de seleção única, com ícones ImageGen existentes, destaque pela marca
da propriedade, foco visível e teclado nativo. Limpeza é a escolha inicial quando
disponível; sem ela, a seleção é obrigatória, inclusive com uma única alternativa.
Os cards do hóspede só são preenchidos após confirmar a hospedagem e são removidos
ao expirar o acesso. Nenhuma seleção adicional consulta a API.

**5/5 contextos privados aprovados**, incluindo desktop, 320/390 px, escolha pelo
teclado, catálogo com uma opção, preservação após erro, bloqueio durante envio,
proteção de clique duplicado e reapertura com catálogo em cache. **3/3 contextos
de regressão do serviço de quarto** passaram: gestão, hóspede e camareira,
incluindo confirmação, idempotência do pedido e expiração/401. A conferência
isolada do componente também cobriu catálogo vazio, nomes longos e FormData.
O primeiro harness privado precisou trocar o matcher genérico de disabled do
fieldset por verificação do atributo e do rádio; não houve falha do produto.

PHP, módulos e 55 scripts inline em 14 rotas passaram. Os testes usaram dados
somente em memória, sem escritas reais, PMS ou mensagens. Backend e credenciais
não foram alterados. Evidência: [seleção por cards](VALIDACAO-SERVICOS-CARDS-2026-11-29.json).

## Storage real após a conclusão do Blaze

Bucket `cutroom-9104a.firebasestorage.app`, US-EAST1, conferido com a conta de
serviço existente. Nenhuma credencial foi gerada/rotacionada. As regras vigentes
já eram semanticamente iguais ao arquivo privado do repositório; a leitura pela
Rules API confirmou o deny-all e o IAM não apresentou membros públicos. Não foi
necessário modificar permissões do projeto nem variáveis do Railway.

Uma corrida real de autorização foi corrigida: upload e exclusão revalidam o
documento, a responsável e a situação aberta dentro da transação. Assim, uma
reatribuição/conclusão durante a operação não permite anexar/remover comprovação
com base numa leitura antiga. O upload rejeitado elimina o objeto novo.
**208/208 testes emulados passaram**, incluindo nove testes da nova suíte de fotos,
sem credenciais de produção ou fetch externo. A correção `1556015` foi publicada
no Railway, deploy `7036c650-851f-46fb-b0cf-05c240d41936` SUCCESS.

**13/13 verificações reais passaram:** autenticação; propriedade temporária sem
PMS; duas camareiras sem telefone; quarto virtual e regra mínima; turno/início;
acesso negado a anônimo/outra camareira; conteúdo inválido; upload e metadados;
URL assinada com bytes íntegros e leituras diretas HTTP 403; exclusão e nova
cobrança do mínimo; reenvio/finalização; evidência preservada após conclusão;
Financeiro com R$ 42 a pagar e zero pagos.

A interface executou **12 conferências** em 390×844, com login temporário real:
miniatura privada; câmera nativa simulada; captura/carimbo/data; JPEG de 36.430
bytes enviado ao Storage real; duas miniaturas abertas; remoção somente da foto
nova; conclusão pela camareira; imagem restante aberta no histórico. Sem erros
JavaScript ou operações fora do escopo. A câmera física não foi simulada como
homologação de aparelho: deve ser conferida no domínio HTTPS final.

Foram **55 requisições à API do PWA**: 27 do driver, 25 leituras e três escritas
do navegador. Esse número exclui login Auth, preflights, assets e downloads diretos
do Storage. **Zero chamadas PMS e zero mensagens reais.** A sincronização Artax
permaneceu pausada; o quarto virtual não tinha `artaxId` nem integração.

No fim, foram removidos os dois usuários/perfis, a propriedade com seu quarto,
execução/financeiro/configurações, o QR temporário e todos os objetos ativos do
prefixo QA. Contagens e hashes dos dados originais ficaram idênticos: 1 usuário,
1 perfil, 1 propriedade, 26 QR Codes, 26 quartos e zero limpezas da Casa. A política
de soft delete padrão do bucket foi preservada. Nenhuma foto de cliente foi usada.

Limites desta aprovação: hardware físico/Hostinger e ciclo operacional com
governança Artax continuam separados. Falha do serviço Storage após remover os
metadados ainda não possui retentativa persistida de exclusão de objeto; o caminho
normal foi comprovado, mas não foi implementada uma fila de recuperação nessa
rodada. Evidência sanitizada: [fotos e Storage](VALIDACAO-FOTOS-STORAGE-2026-11-29.json).

## Operação corrigida: a primeira camareira assume

O pedido do usuário substitui o fluxo antigo de turno e rodízio. Camareiras
consultam todos os quartos da propriedade, filtram estados e veem responsáveis.
Assumida aguardando início é uma fase distinta de Limpando. A primeira camareira
ativa que confirma Assumir fica responsável; outra recebe 409. Repetição própria
é idempotente. Não há check-in/out, presença exigida ou distribuição automática.
Fotos, execução e financeiro alheios permanecem protegidos.

Demandas manuais/sincronizadas ficam disponíveis. Um quarto sujo sem demanda
cria sua Limpeza ao ser assumido, no mesmo commit da reserva do quarto. Essa
reserva não chama PMS; a governança inicia no botão Iniciar. Pedidos de hóspedes
mantêm a janela configurável antes do horário e o primeiro aceite, sem turno.
Desativação devolve pendentes à disponibilidade, sem escolher outra camareira.

**216/216 testes globais aprovados**, 28 arquivos, zero falhas/skips/cancelados,
em 60,7 segundos. A expectativa de um teste novo de perfil inativo foi corrigida
de 401 para o 403 do serviço; a suíte completa final passou sobre o código
congelado. Backend `3a34810`, Railway `7d408af7-211c-477e-bf20-30cb81756841` SUCCESS.

**5/5 fluxos de interface aprovados:** mapa desktop, conflito no celular, Quartos
da camareira, serviço de quarto e gestão. Filtros/busca não consultam novamente;
cliques concorrentes geram um único envio; sem chamadas de presença, erros ou
acessos administrativos da camareira. **3/3 primeiras telas** também aprovadas:
Home 320/390 e Quartos 320 mostram o primeiro quarto e o botão Assumir inteiros
acima da barra inferior. Resumos pessoais ficam abaixo do mapa.

**13/13 verificações reais**, com propriedade temporária sem Artax. A camareira
assumiu um quarto sujo sem demanda, repetiu sem duplicar, uma segunda recebeu
conflito e consultou o mapa com a responsável sem acesso a QR/campos privados.
Início, câmera simulada com upload real, remoção, conclusão, histórico e
Financeiro passaram sem turno. **56 chamadas à API do PWA, zero PMS/mensagens**.
Todos os dados temporários foram removidos e hashes/contagens originais ficaram
iguais. [Evidência completa](VALIDACAO-PRIMEIRO-ACEITE-2026-11-29.json).

## Prontidão de instalação e publicação

O PWA tinha dois bloqueios encontrados nesta revisão: o registro após o evento
load podia não acontecer e o ícone genérico 1254 px não era aceito pelo Chrome.
O registro agora funciona antes/depois do load; dois cenários locais passaram.
Ícones de instalação 192/512 e maskable usam o brasão oficial; Apple touch tem
180 px. Chrome persistente aprovou manifest, service worker e instalação sem
erros. Assets usam cache v7; operações e páginas dependem de rede.

O pacote PHP final tem 86 arquivos, API Railway e domínio confirmado configurados.
Backend health 200, CORS do domínio 200/204 e proteção sem token 401 conferidos.
Repositório de trabalho permanece em feat/casa-zanotto-php, separado de main.
Faltam upload na Hostinger, DNS e HTTPS: a consulta de app.grupozanotto.com.br
retornou ENOTFOUND. Instalação em aparelho físico ainda depende dessa publicação.
Depois disso, definir equipe/valores/agenda/liberação dos serviços, parear WhatsApp
e homologar a ativação da sincronização PMS, ainda pausada. Evidência PWA:
[instalação local](VALIDACAO-PWA-2026-11-29.json).
