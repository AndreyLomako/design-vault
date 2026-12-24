# Design DNA Schema (for `save_project_dna`)

When indexing a project in Design Vault, populate `design_dna` with **sharp, concrete, build-ready observations** — never vague clichés ("modern", "clean", "nice").

```json
{
  "aesthetic_archetype": "Warm Swiss Editorial Medical",
  "summary": "Calm, high-trust clinical aesthetic built on warm off-white paper canvas, crisp 1px stone dividers, oversized editorial display typography, and restrained muted terracotta accents. Relies on asymmetric 12-column balance and generous vertical pauses instead of heavy shadows or decorative boxes.",
  "color_system": {
    "background": "#F6F4EF",
    "surface": "#FFFFFF",
    "surface_alt": "#EDEAE2",
    "ink_primary": "#161614",
    "ink_secondary": "#66635B",
    "accent": "#B84A32",
    "border": "#DFDCD3",
    "usage_ratio": "82% warm light canvas/surface, 14% deep ink, 4% accent reserved for primary CTA and active markers",
    "notes": "Zero gradients; dark section breaks use solid #161614 with warm off-white ink."
  },
  "typography": {
    "heading_style": "High-contrast humanist sans / editorial serif display, tight -0.03em tracking, 1.04 line-height",
    "body_style": "Clean neo-grotesque 15-16px, 1.55 line-height, max 62ch measure",
    "scale_contrast": "Strong (Hero H1 64-76px vs 15px body = ~4.5x)",
    "tracking_rules": "Tight negative tracking on H1/H2; +0.08em uppercase on 11px section kickers",
    "case_rules": "Sentence case for headlines; uppercase only for micro-labels and numeric indices",
    "suggested_fonts": ["Manrope", "Onest", "Cormorant Garamond", "JetBrains Mono"],
    "notes": "Uses tabular monospace numbers (01, 02, 03) as structural anchors."
  },
  "layout_and_grid": {
    "max_width": "1360px container with 32px desktop side gutters",
    "grid_structure": "12-column asymmetric splits (4+8 for section intros, 6+6 for editorial showcases)",
    "density": "Airy editorial — low visual noise, clear focal point per viewport",
    "section_rhythm": "110-140px vertical section padding separated by full-width 1px hairlines",
    "card_grammar": "Borderless or 1px hairline framed cards with large clean photography and bottom-aligned metadata; no heavy box shadows",
    "whitespace_philosophy": "Empty space is treated as a primary luxury signal; left column often stays intentionally open"
  },
  "surfaces_and_radii": {
    "border_radius": "0px-4px architectural corners on layout frames; pill buttons only for secondary tags",
    "border_style": "Crisp 1px solid hairlines (#DFDCD3)",
    "shadows": "None on static cards; subtle ambient shadow only on floating modals/dropdowns",
    "glass_or_flat": "100% flat tactile surfaces, zero glassmorphism",
    "photo_treatment": "Natural editorial lighting, sharp edges or subtle 4px radius, generous 4:5 and 16:10 aspect ratios"
  },
  "motion_language": {
    "pace": "Measured and calm (350-550ms cubic-bezier(0.22, 1, 0.36, 1))",
    "style": "Subtle vertical fade-up (12-16px), crisp underline/arrow shifts on hover, smooth curtain image reveals",
    "allowed_moves": ["subtle opacity+translateY entry", "1px border highlight on hover", "clean modal fade+scale(0.98->1)"],
    "forbidden_moves": ["bouncy springs", "floating blobs", "aggressive scroll-jacking", "neon glow pulses"]
  },
  "signature_moves": [
    "Asymmetric 4-col sticky section label paired with 8-col stacked content rows",
    "Oversized thin hairline dividers with small monospace section numbers (01 / Услуги)",
    "Full-bleed dark contrast band once per page to reset scroll rhythm",
    "Restrained single-line navigation with clear CTA pill on the far right",
    "Editorial doctor/team portraits framed cleanly without circular avatars or drop shadows"
  ],
  "anti_patterns": [
    "Adding colorful icon boxes above every paragraph",
    "Using rounded-3xl bubbles or glowing gradient buttons",
    "Crowding more than 3 focal elements into a single viewport"
  ],
  "best_used_for": ["dentistry", "medical-clinics", "architecture", "boutique-real-estate", "legal", "consulting", "premium-services"]
}
```

## Valid `section_type` values for `slice_annotations`
`hero`, `header`, `services`, `features`, `catalog`, `case-study`, `pricing`, `testimonials`, `team`, `faq`, `cta`, `form`, `modal`, `footer`, `navigation`, `ui-kit`, `section`.
