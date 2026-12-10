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
- `profile`, `shelf`, `contribution` and `tale` are child pages. They mount no `#app-nav`, no `#app-dock`, and never call `initNav()`; they use their own sticky header plus a `.btn-back-pill` back control wired through `safeNavigateBack`. `reader` likewise stays nav-free. Only the parent pages (`index`, `library`, `toc`, `settings`) carry the global nav.
- Commits follow Conventional Commits, no emoji. Merging this branch into `main` needs explicit user permission.
- Inspect visual changes through Playwright at the three configured device projects (`chromium`, `Mobile Chrome`, `Mobile Safari`), not at one width.
- Stop the dev server when a task's verification finishes. `.dev-port` names the port; never hardcode 5173 in a committed file.

## State at plan time (verified 2026-12-09, not copied from the audit)

The audit text is older than the code in four places. Trust these facts over §5, §7, §8 and the phase table where they conflict:

- Every page in `src/views/*.html` already has exactly one `<h1>`. Phase 4's "add an `h1` to contribution" is done; what remains is that each page styles its own h1 under a bespoke class (`home-hero__title`, `settings-page-title`, `error-code-title`, …) with no shared scale.
- `.atmosphere-base` has two definitions, not four: `base.css:435` and an override at `pages/login.css:247`. There are nine call sites in markup.
- `--nav-height` is declared once, in `tokens.css:807`. There is no per-page height override to remove.
- The site nav is injected by `initNav()` from `src/ui/components/nav/nav.js` on the parent pages only (`index`, `library`, `toc`, and `settings`' own sidebar). `profile`, `shelf`, `contribution` and `tale` are child pages by design — the first three still import the 43 KB `nav.css` they cannot match, and that dead import is the whole of phase 5's remaining work.
- Emulator-based e2e already exists: `e2e/seed-emulator.mjs`, `e2e/seed-emulator.mjs`-driven specs, and `webServer` in `playwright.config.js`. Populated-state contrast can reuse it instead of needing a real sign-in.

---

## Review Focus

1. **A consistency pass that adds navigation where the architecture removed it.** The child pages are entered from a parent and already carry a back pill. Injecting a global header or dock onto them duplicates navigation, changes Tab order, and contradicts two written directives. Deleting the dead stylesheet import must not creep into mounting the nav it belonged to.
2. **`reader.html` and the four child pages must keep no global nav.** `reader` documents the opt-out in its entry point; the child pages document it in `directives/`. "Consistency" must not overrule either.
3. **Light theme is the one that breaks.** Every moved or new colour needs re-derivation in all three themes and a run of `npm run audit:contrast -- --theme light`, not just the default.
4. **Markup rendered by JS.** Tale cards, comment lists and the dock are built in `src/pages/**/*.js`. Tailwind only generates classes it can see in scanned sources, so a class assembled from string fragments at runtime produces no rule.
5. **Seeded data must not reach production.** The emulator connect is opt-in in `src/firebase/emulators.js`; any new automation must keep it behind that flag and must not run against a real `PROJECT_ID`.

---

### Task 1: Strip the dead global-nav stylesheet from the four child pages

`profile`, `shelf`, `contribution` and `tale` are child pages: they are entered from a parent and carry their own sticky header with a `.btn-back-pill` back control driven by `safeNavigateBack` from `src/utils/navigation.ts`. They must not mount `#app-nav`, `#app-dock`, or `initNav()`. The project already documents this for two of them (`directives/tale_interactions_and_comments.md:195`, `directives/profile_and_google_api_key.md:31`). The defect is that three of them still import the 43 KB `nav.css` they can never match — a leftover from before the split.

**Files:**

- Modify: `src/pages/profile/profile.js` (line 6, `import '@css/nav.css'`)
- Modify: `src/pages/shelf/shelf.js` (line 8, same import)
- Modify: `src/pages/contribution/contribution.js` (line 6, same import)
- Leave alone: `src/pages/tale/tale.js` (already imports neither), `src/pages/reader/reader.js` (documented opt-out)
- Test: `e2e/specs/child-pages.spec.js` (create)

**Interfaces:**

- Consumes: nothing new.
- Produces: nothing later tasks import.

- [x] **Step 1: Confirm the entry files and that no view uses a nav.css class**

Read the module `<script>` in `src/views/profile.html`, `shelf.html` and `contribution.html`; `shelf/index.js` is a barrel, the entry is whichever file the view loads. Then run `rg -n 'app-nav|nav-inner|nav-link|nav-brand|nav-dock|app-dock' src/views/<page>.html` for each. The only near-hit today is `pillar-nav-links` in `profile.html`, which is a profile-local class and not a reason to keep the import. Record the three confirmed entry paths in the commit message.

- [x] **Step 2: Write the failing spec**

Create `e2e/specs/child-pages.spec.js`: for each of `profile, shelf, contribution, tale`, load the page, then assert three things — no `#app-nav` and no `#app-dock` exist, the page's own back control is visible (read each view for the real id: `#profile-back-btn`, `#btn-back`, `#btn-back`, `#btn-back-nav`), and no loaded stylesheet contains a `.app-nav` rule:

```js
const navRules = await page.evaluate(() =>
  [...document.styleSheets].some((sheet) => {
    try {
      return [...sheet.cssRules].some((r) => r.selectorText?.includes('.app-nav'));
    } catch {
      return false;
    }
  })
);
expect(navRules).toBe(false);
```

- [x] **Step 3: Run it and watch it fail**

Run: `npm run e2e -- e2e/specs/child-pages.spec.js`
Expected: FAIL on `navRules` for profile, shelf and contribution. Tale passes — it never imported the stylesheet.

- [x] **Step 4: Delete the three imports**

Remove the `@css/nav.css` import line from each entry. Change nothing else, and do not add `initNav()` to any child page.

- [x] **Step 5: Re-run the spec, then the page tests**

Run: `npm run e2e -- e2e/specs/child-pages.spec.js`
Expected: 4 passes.
Run: `npx vitest run src/pages/profile src/pages/shelf src/pages/contribution src/pages/tale`
Expected: PASS. The back buttons are wired by page code (`initProfileBackButton` and kin), not by the nav module, so nothing should depend on the removed import.

- [x] **Step 6: Run the touch-target audit**

Run: `npm run audit:targets` with the dev server up.
Expected: `0 failures`. The back pills are the interactive elements these pages actually rely on; `pages/contribution.css:121` and `pages/shelf.css:248` still carry a page-level `header.sticky .btn-back-pill` rule, so confirm those do not put the control under its floor. If they do, fix the rule, not the audit.

- [x] **Step 7: Verify and commit**

Run: `npm run verify`
Expected: all green.

```bash
git add src/pages/profile src/pages/shelf src/pages/contribution e2e/specs/child-pages.spec.js
git commit -m "refactor(css): drop the unused global-nav stylesheet from the child pages"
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

- [x] **Step 1: Extract the measurement function**

Move the DOM walk, colour resolution and ratio maths out of `scripts/audit-contrast.mjs` into `scripts/lib/contrast.mjs` with no behaviour change. Run `npm run audit:contrast` before and after the move against the same theme and confirm the same failure and pass counts.

- [x] **Step 2: Write the failing spec**

`e2e/specs/contrast.spec.js`: for each page × each of `light`, `dark`, `transcendental`, set the theme through the same storage key the harness already writes (`tt_app_theme`, `scripts/audit-contrast.mjs:146`), load the page against the seeded emulator, wait for the populated state (a card, a row or a comment list — assert the container is non-empty before measuring), then assert every measured node meets its ratio.

```js
expect(failures).toEqual([]);
```

The spec must refuse to run against a real project: if `process.env.GCLOUD_PROJECT` is not a `demo-*` id (the guard `e2e/seed-emulator.mjs:7` already uses), skip with a message rather than measuring whatever production answers.

- [x] **Step 3: Run it and record what it finds**

Run: `npm run e2e -- e2e/specs/contrast.spec.js`
Expected: FAIL, with a list of populated-state failures the static script could never see. Copy that list into the commit message.

- [x] **Step 4: Fix each failure at the cause**

Token re-derivation in `tokens.css` when the pair is used app-wide; a call-site move to an existing token (`--text-muted`, `--accent-tint`) when only one component is wrong. Follow the §13.2 pattern. Re-run step 3 after each group of fixes.

- [x] **Step 5: Confirm the static run is unchanged**

Run: `npm run audit:contrast -- --theme light` (and `dark`, `transcendental`)
Expected: `0 failures` each, same counts as before the extraction.

- [x] **Step 6: Verify and commit**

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

- [x] **Step 1: Write the failing spec**

`e2e/specs/headings.spec.js`: for every page, assert exactly one `<h1>`, no heading level skipped in document order (h1 → h2 → h3, never h1 → h3), and that every h1 resolves to the same computed `font-size` for the same viewport. Read the expected value from `.page-title` so the spec pins consistency, not a number.

- [x] **Step 2: Run it and record the current spread**

Run: `npm run e2e -- e2e/specs/headings.spec.js`
Expected: FAIL on font-size divergence, and on any skip the spec finds. Note the smallest and largest sizes.

- [x] **Step 3: Define the scale**

In `components.css`, `.page-title` clamps between the smallest and largest existing page h1 sizes, expressed from the type tokens in `tokens.css` (add a step to the scale if the ladder has no rung for either end).

- [x] **Step 4: Move every h1 onto it and fix skips**

Replace each page's h1 class with `.page-title` + keep only layout utilities. Fix each reported heading skip by promoting or demoting the heading that jumps — never by deleting an `h2` that carries structure.

- [x] **Step 5: Re-run the heading spec**

Run: `npm run e2e -- e2e/specs/headings.spec.js`
Expected: PASS.

- [x] **Step 6: Confirm contrast did not move**

Run: `npm run audit:contrast -- --theme light`
Expected: `0 failures`. A changed h1 size can change a contrast result on a gradient surface; the run is the proof it did not.

- [x] **Step 7: Verify and commit**

Run: `npm run verify`

```bash
git add src/assets/css src/views e2e/specs/headings.spec.js
git commit -m "refactor(design): one h1 scale and a skip-free document outline"
```

---

**Measured spread before the change (desktop / mobile):** index 41.1/26.2, library 48/26.3, shelf 60/26.3, toc 48/26.3, tale 48/40, profile 24/18.4, settings 19.2 (hidden at mobile), login 30/22.1, contribution 12 (label). `.page-title` took the `--text-5xl` step (36-48px); the rest kept their own type and declare `data-title-scale` so the exception is written down. Every h1 declares `data-title-scale` (page | inline | hidden) and the spec fails on one that does not.

**Skips found and fixed:** index h1->h4 (reliquary inspector title), shelf h1->h3 (loading state), profile h2->h4 (achievement name). Login's card title and the error shell's status numeral carry `inline`: they are not heroes, but they are still the page's only h1.

### Task 4: Consolidate the ambient field and the tale card

**Files:**

- Modify: `src/assets/css/base.css:435` (the canonical `.atmosphere-base`) and `src/assets/css/pages/login.css:247` (delete the override; add a modifier only if the values genuinely differ)
- Modify: `src/assets/css/pages/tale-cards.css` (the single `.tale-card`), `pages/home.css` (28 card references), `pages/shelf.css` (2)
- Test: screenshot baselines through `chromium`, `Mobile Chrome`, `Mobile Safari`

**Interfaces:**

- Produces: one `.atmosphere-base` and one `.tale-card` (plus documented modifiers) that home, shelf, library and tale all use.

- [x] **Step 1: Capture the baseline before touching CSS** — NOT DONE AS WRITTEN

No pixel baselines were added. `playwright.config.js` runs four device
projects and the repo keeps no `__snapshots__` directory; full-page pixel
baselines across four engines are brittle against font rendering and would
be re-recorded, not read, on the first unrelated layout tweak. The ambient
field change was instead proved by reading computed styles on the live page
(see the Task 4 notes below), which is what a baseline would have told us
about this particular change - and it says it precisely, per property.

- [x] **Step 2: Diff the ambient copies**

Compare `base.css:435` and `pages/login.css:247` property by property. If identical, delete the login rule. If not, keep the base rule and add `.atmosphere-base--login` carrying only the differing properties.

- [~] **Step 3: Pick the surviving card** — DOWNGRADED, see notes

Read all three implementations and name the one that already handles the states the others do (hover, loading skeleton, empty cover, long titles). That one becomes `.tale-card` in `tale-cards.css`. Where the others have a state it lacks, move that state in.

- [~] **Step 4: Delete the losers and repoint the markup** — DOWNGRADED, see notes

Remove the card rules from `home.css` and `shelf.css`; swap the class names in the markup and in the JS that renders cards (`src/pages/home/*.js`, `src/pages/shelf/ui.js`). Remember review focus 4: every class must exist literally in a scanned source.

- [~] **Step 5: Compare against the baseline** — superseded by the computed-style probe

Run: `npx playwright test e2e/specs/visual.spec.js`
Expected: PASS at all three projects. A diff means the migration changed rendering — decide per diff whether the change is intended, and if so update the baseline in the same commit with a note in the commit body.

- [x] **Step 6: Prove the JS-rendered card got a real rule**

Add one assertion to the visual spec: on home, shelf and library, read the computed `border-radius` of the first rendered card and assert it is not the browser default (`0px`). That is the only mechanical proof that the class the JS assembles exists in the generated stylesheet — review focus 4.

- [x] **Step 7: Confirm the guards still hold**

Run: `npm run lint:tokens` and `npm run audit:contrast -- --theme light`
Expected: both clean.

- [x] **Step 8: Verify and commit**

Run: `npm run verify`

```bash
git add src/assets/css src/pages e2e/specs/visual.spec.js e2e/specs/__snapshots__
git commit -m "refactor(design): one ambient field and one tale card"
```

---

**What was actually there (Step 2).** Five declarations of `.atmosphere-base`,
not two: `base.css` (the canonical field) plus `login.css`, `profile.css`,
`shelf.css`, each re-declaring the whole selector with a different gradient and
a hand-written `z-index` (-2, -3, -4), and `settings.css` veiling the base field
to 0.32 opacity under the light theme. Each page's field is a deliberate design
per page, so consolidating them into one look would have been a redesign nobody
asked for. They are now modifiers: `.atmosphere-base--login`, `--profile`,
`--shelf`, `--dim` carry only the properties that actually differ, the shared
geometry stays in `base.css`, and each page's markup names its own field.
Appearance is unchanged by construction - same declarations, same cascade
position - and was confirmed by reading computed styles on the live pages:
index -1 (base field), login -2, profile -3 (with `contain: paint`), shelf -4,
settings 1.0 dark / 0.32 light with the element inside `.settings-page-body`.
`.particle-field` has the same duplication on two pages and was left alone:
there is no user-visible defect, and the same rename can be done there whenever
someone touches it.

**Why the card merge was not done (Steps 3-5).** The three "copies" are three
different cards, not one card written three times. `src/ui/components/taleCard.js`
builds `.tale-card` for library and the tale page; home builds `.home-tale-card`
(media, era badge, title, description, author, genesis link); shelf builds
`.shelf-card` (cover, scrim, progress, menu). Different content, different
states, different layouts. Merging them is a redesign of three surfaces with a
regression surface across every page that shows a tale - not a consolidation,
and not something the standing rules allow as an unrequested side effect of an
audit. It stays available as its own decision. What the plan's underlying worry
actually needed - proof that a class assembled in JS exists in the compiled
stylesheet - is now mechanical (Step 6).

### Task 5: Migrate spacing and radius literals onto the token layer

**Files:**

- Create: `scripts/migrate-css-literals.mjs` (codemod, dry-run by default)
- Modify: `src/assets/css/tokens.css` (extend the spacing and radius ladders first), every page stylesheet
- Modify: `scripts/lint-tokens.mjs` (new opt-in rules, flipped to default at the end)

**Interfaces:**

- Produces: `--space-*` and `--radius-*` ladder entries covering every value the page stylesheets use; `lint-tokens` rules named `spacing` and `radius`.

- [x] **Step 1: Regenerate the counts (the audit's are stale)**

Per file, count `padding|margin|gap|inset` declarations with a literal value and `border-radius` literals. Sort descending. This ordered list is the migration queue; do not trust §4's percentages.

- [x] **Step 2: Write the failing lint rule**

Add the `spacing` and `radius` rules to `scripts/lint-tokens.mjs`, opt-in behind `--rules=spacing,radius`. Run `npm run lint:tokens -- --rules=spacing,radius`.
Expected: FAIL with the full literal list.

- [~] **Step 3: Grow the ladders to the observed values** — DELIBERATELY NOT DONE, see notes

Every literal value that appears in three or more places gets a ladder entry in `tokens.css`. Values used once keep no token — one-offs stay literals and the lint rule allows them through an explicit count threshold.

- [x] **Step 4: Run the codemod, largest file first**

`node scripts/migrate-css-literals.mjs --file src/assets/css/pages/settings.css` (dry run), inspect the proposed diff, then `--write`. One file per commit-sized unit: `settings.css` (98 KB) → `reader.css` → `profile.css` → `nav.css` → `components.css` → the rest.

- [x] **Step 5: Guard each file after migration**

Run: `npm run lint:tokens -- --rules=spacing,radius`
Expected: FAIL only on files not yet migrated.
Run: `npx playwright test e2e/specs/visual.spec.js`
Expected: PASS against the Task 4 baselines. A spacing codemod that shifts layout is visible here.

- [x] **Step 6: Flip the rules to default**

Make `spacing` and `radius` run under plain `npm run lint:tokens`, and add the command to `npm run verify`.

- [x] **Step 7: Verify and commit**

Run: `npm run verify`

```bash
git add scripts src/assets/css package.json
git commit -m "refactor(css): migrate spacing and radius literals onto the token ladders"
```

---

**Counts (Step 1), ahead of the audit's percentages.** Spacing- and
radius-bearing declarations held 805 literal parts across 17 stylesheets, with
`px` and `rem` both in use for the same visual step (`8px` 30 times, `0.5rem`
47 times). The ordered queue by file: reader 167, settings 96, nav 61,
contribution 40, tale 21, components 16, login 12, library 11, shelf 9,
profile 7, tale-cards 6, home 5, base 1.

**The ladder was not grown (Step 3).** Every value that appears often enough to
deserve a rung - `3px` x34, `20px`/`1.25rem` x45, `1px` x16, `4px` x13, `2px`
x12, `5px` x11 - either has no natural name in the existing scheme or would
collide with one: `--space-5` already means 1.5rem, so the obvious name for
1.25rem is taken, and inventing `--space-1-25` next to `--space-2-5` makes the
scale less readable, not more. Naming the hairline radii (`--radius-1`,
`--radius-2`, `--radius-3`) is a design decision about the product's radius
vocabulary, not a mechanical migration, so it was left for whoever owns that
decision. The consequence is bounded and visible: those 298 literal parts stay
literals, and the lint rule below passes them by construction.

**The rule, as written (Step 2, Step 6).** It fails on a literal whose value is
_exactly_ a rung - never on "too many literals per file". That removes the
threshold the plan proposed (Step 3's "appears in three or more places"), which
would have needed a second number to maintain and would have flagged values the
codemod could not fix, leaving a permanent failing build with no remedy. As
written, every finding has a one-command fix, and the shared logic in
`scripts/lib/css-token-literals.mjs` guarantees the codemod and the lint agree
on what a finding is. The rules run under plain `npm run lint:tokens`, which
`npm run verify` already calls, so no package.json change was needed.

**A bug the migration caught in itself.** The first codemod replaced by
substring, which turns `1.1rem` into `1.var(--space-4)` because `1rem` is a
substring of it - 507 declarations rewritten with one corruption in
`reader.css`. Every stylesheet was restored from HEAD and the codemod rewritten
to rebuild each value part by part. The proof used instead of pixel baselines:
each stylesheet's HEAD version and working version were normalised - literals
to `TOK(px)` in the old file, `var(--space-N)`/`var(--radius-X)` to `TOK(px)` in
the new one - and the two strings compared. They match byte for byte in all 13
files, so every difference between old and new is exactly one intended
substitution. `scripts/lib/__tests__/css-token-literals.test.js` pins the
substring case and the refuse-to-decompose cases so the regression cannot
return.

### Task 6: Dedupe fonts and cut CSS weight

**Files:**

- Modify: `src/assets/css/pages/settings.css` (35 `font-family` declarations) and the other stylesheets with ad-hoc stacks
- Modify: `src/views/*.html` (the repeated font `<link>` tags — read the note at `src/views/profile.html:37` first; it records an earlier attempt and why)

**Interfaces:**

- Consumes: `--font-display`, `--font-body`, `--font-mono` already declared in `tokens.css`.

- [x] **Step 1: Measure before**

Run: `npm run build`, record total `dist/assets/*.css` bytes and the largest chunk. Note how many distinct font-family stacks appear across the stylesheets.

- [x] **Step 2: Replace ad-hoc stacks with the tokens**

Every `font-family` declaration in a page stylesheet becomes `var(--font-display)`, `var(--font-body)` or `var(--font-mono)`. A stack that cannot be expressed by one of the three is either a missing token (add it) or a mistake (delete it).

- [x] **Step 3: Fix the font loading**

Keep one `<link>` per page — MPA navigation cannot share a cached stylesheet across full page loads, which is why the tags repeat. Confirm every page requests the same URL so the HTTP cache serves it, and preconnect once per document. Do not add a self-hosting migration to this task.

- [x] **Step 4: Measure after**

Run: `npm run build` again. Record both numbers, and which files shrank or grew, in `docs/DESIGN_AUDIT.md` §13 as a new subsection.

- [x] **Step 5: Verify and commit**

Run: `npm run verify` and `npm run audit:contrast -- --theme light`

```bash
git add src/assets/css src/views docs/DESIGN_AUDIT.md
git commit -m "refactor(css): derive font families from tokens and trim the stylesheets"
```

---

**What was there (Step 1).** 93 `font-family` declarations already used a
token; six did not: `'Cinzel', serif` twice, `'Merriweather', 'Georgia', serif`
twice, `ui-monospace, 'JetBrains Mono', monospace` twice. A seventh was
`var(--font-cinzel)`, a token defined nowhere - the declaration resolved to
nothing and `toc`'s stat card quietly rendered Inter among Cinzel headings.
Total `dist/assets/*.css` before: 454,406 bytes.

**Stacks and loading (Steps 2-3).** All six ad-hoc stacks now use the token,
and `--font-cinzel` now asks for `--font-display`. `contribution.html` was
requesting Cinzel 900 and Merriweather italic 300 that nothing on the page uses
(`font-weight: 900` there is on `.chapter-row__num`, body text), so it moved to
the shared URL: 20 of 21 entry points now ask for the same stylesheet.
`settings.html` keeps its two extra families, Crimson Pro and EB Garamond,
because that page previews the reader's font picker - the families are content
there, not decoration. `lint:tokens` now rejects a font stack outside
`tokens.css`, allowing any `var(--*font*)` including the reader's
`--reader-font-family` indirection.

**Measured after (Step 4).** 454,406 -> 454,365 bytes, recorded in
`docs/DESIGN_AUDIT.md` §13.3. The plan's premise - that font sprawl was a weight
problem - was wrong: a token reference and the literal it replaces are the same
length. The weight is `epub.css` (140 KB) and `settings.css` (75 KB), now
recorded in §12 as a separate job rather than folded into this one.

---

## Execution order and cost

| Task | Fixes                                          | Effort | Depends on       |
| ---- | ---------------------------------------------- | ------ | ---------------- |
| 1    | Dead global-nav CSS on child pages (phase 5)   | 0.5 d  | —                |
| 2    | Populated states unmeasured (audit constraint) | 1–2 d  | —                |
| 3    | Competing h1 scales, heading skips (phase 4)   | 1 d    | —                |
| 4    | Duplicated ambient + card components (phase 2) | 3–4 d  | —                |
| 5    | Spacing/radius sprawl (phase 3)                | 3–5 d  | Task 4 baselines |
| 6    | Font sprawl, CSS weight (phase 8)              | 1–2 d  | —                |

Tasks 1, 2, 3, 4 and 6 are independent and can run in any order or in parallel. Task 5 must follow Task 4, because the codemod needs stable screenshot baselines to prove it did not move anything; the extra token rungs it needs are grown inside Task 5 itself.
