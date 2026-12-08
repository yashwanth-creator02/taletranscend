# Design Audit Remediation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the five remediation phases still open in `docs/DESIGN_AUDIT.md` and make populated-page contrast measurable, so the UI is consistent and AA-verified in every theme and every page state.

**Architecture:** All work lands on the existing `audit/design-consistency` branch, one commit per task, in ascending order of what it unblocks. Each visual claim is gated by a repeatable check (`npm run audit:contrast`, `npm run audit:targets`, a bespoke assertion, or a screenshot baseline) rather than by eye, because this codebase already proved that unverified colour claims drift.

**Tech Stack:** Vanilla ES2022 modules, Vite 7 multi-page build, Tailwind v4 with an `@theme inline` token bridge, custom-property design tokens in `src/assets/css/tokens.css`, Vitest, Playwright, Firebase emulators (auth + firestore) already wired through `src/firebase/emulators.js`.

**Spec:** `docs/DESIGN_AUDIT.md` (read §13 first; §13.1 and §13.2 record what is already done).

## Global Constraints

- Colour comes only from `src/assets/css/tokens.css` through the `@theme inline` bridge in `base.css`. No raw hex, `rgb()`, or `hsl()` literal in any page or component stylesheet, and no stock Tailwind palette utility in markup. `npm run lint:tokens` must pass.
- Never re-declare a shared token name inside a page stylesheet. If a page needs a value the scale lacks, add the step to `tokens.css`.
- `base.css` keeps `@source '../../**/*.{js,ts,html}';`. Removing it silently drops every utility class written under `src/pages/**`, `src/ui/**` and `src/services/**` from the build.
- Touch targets stay at the declared floors: 44px `.btn`, 36px `.btn-sm`, 24px inline links. No new `min-height` override.
- Every task ends with `npm run verify` green (format, lint, tokens, types, tests) before its commit.
- Commits follow Conventional Commits, no emoji. Merging this branch into `main` needs explicit user permission.
- Inspect visual changes through Playwright at the three configured device projects (`chromium`, `Mobile Chrome`, `Mobile Safari`), not at one width.
- Stop the dev server when a task's verification finishes. `.dev-port` names the port; never hardcode 5173 in a committed file.

## State at plan time (verified 2026-12-09, not copied from the audit)

The audit text is older than the code in four places. Trust these facts over §5, §7, §8 and the phase table where they conflict:

- Every page in `src/views/*.html` already has exactly one `<h1>`. Phase 4's "add an `h1` to contribution" is done; what remains is that each page styles its own h1 under a bespoke class (`home-hero__title`, `settings-page-title`, `error-code-title`, …) with no shared scale.
- `.atmosphere-base` has two definitions, not four: `base.css:435` and an override at `pages/login.css:247`. There are nine call sites in markup.
- `--nav-height` is declared once, in `tokens.css:807`. There is no per-page height override to remove. The nav problem is absence, not height.
- The site nav is injected by `initNav()` from `src/ui/components/nav/nav.js`. It runs on home, library and toc only. `profile`, `shelf` and `contribution` import `nav.css` and never call it; `tale` imports neither. Reader opts out deliberately (`src/pages/reader/reader.js:13`) — keep it that way.
- Emulator-based e2e already exists: `e2e/seed-emulator.mjs`, `e2e/seed-emulator.mjs`-driven specs, and `webServer` in `playwright.config.js`. Populated-state contrast can reuse it instead of needing a real sign-in.

---

## Review Focus

1. **Nav injected after first paint on four newly-navigated pages.** A layout shift and a Tab-order change the audit never measured, because no nav existed to measure. A user who tabs from the address bar expects the skip link first, not an injected header.
2. **`reader.html` must keep no site nav.** Its entry point documents the opt-out. "Consistency" must not overrule an intentional immersive surface.
3. **Light theme is the one that breaks.** Every moved or new colour needs re-derivation in all three themes and a run of `npm run audit:contrast -- --theme light`, not just the default.
4. **Markup rendered by JS.** Tale cards, comment lists and the dock are built in `src/pages/**/*.js`. Tailwind only generates classes it can see in scanned sources, so a class assembled from string fragments at runtime produces no rule.
5. **Seeded data must not reach production.** The emulator connect is opt-in in `src/firebase/emulators.js`; any new automation must keep it behind that flag and must not run against a real `PROJECT_ID`.

---

### Task 1: Give the four orphan pages the site nav

**Files:**

- Modify: `src/pages/profile/profile.js` (imports `@css/nav.css` at line 6, never calls `initNav`)
- Modify: `src/pages/shelf/shelf.js` (imports `@css/nav.css` at line 8, never calls `initNav`)
- Modify: `src/pages/contribution/contribution.js` (imports `@css/nav.css` at line 6)
- Modify: `src/pages/tale/tale.js` (imports neither `nav.css` nor `nav.js`)
- Test: the `__tests__` module beside each entry (`src/pages/home/__tests__/home.test.js:7` is the pattern: `vi.mock('@ui/components/nav/nav.js', () => ({ initNav: vi.fn(), ... }))`)
- Test: `e2e/specs/nav-presence.spec.js` (create)

**Interfaces:**

- Consumes: `initNav()` from `src/ui/components/nav/nav.js` — idempotent, injects the header and the mobile dock into `body`.
- Produces: nothing later tasks import.

- [ ] **Step 1: Confirm each page's real entry file**

Read the module `<script>` in `src/views/profile.html`, `shelf.html`, `contribution.html` and `tale.html`. `shelf/index.js` is a barrel; the entry is whichever file the view loads. Write the four confirmed paths into the commit message.

- [ ] **Step 2: Write the failing test**

In each page's existing test module add one assertion, in the shape that module already uses for its other init calls:

```js
it('mounts the site nav', async () => {
  await import('../profile.js'); // the entry confirmed in step 1
  expect(initNav).toHaveBeenCalledTimes(1);
});
```

- [ ] **Step 3: Run it and watch it fail**

Run: `npx vitest run src/pages/profile src/pages/shelf src/pages/contribution src/pages/tale`
Expected: four failures, `initNav` called 0 times.

- [ ] **Step 4: Call `initNav()` beside each page's existing init calls**

Add the import from `@ui/components/nav/nav.js` and a single `initNav();` next to the page's current reveal/auth/icons calls. `tale.js` also needs `import '@css/nav.css';` in its existing `@css` import block. Do not touch `src/pages/reader/*`.

- [ ] **Step 5: Re-run the tests**

Run: `npx vitest run src/pages/profile src/pages/shelf src/pages/contribution src/pages/tale`
Expected: PASS.

- [ ] **Step 6: Run the touch-target audit**

Run: `npm run audit:targets` with the dev server up.
Expected: `0 failures`. The injected header and dock add focusables; none may fall under its floor. Any failure is a real nav bug — fix it in `nav.css`, not by loosening the audit.

- [ ] **Step 7: Add the cross-page e2e guard**

Create `e2e/specs/nav-presence.spec.js`: for each of `index, library, shelf, toc, tale, profile, contribution`, load the page and assert the element `nav.js` actually writes is visible (read the injected markup in `src/ui/components/nav/nav.js`; use the real attribute or class, do not invent a selector). Assert `reader.html` has none of it. On one of the four new pages, also assert that the first Tab press lands in the injected nav (skip link first) — that is review focus 1's contract.

Run: `npm run e2e -- e2e/specs/nav-presence.spec.js`
Expected: 8 passes.

- [ ] **Step 8: Verify and commit**

Run: `npm run verify`
Expected: all green.

```bash
git add src/pages/profile src/pages/shelf src/pages/contribution src/pages/tale e2e/specs/nav-presence.spec.js
git commit -m "feat(nav): mount the site nav on profile, shelf, contribution and tale"
```

---

### Task 2: Measure populated pages against AA

**Files:**

- Create: `scripts/lib/contrast.mjs` — the measurement function, extracted unchanged from `scripts/audit-contrast.mjs`
- Modify: `scripts/audit-contrast.mjs` — import from the new module, keep behaviour and flags identical
- Create: `e2e/specs/contrast.spec.js`
- Modify: `e2e/seed-emulator.mjs` only if a populated surface needs a user-scoped document (bookmarks, drafts) that the browser's anonymous uid can own — seed it after the page loads, from the spec, using the uid the page reports

**Interfaces:**

- Produces: `measureContrast(tab) -> Promise<Array<{ selector, text, fg, bg, ratio, required }>>` in `scripts/lib/contrast.mjs`, with failures being entries where `ratio < required`.
- Consumes: the e2e `webServer` and emulator harness already in `playwright.config.js`.

- [ ] **Step 1: Extract the measurement function**

Move the DOM walk, colour resolution and ratio maths out of `scripts/audit-contrast.mjs` into `scripts/lib/contrast.mjs` with no behaviour change. Run `npm run audit:contrast` before and after the move against the same theme and confirm the same failure and pass counts.

- [ ] **Step 2: Write the failing spec**

`e2e/specs/contrast.spec.js`: for each page × each of `light`, `dark`, `transcendental`, set the theme through the same storage key the harness already writes (`tt_app_theme`, `scripts/audit-contrast.mjs:146`), load the page against the seeded emulator, wait for the populated state (a card, a row or a comment list — assert the container is non-empty before measuring), then assert every measured node meets its ratio.

```js
expect(failures).toEqual([]);
```

The spec must refuse to run against a real project: if `process.env.GCLOUD_PROJECT` is not a `demo-*` id (the guard `e2e/seed-emulator.mjs:7` already uses), skip with a message rather than measuring whatever production answers.

- [ ] **Step 3: Run it and record what it finds**

Run: `npm run e2e -- e2e/specs/contrast.spec.js`
Expected: FAIL, with a list of populated-state failures the static script could never see. Copy that list into the commit message.

- [ ] **Step 4: Fix each failure at the cause**

Token re-derivation in `tokens.css` when the pair is used app-wide; a call-site move to an existing token (`--text-muted`, `--accent-tint`) when only one component is wrong. Follow the §13.2 pattern. Re-run step 3 after each group of fixes.

- [ ] **Step 5: Confirm the static run is unchanged**

Run: `npm run audit:contrast -- --theme light` (and `dark`, `transcendental`)
Expected: `0 failures` each, same counts as before the extraction.

- [ ] **Step 6: Verify and commit**

Run: `npm run verify`

```bash
git add scripts/lib/contrast.mjs scripts/audit-contrast.mjs e2e/specs/contrast.spec.js
git commit -m "test(a11y): measure populated pages against AA through the emulator harness"
```

---

### Task 3: One h1 scale and a clean document outline

**Files:**

- Modify: `src/assets/css/components.css` — add the single `.page-title` component class
- Modify: every page stylesheet that sizes an h1 (`pages/home.css`, `pages/settings.css`, `pages/profile.css`, `pages/shelf.css`, `pages/library.css`, `pages/toc.css`, `pages/tale.css`, `pages/contribution.css`, `pages/login.css`) — delete the h1 font-size/weight/leading declarations
- Modify: `src/assets/css/components.css:1210` — `.error-code-title` is already shared by all 11 error pages; decide whether it becomes `.page-title` plus a modifier or stays a sibling component class
- Modify: `src/views/*.html` — h1s take `class="page-title"` plus their layout classes
- Test: `e2e/specs/headings.spec.js` (create)

**Interfaces:**

- Produces: `.page-title` in `components.css`, one clamp using the existing type scale; semantically the page's single h1.

- [ ] **Step 1: Write the failing spec**

`e2e/specs/headings.spec.js`: for every page, assert exactly one `<h1>`, no heading level skipped in document order (h1 → h2 → h3, never h1 → h3), and that every h1 resolves to the same computed `font-size` for the same viewport. Read the expected value from `.page-title` so the spec pins consistency, not a number.

- [ ] **Step 2: Run it and record the current spread**

Run: `npm run e2e -- e2e/specs/headings.spec.js`
Expected: FAIL on font-size divergence, and on any skip the spec finds. Note the smallest and largest sizes.

- [ ] **Step 3: Define the scale**

In `components.css`, `.page-title` clamps between the smallest and largest existing page h1 sizes, expressed from the type tokens in `tokens.css` (add a step to the scale if the ladder has no rung for either end).

- [ ] **Step 4: Move every h1 onto it and fix skips**

Replace each page's h1 class with `.page-title` + keep only layout utilities. Fix each reported heading skip by promoting or demoting the heading that jumps — never by deleting an `h2` that carries structure.

- [ ] **Step 5: Re-run the heading spec**

Run: `npm run e2e -- e2e/specs/headings.spec.js`
Expected: PASS.

- [ ] **Step 6: Confirm contrast did not move**

Run: `npm run audit:contrast -- --theme light`
Expected: `0 failures`. A changed h1 size can change a contrast result on a gradient surface; the run is the proof it did not.

- [ ] **Step 7: Verify and commit**

Run: `npm run verify`

```bash
git add src/assets/css src/views e2e/specs/headings.spec.js
git commit -m "refactor(design): one h1 scale and a skip-free document outline"
```

---

### Task 4: Consolidate the ambient field and the tale card

**Files:**

- Modify: `src/assets/css/base.css:435` (the canonical `.atmosphere-base`) and `src/assets/css/pages/login.css:247` (delete the override; add a modifier only if the values genuinely differ)
- Modify: `src/assets/css/pages/tale-cards.css` (the single `.tale-card`), `pages/home.css` (28 card references), `pages/shelf.css` (2)
- Test: screenshot baselines through `chromium`, `Mobile Chrome`, `Mobile Safari`

**Interfaces:**

- Produces: one `.atmosphere-base` and one `.tale-card` (plus documented modifiers) that home, shelf, library and tale all use.

- [ ] **Step 1: Capture the baseline before touching CSS**

On the current commit, generate baselines for home, shelf, library and tale at the three device projects.

Run: `npx playwright test e2e/specs/visual.spec.js --update-snapshots` (create the spec first: one full-page screenshot per page, zero assertions beyond `toHaveScreenshot`).
Expected: baselines written to the configured snapshot directory and committed in this same commit.

- [ ] **Step 2: Diff the ambient copies**

Compare `base.css:435` and `pages/login.css:247` property by property. If identical, delete the login rule. If not, keep the base rule and add `.atmosphere-base--login` carrying only the differing properties.

- [ ] **Step 3: Pick the surviving card**

Read all three implementations and name the one that already handles the states the others do (hover, loading skeleton, empty cover, long titles). That one becomes `.tale-card` in `tale-cards.css`. Where the others have a state it lacks, move that state in.

- [ ] **Step 4: Delete the losers and repoint the markup**

Remove the card rules from `home.css` and `shelf.css`; swap the class names in the markup and in the JS that renders cards (`src/pages/home/*.js`, `src/pages/shelf/ui.js`). Remember review focus 4: every class must exist literally in a scanned source.

- [ ] **Step 5: Compare against the baseline**

Run: `npx playwright test e2e/specs/visual.spec.js`
Expected: PASS at all three projects. A diff means the migration changed rendering — decide per diff whether the change is intended, and if so update the baseline in the same commit with a note in the commit body.

- [ ] **Step 6: Prove the JS-rendered card got a real rule**

Add one assertion to the visual spec: on home, shelf and library, read the computed `border-radius` of the first rendered card and assert it is not the browser default (`0px`). That is the only mechanical proof that the class the JS assembles exists in the generated stylesheet — review focus 4.

- [ ] **Step 7: Confirm the guards still hold**

Run: `npm run lint:tokens` and `npm run audit:contrast -- --theme light`
Expected: both clean.

- [ ] **Step 8: Verify and commit**

Run: `npm run verify`

```bash
git add src/assets/css src/pages e2e/specs/visual.spec.js e2e/specs/__snapshots__
git commit -m "refactor(design): one ambient field and one tale card"
```

---

### Task 5: Migrate spacing and radius literals onto the token layer

**Files:**

- Create: `scripts/migrate-css-literals.mjs` (codemod, dry-run by default)
- Modify: `src/assets/css/tokens.css` (extend the spacing and radius ladders first), every page stylesheet
- Modify: `scripts/lint-tokens.mjs` (new opt-in rules, flipped to default at the end)

**Interfaces:**

- Produces: `--space-*` and `--radius-*` ladder entries covering every value the page stylesheets use; `lint-tokens` rules named `spacing` and `radius`.

- [ ] **Step 1: Regenerate the counts (the audit's are stale)**

Per file, count `padding|margin|gap|inset` declarations with a literal value and `border-radius` literals. Sort descending. This ordered list is the migration queue; do not trust §4's percentages.

- [ ] **Step 2: Write the failing lint rule**

Add the `spacing` and `radius` rules to `scripts/lint-tokens.mjs`, opt-in behind `--rules=spacing,radius`. Run `npm run lint:tokens -- --rules=spacing,radius`.
Expected: FAIL with the full literal list.

- [ ] **Step 3: Grow the ladders to the observed values**

Every literal value that appears in three or more places gets a ladder entry in `tokens.css`. Values used once keep no token — one-offs stay literals and the lint rule allows them through an explicit count threshold.

- [ ] **Step 4: Run the codemod, largest file first**

`node scripts/migrate-css-literals.mjs --file src/assets/css/pages/settings.css` (dry run), inspect the proposed diff, then `--write`. One file per commit-sized unit: `settings.css` (98 KB) → `reader.css` → `profile.css` → `nav.css` → `components.css` → the rest.

- [ ] **Step 5: Guard each file after migration**

Run: `npm run lint:tokens -- --rules=spacing,radius`
Expected: FAIL only on files not yet migrated.
Run: `npx playwright test e2e/specs/visual.spec.js`
Expected: PASS against the Task 4 baselines. A spacing codemod that shifts layout is visible here.

- [ ] **Step 6: Flip the rules to default**

Make `spacing` and `radius` run under plain `npm run lint:tokens`, and add the command to `npm run verify`.

- [ ] **Step 7: Verify and commit**

Run: `npm run verify`

```bash
git add scripts src/assets/css package.json
git commit -m "refactor(css): migrate spacing and radius literals onto the token ladders"
```

---

### Task 6: Dedupe fonts and cut CSS weight

**Files:**

- Modify: `src/assets/css/pages/settings.css` (35 `font-family` declarations) and the other stylesheets with ad-hoc stacks
- Modify: `src/views/*.html` (the repeated font `<link>` tags — read the note at `src/views/profile.html:37` first; it records an earlier attempt and why)

**Interfaces:**

- Consumes: `--font-display`, `--font-body`, `--font-mono` already declared in `tokens.css`.

- [ ] **Step 1: Measure before**

Run: `npm run build`, record total `dist/assets/*.css` bytes and the largest chunk. Note how many distinct font-family stacks appear across the stylesheets.

- [ ] **Step 2: Replace ad-hoc stacks with the tokens**

Every `font-family` declaration in a page stylesheet becomes `var(--font-display)`, `var(--font-body)` or `var(--font-mono)`. A stack that cannot be expressed by one of the three is either a missing token (add it) or a mistake (delete it).

- [ ] **Step 3: Fix the font loading**

Keep one `<link>` per page — MPA navigation cannot share a cached stylesheet across full page loads, which is why the tags repeat. Confirm every page requests the same URL so the HTTP cache serves it, and preconnect once per document. Do not add a self-hosting migration to this task.

- [ ] **Step 4: Measure after**

Run: `npm run build` again. Record both numbers, and which files shrank or grew, in `docs/DESIGN_AUDIT.md` §13 as a new subsection.

- [ ] **Step 5: Verify and commit**

Run: `npm run verify` and `npm run audit:contrast -- --theme light`

```bash
git add src/assets/css src/views docs/DESIGN_AUDIT.md
git commit -m "refactor(css): derive font families from tokens and trim the stylesheets"
```

---

## Execution order and cost

| Task | Fixes                                          | Effort | Depends on       |
| ---- | ---------------------------------------------- | ------ | ---------------- |
| 1    | Pages with no navigation (phase 5)             | 1 d    | —                |
| 2    | Populated states unmeasured (audit constraint) | 1–2 d  | —                |
| 3    | Competing h1 scales, heading skips (phase 4)   | 1 d    | —                |
| 4    | Duplicated ambient + card components (phase 2) | 3–4 d  | —                |
| 5    | Spacing/radius sprawl (phase 3)                | 3–5 d  | Task 4 baselines |
| 6    | Font sprawl, CSS weight (phase 8)              | 1–2 d  | —                |

Tasks 1, 2, 3, 4 and 6 are independent and can run in any order or in parallel. Task 5 must follow Task 4, because the codemod needs stable screenshot baselines to prove it did not move anything; the extra token rungs it needs are grown inside Task 5 itself.
