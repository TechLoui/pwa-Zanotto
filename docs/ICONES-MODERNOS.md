# Ícones modernos — Casa Zanotto

Registro da família original. Os três ícones de estado (`pending`, `progress` e
`clean`) foram posteriormente substituídos por sujeira vermelha, vassoura amarela
e toalha limpa verde; arquivos atuais, originais e prompts em
[ICONES-ESTADOS.md](ICONES-ESTADOS.md). As medições abaixo são da versão inicial.

Criados em 29/11/2026 com a ferramenta integrada `image_gen.imagegen`: **12 chamadas independentes**, uma por asset, sempre com `transparent_background: true`. Não foram usadas bibliotecas de ícones, SVGs, CLI ou desenho manual.

Referência visual fornecida pelo usuário: [dashboard Fernly](design-reference.png). A imagem foi inspecionada e enviada como referência de estilo nas gerações. A paleta foi especificada nos prompts: cobre `#B9470B`, terracota `#E98246` e creme `#F6E4D1`.

## Arquivos finais e QA

Pasta: `frontend/public/assets/img/icons-modern/`. Na versão inicial, os doze arquivos eram os PNGs nativos copiados byte a byte do gerador. **Todos tinham 1254 × 1254 px, modo RGBA, alpha 0–255 e quatro cantos com alpha 0.** Foram inspecionados visualmente; as medidas abaixo foram lidas sem qualquer edição das imagens.

| Arquivo | Bytes | Bounds alpha > 20 (L,T,R,B) | Largura × altura visíveis | Alpha 0 | Alpha 1–10 |
|---|---:|---|---:|---:|---:|
| `brand.png` | 650130 | 81, 97, 1107, 1190 | 81.8% × 87.2% | 67.85% | 4.31% |
| `clean.png` | 614554 | 127, 365, 1125, 997 | 79.6% × 50.4% | 63.39% | 0.49% |
| `finance.png` | 828937 | 154, 202, 1092, 1149 | 74.8% × 75.5% | 52.04% | 0.61% |
| `housekeeping.png` | 593348 | 123, 344, 1125, 1042 | 79.9% × 55.7% | 66.9% | 0.87% |
| `integration.png` | 604014 | 119, 188, 1112, 1102 | 79.2% × 72.9% | 65.19% | 2.99% |
| `more.png` | 938335 | 145, 155, 1102, 1103 | 76.3% × 75.6% | 45.83% | 0.99% |
| `overview.png` | 649128 | 130, 187, 1119, 1076 | 78.9% × 70.9% | 61.24% | 0.73% |
| `pending.png` | 578498 | 192, 147, 1056, 1107 | 68.9% × 76.6% | 65.25% | 0.83% |
| `progress.png` | 598893 | 169, 242, 1053, 1041 | 70.5% × 63.7% | 65.87% | 1.25% |
| `properties.png` | 684106 | 143, 251, 1111, 1004 | 77.2% × 60.0% | 56.39% | 6.37% |
| `rooms.png` | 687952 | 257, 134, 981, 1142 | 57.7% × 80.4% | 57.21% | 0.28% |
| `team.png` | 691150 | 126, 213, 1128, 1082 | 79.9% × 69.3% | 61.39% | 1.15% |

Total original dos PNGs nativos: **8.119.045 bytes**. Não foi aplicada compactação adicional, recodificação, redução, recorte, limpeza de alpha ou recoloração.

Os bounds usam alpha > 20/255, ignorando pixels quase transparentes. Não há fundo opaco ou cartão no canvas; pequenos resíduos de matting/antialias podem existir nas bordas e regiões quase transparentes, documentados na última coluna. Os preenchimentos são suaves e os símbolos têm formas mais amplas que a família editorial anterior.

Para preservar os detalhes em cobre/terracota/creme, usar os PNGs originais em `img` com `object-fit: contain`. Máscaras CSS usam apenas alpha e apagam a distinção entre os preenchimentos internos. `rooms` é naturalmente vertical; `housekeeping` e `clean` são horizontais e podem precisar de escala óptica por nome. Os três estados possuem interpretação direta: `pending` = bandeira/aguardando; `progress` = escova/em limpeza; `clean` = linho com check/pronto.

## Prompt comum

Cada prompt final foi exatamente este bloco seguido de `Subject: ` e do assunto individual registrado abaixo.

```text
Use case: logo-brand.
Asset type: ONE original modern boutique-hotel app navigation icon / compact spot illustration for Casa Zanotto.
Input image: style reference ONLY for a calm contemporary dashboard with soft rounded geometry. Do not reproduce the reference dashboard, its text, cards, layout or screen. Create a new isolated icon.
Style: coherent modern editorial icon family. Broad rounded filled shapes, very clean simple silhouettes, confident geometric curves, friendly architectural warmth. Almost flat dual-tone illustration with at most one restrained tonal facet suggesting tiny soft volume inside the object. Not photographic, not a 3D render. Absolutely smooth surfaces and crisp clean edges, no grain or distressed texture.
Palette: copper #B9470B and terracotta #E98246 as the two main colors; use cream #F6E4D1 sparingly for interior negative-space-style details. No black, gray, white or other colors. Large readable forms, only two or three essential internal details. Strong silhouette that remains clear at 24–28px, attractive at 40px and as a larger dashboard spot.
Composition: square canvas, one single centered complete icon, visually balanced, drawing uses approximately 84% of canvas; modest even transparent margin. No clipping.
Transparency: genuine RGBA transparent background. All background outside the object must have alpha zero. No translucent fog, residual pixels, noise, dust, grain, painted ground or any colored haze. Internal holes also genuinely transparent unless explicitly a cream detail.
Constraints: no background, square card, badge plate, container bubble, backdrop, enclosing frame, external cast shadow, floor, ground plane, glow, gradients outside the shape, texture, lettering, numbers, text, logo, watermark, diagram arrows or stock library glyph. The only visible object is the requested isolated icon.
```

### overview

```text
A compact welcoming Italian boutique guesthouse: one softly rounded terracotta facade, a broad copper pitched roof with gently rounded corners, one generous cream arched window. Simple inviting house silhouette. No tiny brickwork, no tree, no landscape.
```

### rooms

```text
One generous softly arched hotel-room door: terracotta door panel with rounded arch, a simple copper curved doorway edge and small copper vertical pull, one subtle cream upper inset. Front-facing and sturdy, broad rounded proportions, no wall or floor.
```

### housekeeping

```text
A neat stack of two folded hotel linen towels: one terracotta lower fold and one cream upper fold, with a single small copper botanical sprig beside the stack. Broad friendly rounded folds, only one crease line, no fine texture.
```

### team

```text
Two warm abstract hospitality staff figures as a compact grouping: rounded copper and terracotta head shapes above two soft rounded shoulder silhouettes, one gently offset behind the other, a tiny cream neckline accent. Faceless and simple.
```

### finance

```text
One small rounded copper hotel ledger book beside a simple terracotta coin. A cream edge/spine accent and tiny plain circular coin inset. No currency symbols, letters, numbers or lines of writing.
```

### properties

```text
Two adjacent compact boutique-hotel facades as one cohesive icon: one copper and one terracotta softly rounded house, gentle rooflines and a single cream arched opening on each. Paired property silhouette, no street or landscape.
```

### brand

```text
One elegant rounded botanical sprig with three broad rounded terracotta leaves and a copper stem, embraced by a simple open copper curved medallion stroke. A tiny cream leaf accent. Minimal and contemporary, the medallion must stay open.
```

### more

```text
Exactly four separate small solid rounded-square tile shapes in a balanced two-by-two grid: two copper and two terracotta. Every tile has very soft rounded corners and only one small cream corner accent at most. Simple flat smooth tiles, no material texture, no outer frame, transparent gutters and transparent background.
```

### integration

```text
Two softly rounded interlocking arch-shaped links, one copper and one terracotta, with a tiny cream overlap accent. One coherent connected pair suggesting PMS integration. Broad rounded shapes, no cable, plug, chain of many links or arrows.
```

### pending

```text
One small waiting-room pennant: a soft rounded terracotta flag fabric shape hanging from a short rounded copper pole, with a tiny cream fold accent. Compact cheerful flag silhouette for a room awaiting housekeeping. No text, hourglass, clock, circular badge, ground or floor.
```

### progress

```text
One compact cleaning brush with a soft rounded copper handle and terracotta bristles, with one tiny integrated cream lightning mark and two simple cream foam dots. Friendly minimal brush silhouette for cleaning in progress, no speed lines or background.
```

### clean

```text
One compact neatly folded hotel towel: cream upper fold over terracotta lower fold, with a small clear copper check mark integrated directly across the front corner. Broad soft rounded geometry, instantly understood as clean linen ready for a guest. No circle around the check and no badge.
```

## Proveniência dos originais

Pasta preservada: `C:/Users/Lenovo/.codex/generated_images/01a22532-8290-7d81-adbb-302ba77dcc5e/`. A cópia no projeto mantém os bytes da origem.

| Arquivo no projeto | Original ImageGen |
|---|---|
| `frontend/public/assets/img/icons-modern/overview.png` | `exec-cd74439b-ef0e-4ab9-86aa-4c66f99e0a68.png` |
| `frontend/public/assets/img/icons-modern/rooms.png` | `exec-d24aa319-d7db-422f-ae55-b5458771fb3e.png` |
| `frontend/public/assets/img/icons-modern/housekeeping.png` | `exec-539eea52-eec3-4de3-8e9f-f0a90890726e.png` |
| `frontend/public/assets/img/icons-modern/team.png` | `exec-5643cfd2-c380-44b8-bf55-a1acf6afb3a3.png` |
| `frontend/public/assets/img/icons-modern/finance.png` | `exec-015f99f3-1f0a-459b-81e7-514a85dce121.png` |
| `frontend/public/assets/img/icons-modern/properties.png` | `exec-1f2b63eb-7111-44a4-9854-cd66e2404433.png` |
| `frontend/public/assets/img/icons-modern/brand.png` | `exec-c288e70d-6ac1-4657-a565-1f6a5df4e85f.png` |
| `frontend/public/assets/img/icons-modern/more.png` | `exec-7af44a72-b60a-4b89-ace0-1716b7c88c91.png` |
| `frontend/public/assets/img/icons-modern/integration.png` | `exec-95f946c5-d758-4fd1-ba0a-8b5b4556af8d.png` |
| `frontend/public/assets/img/icons-modern/pending.png` | `exec-65131954-9a52-4019-86f0-edba17a364f3.png` |
| `frontend/public/assets/img/icons-modern/progress.png` | `exec-34240d51-e96f-448a-8bd9-116dcd84cb1f.png` |
| `frontend/public/assets/img/icons-modern/clean.png` | `exec-c909cce1-0089-41b7-a340-f7f8df9f56fe.png` |


