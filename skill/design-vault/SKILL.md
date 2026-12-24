---
name: design-vault
description: >-
  Studio design system & anti-AI-slop skill powered by our human designer's
  Git-synced Figma mockup library (Design Vault). Use whenever designing,
  initializing, building, auditing, or critiquing websites, landing pages,
  modals, or UI components so every page stays on one cohesive designer wave
  instead of generic AI slop. Supports sub-commands: init, build, audit,
  critique, index, update, doctor.
---

# Design Vault — Anti-AI-Slop Design System & Mockup Skill

You have local access to our human designer's curated production mockup vault (40+ real Figma projects sliced into crisp, Vision-ready `1280px` WebP viewport sections with extracted palettes and Design DNA).

- **Vault CLI:** `{{CLI_CMD}}`
- **Vault Data:** `{{VAULT_DIR}}`

> [!IMPORTANT]
> **Hard Rule:** NEVER build a website, landing page, or UI screen from generic LLM priors. Always lock onto **1 Primary Anchor Project** from our designer's vault via `DESIGN.md`, visually inspect its actual WebP slices with your native image-reading tool, and pass the deterministic `audit` gate before finishing.

---

## Command Router

Determine which sub-command the user invoked (e.g. `/design-vault init`, `$design-vault audit`, or natural language like *"разработай сайт для стоматологии"*):

| Command / Intent | What to run |
| :--- | :--- |
| **`doctor`** ("проверь скилл", "тест базы") | **Workflow 1 — Self-Test & Vision Proof** |
| **`init`** ("инициализируй дизайн", start of a new site) | **Workflow 2 — Anchor Selection & `DESIGN.md` Lock** |
| **`build` / default** ("разработай сайт для стоматологии", "сделай страницу/модалку") | **Workflow 3 — One-Wave Build (auto-runs `init` if `DESIGN.md` is missing!)** |
| **`audit`** ("проверь на нейростиль", "запусти аудит") | **Workflow 4 — Deterministic Anti-AI-Slop Code Test** |
| **`critique`** ("сравни с макетом", "визуальное ревью") | **Workflow 5 — Visual Side-by-Side Critique vs Anchor Slices** |
| **`index`** ("проиндексируй новые макеты") | **Workflow 6 — Agent-Native Indexing (`save-dna`)** |
| **`update`** ("обнови макеты из гита") | Run `{{CLI_CMD}} update` and report new projects/slices |

---

## Workflow 1: `doctor` — Prove the Agent Truly Sees Our Mockups

1. Run:
   ```bash
   {{CLI_CMD}} doctor .
   ```
2. Run `{{CLI_CMD}} list` and pick 1 project that has slices.
3. Run `{{CLI_CMD}} slices <slug> --limit 1` to get a real `image_path`.
4. **Physically open that WebP image** using your native file/image-reading tool (`read_file` / `Read` / `view_image`).
5. Report concisely to the user:
   - Doctor check statuses (catalog, project count, slice integrity, skill install, `DESIGN.md` status).
   - **Visual Proof:** 2 concrete details you literally saw in the opened slice (e.g. real background/text colors, headline layout, border style) — proving your Vision pipeline reads the designer's mockups cleanly.

---

## Workflow 2: `init` — Lock 1 Designer Anchor & Create `DESIGN.md`

Run this at the start of any new website/app project (just like `impeccable init`):

1. **Understand the brief:** Check existing files (`README.md`, `package.json`, existing pages) and the user's request (domain/niche, target audience, light/dark preference, key pages/modals). If completely unspecified, ask at most 2 crisp questions.
2. **Search our designer's vault (lightweight text first):**
   ```bash
   {{CLI_CMD}} search "<niche and mood keywords>"
   # and/or view full compact directory:
   {{CLI_CMD}} list
   ```
3. **Pick 1 Primary Anchor Project (The 80/20 One-Wave Rule):**
   - Prefer `is_gold_standard: true` and `dna_status: "indexed"` when they fit the brief.
   - If the user wants to choose direction and 2–3 great anchors fit, present those 2–3 options briefly (name, archetype, polarity, palette, why it fits) and ask them to pick 1. Otherwise pick the single strongest Anchor and announce it.
4. **Load full Design DNA & visually study the Anchor's actual pixels:**
   ```bash
   {{CLI_CMD}} dna <anchor-slug>
   {{CLI_CMD}} slices <anchor-slug> --limit 5
   ```
   - **MANDATORY:** Open **at least 3–5 returned `image_path` WebP files** directly with your native image-reading tool!
   - Study the actual pixels carefully: headline-to-body scale contrast, vertical section spacing, hairline borders vs cards, corner radii, image framing, color restraint (80/15/5), and how density feels across the viewport.
5. **Write `DESIGN.md` in the project root** following `references/design-md-template.md`:
   - Must include `Anchor-Slug: <anchor-slug>` and the exact `image_path` list of the studied Anchor slices so future turns and `critique` can re-open them instantly.
   - Lock exact `:root` CSS tokens (canvas, surface, border, ink primary/secondary, accent, typography scale, radii, container width, section spacing) adapted cleanly to the client's niche while preserving 100% of the Anchor's grammar and restraint.
   - Document concrete `Signature Moves` to carry over and `Forbidden Anti-Patterns` (AI slop bans).

---

## Workflow 3: `build` — Designing & Building on One Wave

1. **Check `DESIGN.md`:**
   - If `DESIGN.md` does NOT exist in the project root, **run Workflow 2 (`init`) first!** Never skip locking an Anchor.
   - If `DESIGN.md` exists, read it and visually inspect 2–3 relevant Anchor slices (`image_path` listed in `DESIGN.md`) before coding new sections or pages.
2. **Borrow missing functional patterns strictly as structure (20% Rule):**
   - If the site needs a block not present in your Anchor (e.g., dentistry booking modal, doctor filter, pricing table, multi-step form), run:
     ```bash
     {{CLI_CMD}} components "<modal|pricing|form|catalog|team|faq>" --limit 3
     ```
   - Open the returned `image_path` slice(s) to study **UX layout structure ONLY**, then style it **100% using your `DESIGN.md` tokens** (exact same fonts, colors, hairlines, radii, spacing). Never mix two visual styles!
3. **Implement with `references/anti-ai-slop-checklist.md`:**
   - Define real CSS custom properties (`:root` / `@theme`) matching `DESIGN.md` and use them consistently across every page, card, form, and modal.
   - Use real domain-authentic copy, typography contrast, and restrained purposeful motion matching the Anchor's `motion_language`.
4. **Mandatory Verification Gate:**
   - Run **Workflow 4 (`audit`)** before concluding! Fix every P0/P1 violation until `audit` exits `0`.

---

## Workflow 4: `audit` — Deterministic Anti-AI-Slop & Token Compliance Test

1. Run the deterministic auditor:
   ```bash
   {{CLI_CMD}} audit .
   ```
2. Inspect every `P0`, `P1`, and `P2` finding (missing `DESIGN.md`, missing `Anchor-Slug`, uninvited purple/indigo AI gradients, blur-3xl glow orbs, missing CSS variables, border-radius sprawl, placeholder copy, decorative emojis in headings).
3. Fix **all `P0` and `P1` issues** in code, then re-run `{{CLI_CMD}} audit .` until it passes cleanly with score >= 90/100.

---

## Workflow 5: `critique` — Visual Side-by-Side Review vs Designer Anchor

1. Read `DESIGN.md` and re-open 2–3 of the Anchor's actual WebP slices (`image_path`).
2. Capture a screenshot of the built page (using browser tools if available, or ask the user for a screenshot if headless preview is unavailable).
3. Compare side-by-side and score 1–10 on:
   - **Typography & Hierarchy** (scale contrast, tight heading tracking, clean measure)
   - **Whitespace & Rhythm** (calm editorial pauses, consistent section padding)
   - **Surface & Grid Discipline** (hairlines, radii, alignment, zero card-in-card clutter)
   - **Color Restraint** (80/15/5 tonal discipline, zero uninvited gradients)
   - **One-Wave Coherence** (modals, inner pages, and sections feel designed by the same hand)
4. Immediately fix every dimension scoring below 8/10.

---

## Workflow 6: `index` — Agent-Native Indexing of New Mockups (\$0 Extra API Cost)

When the user uploads new designer projects into `vault/` and asks to index them:

1. Run:
   ```bash
   {{CLI_CMD}} list --pending
   ```
2. For each pending project `<slug>`:
   - Run `{{CLI_CMD}} slices <slug> --limit 6` (and inspect additional screens if it's a large multi-page site).
   - **Physically open the returned WebP slice images** with your native image-reading tool.
   - Follow `references/dna-schema.md` strictly to write sharp, concrete observations (never generic buzzwords like *"modern clean UI"*).
   - Write a temporary JSON file (e.g. `_tmp_dna.json`) containing `niche`, `mood`, `style_tags`, `polarity`, `design_dna`, and `slice_annotations` (`slice_id`, `section_type`, `components`, `caption`).
   - Run:
     ```bash
     {{CLI_CMD}} save-dna <slug> --file _tmp_dna.json
     ```
   - Delete `_tmp_dna.json`.
3. Summarize the indexed projects & detected aesthetic archetypes, and remind the user they can `git add vault/ && git commit && git push` to share them with the team.
