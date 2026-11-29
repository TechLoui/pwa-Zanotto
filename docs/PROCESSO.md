# Processo — App Camareira

Como o app funciona no dia a dia, de ponta a ponta. Cada empresa (hotel) tem
dados separados, usuários próprios e uma conexão própria com o Artax.

---

## 1. Quem usa

| Perfil | Quem é | O que faz |
|---|---|---|
| **Super admin** | Vocês (dono da plataforma) | Cadastra os hotéis e o primeiro gestor de cada um |
| **Gestor** | Governanta / gerente do hotel | Cadastra camareiras, quartos, valores e regras; acompanha tudo |
| **Camareira** | Equipe de limpeza | Faz check-in do turno, recebe limpezas pelo rodízio, tira fotos e finaliza |
| **Hóspede** | Quem está no quarto | Pede limpeza lendo o QR Code (sem login) |

---

## 2. Implantação de um hotel (uma vez)

1. **Super admin** cria a empresa em *Empresas*, clica em *Abrir este hotel* (ou escolhe o hotel no topo) e cria o **gestor** em *Usuários*.
2. **Gestor** entra no app e configura:
   1. **Artax** → informa `Client ID` e `Client Secret` atuais da propriedade no modo legado e marca "ativa". Não gerar nem trocar chaves; a operação inicial usa sincronização de cinco minutos, sem alterar os webhooks do motor.
   2. Clica em **Sincronizar agora** → os quartos do Artax são importados (número, categoria, andar, status).
   3. **Usuários** → cadastra as camareiras com **WhatsApp** (DDD + número).
   4. **Quartos** → define quantas **fotos são obrigatórias** para finalizar (padrão: 1). Não há quarto "dono": as limpezas vão por rodízio.
   5. **Quartos → QR Code** → imprime a plaquinha de cada quarto.
   6. **Financeiro** → informa o **valor pago por limpeza** (um valor padrão e, se quiser, um valor por categoria de quarto).

---

## 3. Quando um quarto fica sujo

Toda limpeza nasce como **pendente** e é entregue na hora, pelo **rodízio**, a uma camareira
em turno, que recebe um **WhatsApp** (veja a seção 4). Um quarto nunca tem duas limpezas abertas ao mesmo tempo.

| Gatilho | Como acontece | No Artax |
|---|---|---|
| **Check-out** | A reserva muda para *Check-out* no Artax → a sincronização detecta em até cinco minutos. Uma limpeza para cada quarto da reserva. Webhook é opcional. | Cria a ordem de serviço |
| **Hóspede (QR Code)** | Hóspede lê o QR, toca em *Solicitar limpeza* (pode escrever uma observação, ex.: "trocar toalhas"). | Marca **sujo** + cria a ordem de serviço |
| **Gestor** | Botão *Pedir limpeza* na tela Quartos. | Marca **sujo** + cria a ordem de serviço |
| **Sujo no Artax** | Alguém marcou o quarto como sujo direto no Artax. | Cria a ordem de serviço |

> O Artax informa só a **data** de saída, não a hora. Por isso o gatilho é a recepção
> fazer o **check-out** da reserva no Artax.

**Sincronização:** a cada 5 minutos o app consulta o Artax e pega check-outs e
quartos marcados como sujos lá, sem criar nada duplicado. O painel usa os dados
locais e não dispara uma consulta Artax por navegador aberto.

---

## 4. Turno e rodízio (quem recebe cada limpeza)

**Turno da camareira:** quando chega, ela toca em **Iniciar turno** (check-in) no app. Só quem está em turno
recebe limpezas. Ao ir embora, toca em **Encerrar turno** (check-out).

**Rodízio justo (feito pelo sistema, não pela pessoa):**
- Cada limpeza nova vai para a camareira em turno que **recebeu menos limpezas no dia**.
- Se houver empate, o sistema **sorteia** entre as empatadas.
- Como elas ganham por limpeza, isso divide as oportunidades por igual entre as presentes.
  Ex.: 3 camareiras em turno e 6 limpezas → 2 para cada.
- Quem chega mais tarde começa com menos e recebe as próximas até igualar.

**Situações especiais:**
| Situação | O que acontece |
|---|---|
| Ninguém em turno | A limpeza fica **na fila**. A primeira que fizer check-in recebe (e assim por diante, pelo rodízio). |
| Camareira encerra o turno com limpezas **não iniciadas** | Elas vão para outra camareira em turno (ou voltam para a fila). |
| Camareira tenta encerrar o turno com limpeza **em andamento** | Não deixa: precisa finalizar antes. |
| Camareira esqueceu de encerrar o turno | O gestor encerra pelo painel. |
| Camareira desativada | Sai do turno na hora e as limpezas não iniciadas são repassadas. |
| Gestor precisa mudar | Em *Limpezas*, troca a camareira de uma limpeza pendente ou devolve para a fila. Limpeza cancelada não conta no rodízio. |

---

## 5. A limpeza (camareira, no celular)

```
 Pendente ──[Iniciar limpeza]──► Em andamento ──[fotos + Finalizar]──► Concluída
                                                                   (ou Cancelada pelo gestor)
```

1. Com o turno iniciado, a camareira recebe o WhatsApp e abre o app. A lista mostra só as limpezas dela.
2. Toca em **Iniciar limpeza** → o quarto aparece como *Em limpeza* para o gestor.
3. Limpa o quarto e toca em **📷 Tirar foto do quarto limpo**. A **câmera abre dentro do app**:
   - a foto é tirada na hora; **não existe opção de anexar da galeria**;
   - ela confere a foto (*Usar esta foto* ou *Tirar outra*);
   - cada foto sai com um **carimbo**: hotel, quarto, data e hora da captura;
   - a foto é reduzida no celular antes de enviar (economiza dados);
   - dá para apagar uma foto errada antes de finalizar.
4. O botão **Finalizar limpeza** só libera quando o mínimo de fotos foi enviado.
5. Ao finalizar:
   - o quarto fica **limpo** no app e no **Artax** (a ordem de serviço é fechada);
   - o **valor** da limpeza é gravado (valor da categoria ou o padrão);
   - as fotos ficam guardadas e não podem mais ser alteradas.

A tela inicial da camareira mostra também **quantas limpezas faltam** e **quanto ela ganhou no mês**.

---

## 6. Acompanhamento (gestor)

- **Início:** quem está **em turno**, desde quando, **quantas limpezas cada uma recebeu hoje** e quantas estão
  **na fila**; botão para encerrar o turno de quem esqueceu. Abaixo, a grade dos quartos por cor:
  🔴 sujo · 🟡 em limpeza · 🟢 limpo, com quem está cuidando de cada um.
- **Limpezas:** histórico por período, status e camareira; botão **📷** para ver as fotos de cada limpeza.
  O gestor pode **trocar a camareira** (antes de começar), **cancelar** ou **finalizar** uma limpeza; o gestor finaliza mesmo sem foto.
- **Financeiro:** quanto cada camareira tem **a receber** no período. Em *Limpezas*, o gestor seleciona
  as concluídas e marca como **pago**.

---

## 7. Regras de segurança

- Camareira só vê e mexe nas **próprias** limpezas, fotos e ganhos. Ela não escolhe limpeza: quem distribui é o sistema.
- Para começar uma limpeza, a camareira precisa estar **em turno**.
- Um hotel nunca vê dados de outro hotel.
- Usuário desativado perde o acesso na hora.
- As credenciais Artax ficam **criptografadas** no servidor e não retornam ao navegador.
- O webhook opcional de contas com API Key só é aceito com **assinatura válida** e timestamp de até cinco minutos; o modo legado opera por sincronização periódica.
- O QR Code só mostra o número do quarto. Se uma plaquinha sumir, o gestor gera um novo QR e o antigo para de funcionar.
- O hóspede só pode pedir de novo depois de 2 minutos, para evitar pedidos repetidos.
- Fotos: só JPEG, PNG ou WebP, até 5 MB e até 10 por limpeza. Ficam guardadas de forma privada e só abrem por link temporário (1 hora).
- O PWA usa orçamento padrão de 30 consultas por minuto por credencial/processo, reservando margem ao motor; a Artax aceita 100 e pode bloquear a chave em 102. O consumo de outros serviços precisa ser considerado em conjunto.

---

## 8. O que ainda depende de vocês

- **WhatsApp:** escolher o provedor (Z-API, Evolution, API oficial da Meta…). Hoje o app já monta e
  envia a mensagem para um endereço configurável (`WHATSAPP_DRIVER=webhook`). Falta apontar para o provedor escolhido.
- **Funcionário no Artax:** a ordem de serviço aceita o funcionário responsável (`employee_id`).
  Dá para vincular cada camareira ao cadastro dela no Artax, se quiserem.
- **Por quanto tempo guardar as fotos:** hoje ficam guardadas sem prazo. Dá para apagar
  automaticamente depois de X dias.
- **Câmera:** o app precisa estar publicado em **HTTPS** (o Railway já entrega assim) e a camareira precisa
  **permitir a câmera** no primeiro uso. Em navegador, ninguém consegue impedir 100% uma fraude feita por quem
  sabe programar; o carimbo com data/hora e a captura ao vivo resolvem o caso normal de "mandar foto antiga".
- **Regra do rodízio:** hoje é "menos limpezas no dia". Se preferirem contar por turno, por semana ou dar peso
  diferente a quarto maior (ex.: suíte vale mais), dá para ajustar.
