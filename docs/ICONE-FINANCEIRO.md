# Ícone do Financeiro

Substituído pelo símbolo **$** a pedido do usuário, em laranja, com fundo transparente e o mesmo acabamento suave dos demais ícones. Gerado pela ferramenta integrada **image_gen**; sem uso de API/CLI externa.

- Original: `frontend/public/assets/img/icons-modern/finance-dollar.png`.
- Entrega: `frontend/public/assets/img/icons-modern/finance-dollar.webp`, 192 × 192, lossless, 14.484 bytes, com alpha preservado.
- O helper `icon('finance')` mantém o nome semântico e aponta para o novo arquivo. Os cards de gestão e de autorizações usam o mesmo ícone novo.
- O nome novo evita reutilizar a imagem anterior do cache do navegador. Cache estático do PWA atualizado para `zanotto-static-v43`.

## Prompt final

```text
Use case: stylized-concept. Asset type: single finance navigation icon for Casa Zanotto hospitality management app. Primary request: ONE clear dollar currency symbol $ as the entire icon. The symbol is thick, friendly, softly rounded, elegant, upright and instantly readable at 24 to 32 pixels. Use a single vertical stroke through a rounded S. Warm burnt-orange / terracotta body (#b9470b) with subtle lighter orange beveled edge and very restrained soft 3D depth, matching a warm modern clay-like UI icon family. Nearly straight-on frontal view, minimal depth. Center it on a square transparent canvas, fill about 78% of canvas height with balanced clear padding, fully visible. Real alpha transparency: absolutely no background, no colored square or circle, no badge, no wallet, no coin, no house, no book, no extra objects, no ground plane, no floor shadow, no additional text or letters, no watermark. Crisp silhouette with smooth antialiased edges and good contrast on cream or white UI.
```

O PNG original gerado foi copiado para o projeto sem alterações. A versão de entrega usa somente redimensionamento proporcional e codificação WebP lossless com Sharp. O pacote para Hostinger inclui a versão WebP; o PNG mestre fica no repositório.

## Verificação

Em 30/11/2026, o novo ícone passou na inspeção visual do menu desktop e do menu Mais no celular, com carregamento em 192 × 192 e transparência preservada. Oito testes existentes de política de equipe passaram. O pacote passou na auditoria dos 163 arquivos, 162 hashes, 25 arquivos PHP, 91 módulos inline, 19 rotas e 108 assets. Não houve chamadas reais à API/PMS, alterações no backend ou upload do frontend pelo agente.
