# DESIGN.md — Design System & Page Plan Template

Create this file in the root of the project before writing UI code:

```markdown
# Design System & Page Plan

- **Anchor-Project:** `<folder-name-from-references>`
- **Client-Domain:** `<e.g., Стоматологическая клиника / Строительная компания>`
- **Visual-Direction:** `<2-sentence essence of the Anchor's aesthetic adapted to this client>`
- **Polarity:** `light | dark | mixed`

## Studied Mockup Images
- `<absolute path to studied mockup 1>`
- `<absolute path to studied mockup 2>`
- `<absolute path to studied mockup 3>`

## Design Tokens (`:root`)
- `--bg`: `#...` (canvas)
- `--surface`: `#...` (cards/blocks)
- `--surface-alt`: `#...` (tonal band)
- `--border`: `#...` (hairlines)
- `--ink`: `#...` (primary text)
- `--ink-muted`: `#...` (secondary text)
- `--accent`: `#...` (primary CTA / active state only)

## Typography, Grid & Surfaces
- **Fonts:** Display `<Font>`, Body `<Font>`, Mono/Numbers `<Font or n/a>`
- **Scale & Tracking:** H1 `<size/lh/tracking>`, H2 `<size/lh>`, Body `<size/lh>`
- **Grid & Spacing:** Container `<max-width>`, section padding `<desktop / mobile>`
- **Radii & Borders:** `<e.g., 2px architectural corners, 1px solid hairline dividers, flat surfaces>`
- **Motion:** `<pace, easing, allowed transitions, forbidden gimmicks>`

## Signature Designer Moves to Keep
1. `<Specific visual detail observed in the Anchor mockup>`
2. `<Specific rhythm/layout detail>`
3. `<Specific typographic or photo framing detail>`

## Page & Section Plan (Anchor + Custom Domain Blocks)
1. **Header & Navigation** — `<structure + CTA>`
2. **Hero** — `<layout inspired by Anchor, adapted to client>`
3. **...** — `<existing Anchor patterns + newly invented domain blocks strictly in the Anchor's visual language>`
4. **Modals / Interactive Forms** — `<e.g., booking modal / estimate form styled with locked tokens>`
5. **Footer** — `<structure>`
```
