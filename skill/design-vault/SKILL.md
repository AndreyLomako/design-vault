---
name: design-vault
description: >-
  Human-taste web design skill powered by our designer's GitHub Figma mockup
  library. Use whenever designing, planning, building, or critiquing any
  website, landing page, web app, modal, or UI component so the result matches
  real studio craft and one cohesive visual grammar instead of generic AI slop.
  Supports commands: init, critique, doctor, update, audit, dna.
---

# Design Vault — Human-Taste Web Design Skill

Mockups are pulled directly from GitHub (`https://github.com/AndreyLomako/design-vault.git`, overrideable via `DESIGN_VAULT_REPO`) using the portable helper bundled with this skill: **`scripts/vault.mjs`** (in the same directory as this `SKILL.md`).

> Never rely on hardcoded machine-specific paths or create a `DESIGN.md` file unless the user explicitly asks for one. Always run `node "<this-skill-dir>/scripts/vault.mjs" ...` so the latest mockups sync automatically from GitHub into the user's cache.

## Core Principles

1. **Theme-Agnostic Style Transfer:** Never reject a mockup because of its industry. Pick the best aesthetic & tonal match for the client's brand, then invent domain-specific sections strictly inside that visual grammar.
2. **One Visual Anchor, Not a Clone:** Choose **1 Primary Anchor** to govern the entire site's visual grammar (grid, Hero proportions, typography scale, surfaces, radii, borders, whitespace, motion pace). Avoid cookie-cutter cloning across projects: pick **2–3 Signature Moves** from its `dna.md` that naturally fit the client's niche (don't blindly paste all 5), and adapt accent color or warmth to the client's brand while keeping the Anchor's polarity and 80/15/5 contrast balance.
3. **Visual Fidelity Over Formal Linters:** The only real proof of design quality is inspecting rendered screenshots (desktop + mobile) side-by-side against the Anchor's mockup slices.

---

## Command Router

- **`doctor`** (*"проверь скилл"*, *"тест базы"*): Run `node "<skill-dir>/scripts/vault.mjs" doctor .`, list available projects from GitHub, open **1 real mockup image** with your native image-reading tool, and report 2 concrete visual details you saw.
- **`update`** (*"обнови макеты"*): Run `node "<skill-dir>/scripts/vault.mjs" update` to force-pull the latest mockups from GitHub.
- **`critique`** (*"сравни с макетом"*): Render the current site (desktop ~1440px + mobile ~390px), open the Anchor's slices (`/* design-vault: <anchor> */` in CSS), run the **5-Axis Visual Critique** below, and fix any drift.
- **`audit`** (*"тех-линтер"*): Optional quick CSS/HTML sanity check via `node "<skill-dir>/scripts/vault.mjs" audit .` (catches slop gradients, mixed radii, placeholders, stray shadows — never replaces visual critique).
- **`dna <project>`** (*"заполни dna"*): For vault maintainers — inspect 4–6 slices of `<project>`, fill `references/<project>/dna.md` (including `Polarity`, `Archetype`, `Geometry`, `Density`, `Tags`, `Best-For`, and `Motion & Interactions`), and run `npm run sync`.
- **`init`** or **any design/build request** (*"Сделай сайт для..."*): Follow the **3-Step Workflow** below.

---

## The 3-Step Workflow

### Step 1 — Sync from GitHub, Triage Candidates & Study Real Pixels
1. **Scan the entire vault (never blindly pick the first item):**
   ```bash
   node "<skill-dir>/scripts/vault.mjs" list --shuffle
   ```
   *(Optional filters: `--polarity light|dark|mixed`, `--archetype <str>`, `--query "<keywords>"`, `--exclude <used-id>`.)*
   Inspect **all** returned projects using `archetype_groups`, `polarity`, `archetype`, `geometry`, `density`, `tags`, `best_for`, and `notes`.
2. **Shortlist 2–3 diverse candidates & visually compare their Heroes:**
   - If the user **explicitly named** a project (e.g. `hasstings`, `sia-dent`), skip triage and go directly to Step 1.4 with that Anchor.
   - Otherwise pick **up to 3 distinct candidates** across the full list (prefer different `archetype` / `geometry` directions when the prompt is broad) and fetch their local Hero previews:
     ```bash
     node "<skill-dir>/scripts/vault.mjs" preview <id1> <id2> <id3>
     ```
   - Open every shortlisted candidate's `preview_image` with your native image-reading tool (`read_file` / `Read` / `view_image`) so selection is based on real pixels, not text alone.
3. **Lock 1 Anchor — or ask the user when the brief is vague:**
   - **Clear brief** (niche + visual tone/polarity/geometry cues): pick the **1 strongest Primary Anchor** from the shortlist and briefly note in 1 line why it beat the other candidates.
   - **Vague/open brief** (e.g. *"сделай современный лендинг"* with no stylistic cues) **OR `/design-vault init`**: do **not** guess blindly or create `DESIGN.md`. Present the **2–3 shortlisted candidates** concisely in chat (project id, archetype/polarity, visual vibe + short palette/moves/sections plan for your top pick) and wait for the user to choose or approve before coding.
4. **Study the Locked Anchor's full passport & pixels:**
   ```bash
   node "<skill-dir>/scripts/vault.mjs" show <anchor>
   ```
   - Read `dna_file` first for exact palette ratios, typography scale, surface/radius grammar, signature moves, and **Motion & Interactions**.
   - **Physically open and study real mockup images** (`read_file` / `Read` / `view_image`):
     - **Mandatory Hero & Header:** `desktop_images[0]` (if not already opened in Step 1.2 — study exact framing, nav levels, heading scale, CTA weight, whitespace).
     - **2–3 inner desktop slices** from `desktop_images` (cards, grids, lists, forms/modals, footer).
     - **Mandatory Mobile:** **1–2 slices** from `mobile_images` (header/menu behavior, vertical density, typography scaling).

### Step 2 — Build Directly on Locked Visual Grammar
1. Define tokens directly in the project's `:root` CSS with a 1-line Anchor marker:
   ```css
   /* design-vault: <anchor> */
   ```
2. **Keep Visual Grammar Strict (zero drift):**
   - **Hero & Header:** Transfer the Anchor's compositional logic, density, and framing instead of inventing a generic default AI hero.
   - **Surfaces, Lines & Radii:** Match the Anchor's exact corner geometry (`0–2px` sharp hairlines vs notched bento vs `45°` chamfers), stick to **1–2 radii** site-wide (including inputs/modals), and respect flat/no-shadow rules if specified in `dna.md`.
   - **Typography & Rhythm:** Preserve the Anchor's display-to-body ratio, weights, tight heading tracking (`-0.02em` to `-0.04em`), generous section breathing room, and varied section layouts (never stack repetitive identical 3-column icon-card rows).
   - **Mobile & Motion:** Follow the Anchor's `mobile_images` structure at 390px and implement transitions/micro-interactions strictly matching its `Motion & Interactions` profile in `dna.md`.
3. **Hard Anti-Slop Guardrails:**
   - Neutral canvas + crisp ink carry 80–85% of the UI; accent is reserved for primary CTAs and key signals.
   - Never add uninvited purple/indigo/neon gradients, glowing `blur-3xl` orbs, nested cards-inside-cards, decorative emojis (`🚀✨🔥`) in headings/buttons, or placeholder copy (`Lorem ipsum`, hollow buzzwords).

### Step 3 — 5-Axis Visual Critique (Mandatory Before Delivery)
Whenever browser/screenshot tools are available, render the finished site at **desktop (~1440px)** and **mobile (~390px)** and compare side-by-side against the Anchor images opened in Step 1:
1. **Hero & Header:** Does the first screen match the Anchor's proportions, visual weight, and navigation discipline?
2. **Typography & Contrast:** Do H1/H2/body contrast, tracking, case, and air match the mockup?
3. **Surfaces, Borders & Radii:** Exact corner grammar, hairline/card fidelity, zero unintended shadows?
4. **Section Rhythm & Restraint:** Varied editorial flow with 2–3 well-integrated Anchor moves (not generic cards and not a mechanical clone)?
5. **Mobile (390px):** Does mobile layout, menu, and spacing match the Anchor's `mobile_images`?

**Fix any visible drift before handing off to the user.** Optionally run `node "<skill-dir>/scripts/vault.mjs" audit .` for a fast technical CSS/HTML sanity check.
