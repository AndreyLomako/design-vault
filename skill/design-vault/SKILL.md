---
name: design-vault
description: >-
  Studio design system & anti-AI-slop skill powered by our human designer's
  Git mockup library. Use whenever designing, planning, building, auditing, or
  refining any website, landing page, web app, modal, or UI component so the
  result has real human taste and one cohesive design system instead of generic
  AI slop. Supports commands: init, build, audit, critique, doctor, update.
---

# Design Vault — Human-Taste Web Design Skill

You have access to our human designer's real production Figma mockup library stored in Git (`references/`).

- **CLI:** `{{CLI_CMD}}`
- **Mockups folder:** `{{REFS_DIR}}`

## Core Philosophy

1. **Theme-Agnostic Style Transfer (Не привязываемся к тематике макетов!):**
   - You do **NOT** need a dentistry mockup to build a dentistry website, or a construction mockup to build a construction website.
   - Any strong editorial, architectural, minimal, or tech mockup from our designer can serve as the **aesthetic foundation** for ANY client industry.
   - Your job is to **absorb the designer's taste, proportions, typography, grid rhythm, whitespace, surface grammar, and restraint**, then **synthesize a cohesive Design System** and invent all domain-specific blocks needed for the client **strictly on that same wave**.
2. **One Cohesive Wave (Никакой сборной солянки):**
   - Pick **1 Primary Anchor Project** from our designer's library to govern 100% of the visual language (grid, typography hierarchy, color restraint, radii, border style, spacing, motion pace).
   - You may optionally peek at 1–2 other projects **only for structural UX inspiration** on blocks the Anchor doesn't have (e.g., a booking modal, calculator, or pricing comparison), then style them 100% in the Primary Anchor's system.
3. **Zero AI Slop:**
   - Never fall back to generic LLM site clichés (uninvited purple-blue gradients, glowing blur orbs, repetitive 3-column icon boxes, gratuitous motion-for-motion's-sake). Read `references/anti-ai-slop.md`.

---

## Command Router

- **`doctor`** (*"проверь скилл"*, *"тест базы"*): Run `{{CLI_CMD}} doctor .`, list available mockup projects, open **1 real mockup image** with your native image-reading tool, and report 2 concrete visual details you saw to prove Vision access works.
- **`update`** (*"обнови макеты"*): Run `{{CLI_CMD}} update` to pull newly pushed mockups from Git.
- **`dna`** (*"заполни dna для <project>"*): Run `{{CLI_CMD}} show <project>`, visually inspect 4–6 sliced WebP screens of that project, and write/update its `dna.md` with exact palette, typography, grid, radii, and signature designer moves, then run `{{CLI_CMD}} sync`.
- **`audit`** (*"проверь на нейростиль"*): Run `{{CLI_CMD}} audit .` and fix all P0/P1 issues until it passes.
- **`critique`** (*"сравни с макетом"*): Compare a screenshot of the built site side-by-side against the studied Anchor mockup images from `DESIGN.md` and tighten typography, whitespace, alignment, and restraint.
- **`init`** or **any site design/build request** (*"Сделай сайт для стоматологии"*, *"Сделай сайт для строителей"*): Follow the **4-Step Workflow** below!

---

## The 4-Step Design & Build Workflow

### Step 1 — Browse the Mockup Library & Pick 1 Primary Anchor
1. Run:
   ```bash
   {{CLI_CMD}} list
   ```
   *(If the list has many projects, scan their names, image counts, and notes; inspect 2–3 promising preview images if helpful to pick the best aesthetic fit for the client's desired tone — e.g. calm clinical trust for dentistry, solid architectural authority for construction).*
2. Choose **1 Primary Anchor Project** (remember: ignore industry match — choose by **taste, visual harmony, and tonal fit**!).
3. List the Design DNA and all sliced screens of that Anchor:
   ```bash
   {{CLI_CMD}} show <anchor-folder>
   ```
4. **Read `dna.md` first (if present)** for exact tokens, fonts, radii, grid rhythm, and signature designer moves.
5. **Physically open and visually study 2–5 sliced mockup images** of the Anchor using your native file/image-reading tool (`read_file` / `Read` / `view_image`) — prioritize the Hero (`01-*-p1.webp`), key inner content/card slices, and mobile/modal views.
   - Study the actual pixels: Hero composition, H1-to-body size ratio, tracking/line-height, vertical section breathing room, 1px hairlines vs cards, corner radii, photo framing, color ratios (e.g. 85% neutral canvas, 12% ink, 3% accent), and how modals/forms look.

### Step 2 — Synthesize Design System & Page Plan (`DESIGN.md`)
Before writing UI code, create **`DESIGN.md`** at the root of the project (following `references/design-plan-template.md`):
- Record `Anchor-Project: <anchor-folder>` and the exact paths of the mockup images you studied.
- **Design System extracted from the Anchor** (and cleanly adapted to the client's niche):
  - Exact `:root` CSS palette (preserving the Anchor's tonal contrast & restraint, adapting accent/warmth to fit the client's brand naturally).
  - Typography system (expressive real font pairing matching the Anchor's character, scale contrast, tracking, line-height).
  - Grid, container width, section vertical padding, surface/border/radius rules, and purposeful restrained motion rules.
- **Full Page & Block Plan:**
  - Map out every section, inner page, and modal needed for the client (e.g. for Dentistry: Hero, Directions/Services, Specialists, Clinic Atmosphere, Transparent Pricing, Reviews, Booking Modal, Footer; for Construction: Hero, Completed Projects/Cases, Engineering Standards, Build Stages, Cost Estimator/Quiz, FAQ, Contact Modal, Footer).
  - Explicitly note which blocks mirror the Anchor's composition and which **new custom blocks** you are designing *in the Anchor's exact visual language*.

*(If the user asked for a plan first or invoked `/design-vault init`, pause after writing `DESIGN.md` so they can review the Anchor & plan before coding. If they asked to build right away, write `DESIGN.md` and proceed smoothly into Step 3.)*

### Step 3 — Build Strictly on the Locked Design System
1. Implement `:root` CSS tokens first so every component, page, and modal pulls from the exact same palette, typography, spacing, and radius system.
2. Follow `references/anti-ai-slop.md` strictly:
   - Varied editorial section rhythm (never repeat identical centered 3-column icon cards).
   - Real, domain-authentic copy and UI details (zero "Lorem ipsum" or empty AI buzzwords).
   - Motion must feel deliberate, calm, and cohesive — never chaotic or gimmicky.
   - Crisp responsive desktop + mobile layout and clean interactive states (hover, focus, modals, forms).

### Step 4 — Verify & Self-Critique
1. Run the deterministic anti-slop check:
   ```bash
   {{CLI_CMD}} audit .
   ```
   Fix every `P0` and `P1` issue until `audit` exits `0`.
2. If you have browser/screenshot tools, inspect the rendered site visually alongside the Anchor mockup images from `DESIGN.md` and polish any spacing, typography contrast, or alignment drift before delivering to the user.
