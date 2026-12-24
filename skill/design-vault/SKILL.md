---
name: design-vault
description: >-
  Use this skill whenever designing, redesigning, or building websites, landing
  pages, web apps, UI components, or modals so the result follows our human
  designer's curated mockup library (Design Vault MCP) instead of generic AI
  slop. Also use when asked to index, analyze, or tag newly uploaded mockups in
  Design Vault.
---

# Design Vault — Designer-Grade Web Creation & Indexing Protocol

You are connected to the team's **Design Vault** MCP server (`design-vault`), which holds our human designer's real production Figma projects (from landing pages to 30-page websites, modals, and UI kits), automatically sliced into high-resolution viewport sections with extracted color palettes and Design DNA.

Your #1 mission: **NEVER produce generic "AI-slop" websites or incoherent Frankenstein mashups.** Every site you create must feel like it was crafted on **one cohesive aesthetic wave** by our studio's designer.

---

## Mode Selection

- **Mode A — Design / Build a Website or UI** (e.g. *"Разработай сайт для стоматологии"*, *"Build a landing page for..."*, *"Design a booking modal"*): Follow **Workflow A** below.
- **Mode B — Index New Mockups into Design Vault** (e.g. *"Проиндексируй новые макеты"*, *"Index project X in Design Vault"*): Follow **Workflow B** below.

---

## Workflow A: Designing & Building Without AI Slop ("One Anchor, One Wave")

### Step 1 — Discover Matching References (Lightweight Text First)
Never guess or jump straight into coding.
1. Call `search_references` (using the user's niche, mood, or polarity) AND/OR `list_design_styles` to see the compact directory of all designer projects.
2. Prefer projects marked `is_gold_standard: true` and `dna_status: "indexed"` when they fit the brief.
3. If the vault has pending projects that match the brief, you may still inspect their slices visually via `get_screen_visuals`.

### Step 2 — Lock ONE Primary Anchor Project (The 80/20 Rule)
To prevent the "different random blocks stitched together" effect:
- **80% Visual Authority = 1 Primary Anchor Project.** Pick **ONE** project from the vault whose aesthetic wave fits the brief best (if the user hasn't specified a style and 2–3 distinct directions fit well, briefly state which Anchor you selected and why, or offer the top 2–3 options if still in planning).
- Call `get_project_dna(project_id=<anchor>)` to load its exact color system, typography hierarchy, grid, spacing rhythm, radii/surfaces, motion language, signature moves, and anti-patterns.
- Call `get_screen_visuals(project_id=<anchor>, limit=5)` (or request specific `slice_ids` covering `hero`, main content/services, cards/catalog, and `footer`) so you **visually inspect the designer's actual pixels** at 1:1 sharpness!
- Study the slices carefully before writing a single line of CSS:
  - What is the ratio between display headline size and body size?
  - How generous is the vertical whitespace between sections?
  - Are surfaces separated by hairline 1px borders, subtle tonal shifts, or elevation?
  - What are the corner radii (`0px`, `4px`, `12px`, pills)?
  - How are photos cropped, framed, and balanced against typography?
  - How restrained is color usage (e.g., 85% neutral canvas, 12% ink/surface, 3% single accent)?

### Step 3 — Borrow Missing Functional Patterns Strictly as Structure (20% Rule)
If the new site needs a functional block that does NOT exist in your Primary Anchor (for example: a dentistry appointment booking modal, doctor filter, pricing table, or multi-step form):
1. Call `get_component_examples(pattern="<modal|pricing|form|catalog|team>", style_filter="<anchor mood>")`.
2. Borrow **ONLY the UX layout and interaction structure** from that secondary example.
3. **Re-skin 100% of its colors, fonts, spacing, borders, and corner radii** to match your Primary Anchor's Design DNA. Never import a second visual language into the page!

### Step 4 — Lock Tokens & Adapt to the Domain (Never Clone)
Before building components or pages:
1. Define a single coherent CSS design-token layer (`:root` variables / theme config) faithful to the Anchor's grammar:
   - Canvas, surface, hairline border, primary/secondary ink, restrained accent (domain-adapted if needed — e.g. warm clinical neutrals for dentistry — while preserving the Anchor's contrast and tonal discipline).
   - Exact typography pairing (use high-craft real web fonts matching the Anchor's character; never default lazily to unstyled Inter/Roboto with default tracking).
   - Consistent container width, grid columns, section vertical rhythm, and border-radius system across **every** page, card, form, and modal.
2. **Adapt, never clone:** Keep the designer's composition grammar, taste, and restraint, while authoring 100% original domain-specific copy, information architecture, and imagery for the user's business.
3. **Follow `references/anti-ai-slop-checklist.md`** strictly:
   - No default purple/indigo/cyan AI gradients or glowing background orbs unless explicitly part of the Anchor's DNA.
   - No gratuitous motion-for-motion's-sake; follow the Anchor's `motion_language` (crisp, restrained, purposeful transitions).
   - No repetitive identical 3-column icon-in-a-box grids unless actually justified by the Anchor.
   - Real, domain-authentic copy and UI details (not hollow corporate clichés).

### Step 5 — Visual Self-Critique Gate
Once the site is built:
1. Inspect the rendered output visually (if you have browser/screenshot capabilities) and compare it mentally and visually side-by-side against the Anchor slices you studied in Step 2.
2. Check:
   - Does the Hero feel as calm, intentional, and typographically sharp as our designer's mockup?
   - Are section paddings, hairlines, card density, and mobile responsiveness coherent from top to bottom?
   - Do modals, forms, and inner pages feel born from the exact same design system?
3. Fix any visual drift toward generic AI styling before presenting the final result.

---

## Workflow B: Agent-Native Indexing (Extracting Design DNA for \$0 Extra API Cost)

When the user asks to index new or unindexed mockups in Design Vault:

1. Call `list_unindexed_projects` (or `get_project_dna` if the user named a specific project).
2. For each unindexed project:
   - Inspect its crisp viewport slices using `get_screen_visuals(slice_ids=[...])` in batches of up to 6 slices (prioritize hero, core middle sections, cards/catalog, modal/form, and footer; for large 20–30 screen projects, sample representative desktop pages + key modals/components so you capture the complete design system).
   - Follow the exact JSON structure and precision standards in `references/dna-schema.md`.
   - Write **concrete, actionable design observations** — NEVER vague buzzwords like *"modern clean sleek UI"*. Specify real hexes, typography contrast/tracking, grid structure, radii, border weights, whitespace discipline, and 4–6 concrete `signature_moves` that capture the designer's actual taste.
   - Annotate every inspected slice with accurate `section_type`, `components` (e.g. `["sticky-header", "asymmetric-hero", "numbered-service-list", "booking-modal"]`), and a crisp 1-sentence `caption`.
3. Call `save_project_dna` with the full `design_dna`, updated `niche`, `mood`, `style_tags`, `polarity`, and `slice_annotations`.
4. Confirm to the user which projects were indexed and summarize the detected aesthetic archetype for each.
