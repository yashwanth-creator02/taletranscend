# Transcendental Glass Surfaces — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** In the transcendental theme every surface is a see-through pane with a defined edge, the atmosphere is visible through it, and text keeps its measured contrast.

**Architecture:** Two transcendental token values stop being opaque, which turns the bulk of the app transparent in one place; the floating surfaces that consume them bare then get the shared `.glass-strong` treatment (blur plus strong border) plus a new `.glass-well` level for long-form prose; the field behind them is raised just enough to be seen through a pane. A lint rule with a shrinking allowlist holds the result.

**Tech Stack:** Hand-written CSS over CSS custom properties, Vite, Tailwind only for utilities that bridge to tokens (`@theme inline` in `base.css`), Vitest, Playwright with the Firebase emulators, `scripts/lint-tokens.mjs`.

**Spec:** `docs/superpowers/specs/2026-12-12-transcendental-glass-surfaces-design.md`

## Global Constraints

- Transcendental theme only. `[data-app-theme='light']` and `[data-app-theme='dark']` blocks are not edited, and dark/light must measure identically to before.
- `reader.css`, `login.css`, `print.css` are out of scope entirely.
- No raw colour, spacing, radius or font literal: `npm run lint:tokens` must stay at 0 violations.
- Token values fixed by the spec: `--bg-elevated: rgb(var(--light-rgb) / var(--a-03))`, `--bg-overlay: rgb(var(--light-rgb) / var(--a-04))`, `.glass-well` fill `rgb(var(--bg-base-rgb) / 0.72)`.
- `--bg-base` stays opaque (page floor + the atmosphere's own last layer).
- Never add `backdrop-filter` to an element already inside a blurred pane; never animate it; keep existing `transform: translateZ(0)` promotions.
- Body text 4.5:1, large text 3:1, measured rendered. Touch targets, focus rings and the 44px `.btn` contract unchanged.
- No new dependencies.

## Review Focus

1. **Long prose over a bright nebula region** — chapter body and comment text must stay comfortably readable where the indigo glow is strongest; a pane whose only defence is 2% tint would fail here.
2. **A modal over dense content** — the shelf grid and chapter lists behind a dialog must not bleed through as legible ghost text.
3. **Muted and disabled text on glass** — the faintest text tokens (`--text-muted`, `--text-disabled`) are the first to fall below AA once a backdrop stops being near-black.
4. **Panes nested in panes** — an input inside a settings card inside the page: two tints stack, and the builder must not stack two blurs with them.
5. **Scroll performance with many blurs** — the library grid and settings page after the sweep must not stutter; blur count is budgeted, not unbounded.

---

### Task 1: Translucent fills, and the guard that keeps them

**Files:**

- Modify: `src/assets/css/tokens.css` (transcendental block, `--bg-elevated` and `--bg-overlay`)
- Modify: `scripts/lint-tokens.mjs` (two new rules)
- Test: the lint itself

**Interfaces:**

- Produces: transcendental `--bg-elevated` = `rgb(var(--light-rgb) / var(--a-03))`, `--bg-overlay` = `rgb(var(--light-rgb) / var(--a-04))`; lint rules `opaque surface fill` and `transcendental surface token is opaque`.

- [ ] **Step 1: Write the failing rule — opaque surface fill**

In `scripts/lint-tokens.mjs`, after the font-family block, add a rule that walks `src/assets/css/**/*.css` and reports any declaration whose value is exactly one of `var(--bg-base)`, `var(--grey-950)`, `var(--grey-900)`, `var(--grey-850)`, `var(--surface-veil)` on a `background`/`background-color` property. Exempt: `reader.css`, `login.css`, `print.css`; a selector starting `body` or `html`; `.skip-link`, `.dev-badge`; and any declaration whose enclosing selector contains `data-app-theme='light'` or `data-app-theme='dark'`. Determine the enclosing selector by walking upward to the nearest line ending in `{` or `,` — the same shape as the existing `DECLARATION` scan.

Carry the violations the rule finds now as `OPAQUE_FILL_EXEMPT`, a Set of `file:selector` strings, so each later task deletes its own entries. The rule fails if an exempt entry no longer matches a real declaration, so the list cannot rot.

```js
// Expected shape, not final wording
violations.push({ rel, line, what: 'opaque surface fill', text: value });
```

- [ ] **Step 2: Write the second rule — transcendental tokens must stay translucent**

Inside the transcendental block, `--bg-elevated`, `--bg-overlay` and `--surface-1..4` must not resolve to a hex value, `var(--grey-*)` or `var(--bg-base)`. Report them as `transcendental surface token is opaque`.

- [ ] **Step 3: Run the lint and watch it fail**

Run: `npm run lint:tokens`
Expected: FAIL. The new rule lists the transcendental declarations the sweep has not reached yet — `.footer-theme-control__box.active` and `.settings-modal-card` in `components.css`, `.command-panel` and `.nav-notifications-popover` in `nav.css`, ten in `settings.css`, `.grimoire-cover-frame` in `contribution.css` — and the second rule names `--bg-elevated` and `--bg-overlay`.

- [ ] **Step 4: Make the second rule pass**

In `tokens.css`, transcendental block only, replace the two aliases:

```css
--bg-elevated: rgb(var(--light-rgb) / var(--a-03));
--bg-overlay: rgb(var(--light-rgb) / var(--a-04));
```

Leave `--grey-900`/`--grey-850` defined — the light and dark blocks and `--bg-base` consumers still need them.

- [ ] **Step 5: Run the lint again**

Run: `npm run lint:tokens`
Expected: FAIL, listing only the `opaque surface fill` exemptions from Step 1 and nothing under the second rule.

- [ ] **Step 6: Commit**

```bash
git add src/assets/css/tokens.css scripts/lint-tokens.mjs
git commit -m "feat(theme): transcendental fills become translucent, with a lint guard"
```

---

### Task 2: Floating surfaces get the strong pane

**Files:**

- Modify: `src/assets/css/nav.css` (`.command-panel`, `.nav-notifications-popover`, transcendental `.dropdown` if it consumes `--bg-overlay`), `src/assets/css/components.css` (`.settings-modal-card`, `.footer-theme-control__box.active`, `.toast`, tooltips, `.modal-*` if present)
- Modify: `src/assets/css/pages/shelf.css` (`#sort-panel`) only if it floats over content

**Interfaces:**

- Consumes: Task 1's translucent `--bg-overlay`.
- Produces: those selectors carry `border: 1px solid var(--border-strong)`, `backdrop-filter: blur(var(--blur-xl))` with `-webkit-` prefix, and keep their existing `box-shadow`. Their `OPAQUE_FILL_EXEMPT` entries are deleted.

- [ ] **Step 1: Inventory what each selector consumes today**

Run: `git grep -n "command-panel\|nav-notifications-popover\|settings-modal-card\|sort-panel" -- src/assets/css`
Expected: the rule blocks you are about to edit, and whether each already has a `backdrop-filter`.

- [ ] **Step 2: Give each floating selector the strong pane**

Fill stays `var(--bg-overlay)`; add the strong border and the blur. If a selector already has `backdrop-filter`, change its radius to `var(--blur-xl)` rather than adding a second declaration.

- [ ] **Step 3: Delete their exemptions**

Remove the matching `OPAQUE_FILL_EXEMPT` entries in `scripts/lint-tokens.mjs`.

- [ ] **Step 4: Run the lint**

Run: `npm run lint:tokens`
Expected: PASS for everything except the settings and contribution exemptions still pending, and no "exempt entry no longer matches" error.

- [ ] **Step 5: Inspect rendered**

With the dev server running (`npm run dev`), on `library.html` open the notification popover and the command palette, and on `settings.html` open any modal. Each must show the page faintly through the panel, a 1px light border, and no legible ghost text behind the panel's own text.

- [ ] **Step 6: Commit**

```bash
git add src/assets/css/nav.css src/assets/css/components.css scripts/lint-tokens.mjs
git commit -m "feat(theme): floating surfaces are strong glass panes"
```

---

### Task 3: The settings page

**Files:**

- Modify: `src/assets/css/pages/settings.css` (ten transcendental declarations)

**Interfaces:**

- Consumes: Task 1's tokens, Task 2's floating-pane rules.
- Produces: settings cards, inputs, textareas, chips, theme cards and the modal card as panes; prose blocks (if any) as `.glass-well`; all ten `OPAQUE_FILL_EXEMPT` entries for `settings.css` deleted.

- [ ] **Step 1: Classify each of the ten**

`.settings-modal-card` (both transcendental declarations) → strong pane (Task 2's treatment). `.settings-card`, `.app-theme-card`, `.theme-option-card`, `.settings-font-chip`, `.settings-avatar-preview`, `.settings-account-google`, `.settings-search-wrapper` → tint plus `1px solid var(--border)`. `.settings-input`, `.settings-textarea` → tint plus border; keep their existing focus rule untouched.

- [ ] **Step 2: Apply the fills**

Fill is `var(--surface-gradient)` for cards and `var(--surface-2)` for inputs and chips. A selector nested inside a plain card takes the quieter tint and no blur.

- [ ] **Step 3: Delete the exemptions and run the lint**

Run: `npm run lint:tokens`
Expected: PASS with only the contribution exemption remaining.

- [ ] **Step 4: Measure the settings page**

Run: `npm run audit:contrast -- --theme transcendental` (dev server running)
Expected: the settings page reports 0 failures.

- [ ] **Step 5: Inspect rendered at 1112px and at a phone width**

Every card shows the field through it, inputs are distinguishable from their card, and no label or helper text loses contrast against the tint.

- [ ] **Step 6: Commit**

```bash
git add src/assets/css/pages/settings.css scripts/lint-tokens.mjs
git commit -m "feat(theme): settings surfaces become glass panes"
```

---

### Task 4: Contribution page, and the last exemptions

**Files:**

- Modify: `src/assets/css/pages/contribution.css` (`.grimoire-cover-frame`; `.editor-layout` is a page floor and stays exempt)

- [ ] **Step 1: Convert the cover frame**

`.grimoire-cover-frame` takes `var(--surface-gradient-strong)`, `1px solid var(--border-strong)` and `blur(var(--blur-lg))`.

- [ ] **Step 2: Empty the exemption list and run the lint**

Run: `npm run lint:tokens`
Expected: PASS with `OPAQUE_FILL_EXEMPT` now only holding `body`/`html` floors, `.skip-link` and `.dev-badge`, each with a one-line reason comment.

- [ ] **Step 3: Add the ratchet note**

In `scripts/lint-tokens.mjs`, above the set, state that the set may only shrink: an entry that stops matching fails the lint.

- [ ] **Step 4: Commit**

```bash
git add src/assets/css/pages/contribution.css scripts/lint-tokens.mjs
git commit -m "feat(theme): contribution cover becomes glass, exemption list emptied"
```

---

### Task 5: The reading well

**Files:**

- Modify: `src/assets/css/components.css` (new `.glass-well` next to `.glass`/`.glass-strong`)
- Modify: the prose surfaces: tale chapter body, comment body and comment form in `src/assets/css/pages/tale.css`, `src/assets/css/pages/tale-cards.css` comment rules, and any settings prose block found in Task 3

**Interfaces:**

- Produces: `.glass-well` — `background: rgb(var(--bg-base-rgb) / 0.72)`, `border: 1px solid var(--border)`, `border-radius: var(--radius-lg)`, `--shadow-inset-hairline`, **no** `backdrop-filter`.

- [ ] **Step 1: Add the level**

Add `.glass-well` to `components.css` beside the existing pane classes, with a comment stating what makes it different: a well is opaque enough to carry paragraphs, and it never blurs because it sits inside a pane that already does.

- [ ] **Step 2: Apply it to long-form prose only**

Chapter body, comment bodies, and the comment composer. Not titles, not metadata rows, not chrome.

- [ ] **Step 3: Measure prose**

Run: `npm run audit:contrast -- --theme transcendental`
Expected: 0 failures; if the chapter body or comment text reports one, raise the well to `0.8` and re-run, never lower the text token.

- [ ] **Step 4: Commit**

```bash
git add src/assets/css/components.css src/assets/css/pages/tale.css src/assets/css/pages/tale-cards.css
git commit -m "feat(theme): add a reading well for long-form prose"
```

---

### Task 6: Field presence, measured

**Files:**

- Modify: `src/assets/css/base.css` (`.atmosphere-base` gradients, `.ambient-orb` opacity)

**Interfaces:**

- Consumes: nothing. Produces: transcendental glows at `--a-05` / `--a-04` / `--a-03`, `.ambient-orb` opacity `0.18`.

- [ ] **Step 1: Raise the glows one rung**

In `.atmosphere-base`, transcendental values: indigo `--a-04 → --a-05`, violet `--a-03 → --a-04`, amber `--a-02 → --a-03`. `.ambient-orb` opacity `0.15 → 0.18`.

- [ ] **Step 2: Prove a pane shows it**

In the browser, sample the pane's rendered colour and the field behind it (screenshot pixel read or `elementFromPoint` plus a computed-style read), on `library.html` and `settings.html`.
Expected: the pane reads as a tint of the field, and the nebula is discernible through the pane, not only beside it.

- [ ] **Step 3: Re-measure contrast, all three themes**

Run: `npm run audit:contrast -- --theme transcendental`, then `--theme light`, then `--theme dark`.
Expected: 0 failures on all three. If transcendental regresses, step the glows back one rung and record the value that ships.

- [ ] **Step 4: Commit**

```bash
git add src/assets/css/base.css
git commit -m "feat(theme): raise the transcendental field so panes read as glass"
```

---

### Task 7: Verification and the record

**Files:**

- Modify: `ARCHITECTURE.md`, `docs/DESIGN_AUDIT.md` (new §13.6), `docs/FILE_INVENTORY.md` if files were added

- [ ] **Step 1: Run the full gate**

```bash
npm run lint:tokens
npm run audit:contrast -- --theme transcendental
npm run audit:contrast -- --theme light
npm run audit:contrast -- --theme dark
npx vitest run
```

Expected: lint 0, all three theme audits 0 failures, suite green.

- [ ] **Step 2: Run the populated contrast spec**

```bash
npx firebase emulators:exec --only firestore,auth --project demo-taletranscend `
  "node e2e/seed-emulator.mjs && npm run e2e -- e2e/specs/contrast.spec.js --project=chromium"
```

Expected: the spec runs (not skips) and reports 0 failures on cards, comments and chapter bodies.

- [ ] **Step 3: Capture the evidence**

Screenshots of `index`, `library`, `settings`, `shelf`, `profile`, `tale`, `contribution` at 1112px; sample the pane-versus-field colour delta per page; count `backdrop-filter` declarations across the transcendental-reachable stylesheets and confirm the count did not grow beyond the floating-surface pass.

- [ ] **Step 4: Write it down**

`ARCHITECTURE.md`: the pane vocabulary and the rule that a page does not paint its own. `docs/DESIGN_AUDIT.md` §13.6: what changed, the measured deltas, and the one place the design was traded down for contrast if that happened. `docs/FILE_INVENTORY.md`: the spec and plan paths.

- [ ] **Step 5: Commit and push**

```bash
git add ARCHITECTURE.md docs
git commit -m "docs(theme): record the glass surface contract and its measurements"
git push -u origin <branch>
```
