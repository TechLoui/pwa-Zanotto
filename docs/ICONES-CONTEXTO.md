# Ícones por contexto e hierarquia visual

Criados com a ferramenta integrada **image_gen.imagegen**, em 15 chamadas independentes com `transparent_background: true`. Os PNGs finais estão em `frontend/public/assets/img/icons-modern/`; os bytes nativos do gerador foram preservados. Não foram usados ícones de bibliotecas, SVGs ou redesenho manual.

A família mantém cobre `#B9470B`, terracota `#E98246` e creme `#F6E4D1`. Todos os arquivos possuem alpha RGBA real, quatro cantos transparentes e margem sem recorte do objeto. O ícone de câmera mantém a proporção nativa de 1266 × 1242; os demais têm 1254 × 1254.

| Contexto | Arquivo | Transparência total |
| --- | --- | --- |
| Demandas | `demands.png` | 64.72% |
| Áreas / quiosques | `areas.png` | 75.04% |
| Avisos | `notifications.png` | 63.17% |
| Modelos de mensagem | `message-templates.png` | 51.2% |
| Serviço de quarto | `room-service.png` | 66.95% |
| Histórico | `history.png` | 56.45% |
| Teste de envio | `send-test.png` | 63.63% |
| Agenda / lembretes | `schedule.png` | 43.14% |
| Arrumação | `arrumacao.png` | 44.86% |
| Fotos / conferência | `camera-proof.png` | 48.65% |
| Recebido | `payment-received.png` | 48.61% |
| Restaurante | `restaurant.png` | 56.47% |
| Recepção | `reception.png` | 56.09% |
| Decks | `deck.png` | 70.34% |
| Móveis de área externa | `outdoor-furniture.png` | 58.98% |

Os dois quiosques compartilham o pavilhão; os dois decks compartilham a plataforma. Restaurante, recepção e móveis externos têm símbolos distintos. O nome da área continua visível e áreas com nomes novos usam o ícone geral como fallback.

## Aplicação

- Navegação com ícones maiores, mantendo rótulos, foco e menu recolhido.
- Indicadores com números e estado como informação principal; ícones de 34–40 px nos indicadores e até 55 px nos cards.
- Símbolos próprios para demandas, pedidos, avisos, modelos, testes, histórico, pagamentos e evidências.
- Limpeza e Arrumação identificadas por desenhos diferentes no seletor, catálogo e tarefas.
- Removidos eyebrows e descrições que repetiam títulos, além da legenda genérica da marca e do bloco introdutório das áreas.
- Preservados serviço, quarto/área, responsável, status, horário, tempo mínimo, quantidade de fotos, valores, mensagens de erro e instruções necessárias.

O menu lateral mantém a conta acessível; em telas pequenas a navegação é a região que pode rolar, sem empurrar o cabeçalho ou o rodapé. Os ícones de status Limpo, Sujo e Limpando conservam as cores verde, vermelha e amarela.

Prompts completos, nomes dos arquivos originais, hashes e medições alpha: [ICONES-CONTEXTO-2026-11-29.json](ICONES-CONTEXTO-2026-11-29.json).
