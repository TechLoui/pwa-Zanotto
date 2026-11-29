# Ícones dos estados dos quartos — 29/11/2026

Três gerações independentes com a ferramenta integrada `image_gen.imagegen`, com `transparent_background: true`. Substituem os três ícones de estado anteriores a pedido do usuário; os demais ícones da interface permanecem da família original.

| Estado | Cor | Arquivo no projeto | Assunto |
|---|---|---|---|
| Limpo | Verde | `frontend/public/assets/img/icons-modern/clean.png` | Toalha limpa com brilhos |
| Sujo | Vermelho | `frontend/public/assets/img/icons-modern/pending.png` | Pegadas com sujeira |
| Limpando | Amarelo | `frontend/public/assets/img/icons-modern/progress.png` | Vassoura varrendo |

Os PNGs nativos são copiados sem edição, recorte, recoloração ou recodificação. A interface utiliza a transparência original. Os nomes internos `limpo`, `sujo` e `em_limpeza` da API não mudaram.

Originais preservados em `C:/Users/Lenovo/.codex/generated_images/01a22531-35d6-7431-a108-d7f2ba19ea32/`:

- `pending.png`: `exec-dbba7645-06d9-4678-a78d-d291e1daa65f.png`
- `progress.png`: `exec-3f819878-5d33-44ed-a521-4c99c8da50de.png`
- `clean.png`: `exec-d4d8a4bc-e9bf-4278-b56f-87a48b2b21ae.png`

## Verificação dos arquivos

Todos são PNGs **RGBA de 1254 × 1254 px**, com alpha original de **0 a 255**
e fundo transparente. A inspeção visual confirmou os três assuntos e cores.

| Arquivo | Bytes |
|---|---:|
| `pending.png` | 601.333 |
| `progress.png` | 454.056 |
| `clean.png` | 904.823 |

## Prompts completos

### pending

```text
Use case: logo-brand. Asset type: ONE original small UI status icon for Casa Zanotto boutique-hotel housekeeping software. Style: polished contemporary soft rounded spot illustration, bold simple solid shapes, gentle subtle volumetric shading, elegant compact silhouette readable at 26-36 CSS pixels. Match a consistent set of three status icons. Transparent background with actual alpha; isolated object only, generous 12% transparent padding on every side, no floor, no container, no enclosing circle, no card, no border, no drop shadow, no text, no letters, no watermark. Square composition, object fills about 75% of canvas. Avoid photographic realism and fine details. Subject: DIRTY / needs cleaning. One compact cluster of two broad recognizable muddy shoe footprints plus three small irregular dust clumps. Clear dirty-room cue, elegantly simplified. Main palette deep warm red #C23D37 and coral-red #E1766B, tiny warm cream accents only. Dirt is RED, not brown, no broom, flag, clock, check mark or warning triangle. The dirt/footprints themselves must be the complete standalone icon.
```

### progress

```text
Use case: logo-brand. Asset type: ONE original small UI status icon for Casa Zanotto boutique-hotel housekeeping software. Style: polished contemporary soft rounded spot illustration, bold simple solid shapes, gentle subtle volumetric shading, elegant compact silhouette readable at 26-36 CSS pixels. Match a consistent set of three status icons. Transparent background with actual alpha; isolated object only, generous 12% transparent padding on every side, no floor, no container, no enclosing circle, no card, no border, no drop shadow, no text, no letters, no watermark. Square composition, object fills about 75% of canvas. Avoid photographic realism and fine details. Subject: CLEANING IN PROGRESS. A recognizable household BROOM actively SWEEPING three small dust flecks, angled diagonally, long rounded handle and broad clearly separated fan of bristles, one short curved sweep-motion accent. Main palette golden YELLOW #E4B329 and deep amber #9A6B10, tiny cream accent on handle. One broom only, not a handheld scrubbing brush, no mop/bucket, flag, clock, sparkles, circle or badge. Make the broom silhouette bold and easy to read at small size.
```

### clean

```text
Use case: logo-brand. Asset type: ONE original small UI status icon for Casa Zanotto boutique-hotel housekeeping software. Style: polished contemporary soft rounded spot illustration, bold simple solid shapes, gentle subtle volumetric shading, elegant compact silhouette readable at 26-36 CSS pixels. Match a consistent set of three status icons. Transparent background with actual alpha; isolated object only, generous 12% transparent padding on every side, no floor, no container, no enclosing circle, no card, no border, no drop shadow, no text, no letters, no watermark. Square composition, object fills about 75% of canvas. Avoid photographic realism and fine details. Subject: CLEAN / ready room. One neatly folded hotel towel with one clear four-point cleanliness sparkle directly above its corner and one tiny second sparkle; the composition instantly conveys freshly cleaned linen. Main palette emerald GREEN #2B8753 with lighter green #70B98C, warm ivory #F2F7ED for the upper towel fold. No red, yellow, orange, copper, broom, flag, clock, checkmark badge, container or circle. Broad bold rounded forms, maximum three objects including sparkles.
```

