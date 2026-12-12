# TaleTranscend — Design System & UI Consistency Audit

> **Audit date**: 2026-11-13
> **Scope**: visual consistency, design-system integrity, UI accessibility, component sprawl
> **Branch**: `audit/design-consistency`
> **Supersedes**: `docs/AUDIT_REPORT.md` → Area 10 ("UX, Accessibility & Error Handling — Good").
> That rating is not supported by measurement. See §2.

---

## 1. How this was measured

Nothing below is an impression. Every number came from one of four instruments:

| Instrument                                                                                       | What it produced                                                           |
| ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| Chrome DevTools against the running dev server (all 10 user-facing pages)                        | Computed styles, bounding boxes, heading order, landmarks, contrast ratios |
| WCAG contrast computation (relative luminance, alpha-composited over the actual page background) | Per-element pass/fail against 1.4.3 thresholds                             |
| AST-free static scan of `src/assets/css/**`                                                      | Token adoption rates, value sprawl, cross-file duplicate selectors         |
| `src/assets/css/tokens.css` theme-block diff                                                     | Which semantic tokens each theme redefines                                 |

Pages probed: `index`, `library`, `shelf`, `profile`, `settings`, `toc`, `contribution`, `tale`, `reader`, `login`.

---

## 2. Scorecard

| Dimension                     | Rating    | Measured basis                                                                    |
| ----------------------------- | --------- | --------------------------------------------------------------------------------- |
| Design-token integrity        | **1 / 5** | 70% of spacing declarations and 49% of radius declarations bypass the token layer |
| Component consistency         | **2 / 5** | The same tale card exists in three incompatible implementations                   |
| Theme correctness (light)     | **1 / 5** | 146 on-screen text nodes fail WCAG AA                                             |
| Theme correctness (dark)      | **4 / 5** | Tokens work; markup largely respects them                                         |
| Accessibility — structure     | **3 / 5** | Good landmarks/skip links/alt text; broken heading hierarchy                      |
| Accessibility — touch targets | **2 / 5** | 14–16 px targets on profile and toc                                               |
| Typographic system            | **2 / 5** | 66 distinct font sizes; no consistent H1 scale                                    |
| Guardrail effectiveness       | **2 / 5** | `lint-tokens` cannot see 800+ hardcoded values in markup                          |

The single sentence that explains almost every finding below:

> **A complete, well-built token layer exists, and roughly half the product does not use it — and the guardrail that is supposed to enforce it cannot see the half that doesn't.**

---

## 3. P0 — Light theme is unusable for large parts of the UI

This is the highest-severity finding in the audit, and the one that contradicts the existing report most directly.

Switching to the **Illuminated Light** theme (`#f7f5f0` parchment) leaves large blocks of text at near-zero contrast, because markup and page CSS were authored assuming a dark background.

### Measured failures (WCAG 1.4.3, threshold 4.5:1 for body text)

| Page           | Failing text nodes | Worst ratio | Worst example                                          |
| -------------- | ------------------ | ----------- | ------------------------------------------------------ |
| `profile.html` | **84**             | 1.11        | "Record a New Legend" (16 px, light text on parchment) |
| `shelf.html`   | **23**             | 1.09        | "Bookmarks" (12 px)                                    |
| `library.html` | **23**             | 1.11        | "TaleTranscend" wordmark (16 px)                       |
| `toc.html`     | **16**             | 1.34        | era labels                                             |
| **Total**      | **146**            | —           | —                                                      |

A ratio of 1.09–1.11 means the text is effectively invisible: it is rendering at roughly the luminance of the page behind it.

### Attribution of cause (not a token bug — a markup bug)

The theme tokens are correct. `--text-primary` resolves to `#1c2530` under the light theme as intended. The failures split cleanly by source:

| Cause                                                                                                                                      | profile | shelf | library | toc |
| ------------------------------------------------------------------------------------------------------------------------------------------ | ------- | ----- | ------- | --- |
| Tailwind palette classes (`text-slate-*`, `text-zinc-*`, `text-indigo-*`, `text-amber-*`, `text-white`)                                    | 51      | 15    | 4       | 14  |
| Page-specific CSS classes (`.filter-pill`, `.sidebar-label`, `.tab-btn--active`, `.mythic-badge`, `.achievement-tier-shield`, `.era-pill`) | 33      | 8     | 19      | 2   |

Both buckets are the same mistake: a colour chosen for a dark surface, hardcoded where the theme cannot reach it.

### Compounding: five semantic tokens fail AA on their own background

Even code that _does_ use the token layer can fail in light mode, because these tokens were never contrast-checked against `#f7f5f0`:

| Token            | Value     | Ratio on light bg | Required |
| ---------------- | --------- | ----------------- | -------- |
| `--success`      | `#15803d` | **2.06**          | 4.5      |
| `--rune`         | `#c8a34f` | **2.88**          | 4.5      |
| `--danger`       | `#dc2626` | **3.40**          | 4.5      |
| `--text-muted`   | `#64748b` | **4.31**          | 4.5      |
| `--warning`      | `#b45309` | **4.31**          | 4.5      |
| `--info`         | `#1d4ed8` | 4.54              | pass     |
| `--accent-hover` | `#4338ca` | 6.88              | pass     |

`--success` at 2.06 is the worst offender: any success toast, saved-state badge, or positive metric is unreadable in light theme.

### Also theme-blind

- `color-scheme: dark` is set unconditionally, so native form controls, scrollbars, and autofill render dark on a parchment page in the light theme.
- `<meta name="theme-color" content="#030305">` is fixed, so mobile browser chrome stays obsidian on a light page.

### Fix

1. Replace every `text-{palette}-{n}` class in markup with a semantic utility bound to a token.
2. Re-derive the five failing tokens for the light theme (darken each until ≥ 4.5:1).
3. Make `color-scheme` and `theme-color` theme-driven.

**Effort**: 2–3 days. **Impact**: closes 146 WCAG failures and the most visible theme defect in the product.

---

## 4. P0 — The design system is bypassed more often than it is used

`ARCHITECTURE.md` presents `tokens.css` as the single source of truth, with three layers and a lint that fails the build on a raw colour. In practice the token layer governs about half the product.

### Adoption rates

| Property                                   | Declarations | Using a token | Literal | Token adoption         |
| ------------------------------------------ | ------------ | ------------- | ------- | ---------------------- |
| Spacing (`margin`/`padding`/`gap`/`inset`) | 841          | 253           | **588** | **30%**                |
| `border-radius`                            | 336          | 170           | **166** | **49%**                |
| `font-size`                                | —            | —             | —       | **66 distinct values** |

### The value sprawl that results

- **52 distinct `border-radius` values** across page stylesheets.
- **66 distinct `font-size` values**, including `11px` (35 uses) and `0.6875rem` (33 uses) — _the same 11 px written two ways, 68 times._ Same pattern for `12px`/`0.75rem`, `6px`/`0.375rem`, `16px`/`1rem`.
- Radius scale is expressed in three syntaxes simultaneously: `var(--radius-md)`, `0.5rem`, `8px`, plus `9999px` and `50%` where a token existed.

Because the same design value has three spellings, `--radius-md` cannot actually be changed globally — which was the entire point of centralising it.

### Markup is completely outside the guardrail

`scripts/lint-tokens.mjs` walks `src/` and keeps only `.css` files:

```js
else if (extname(full) === '.css') out.push(full);
```

The markup carries **800+** design values as Tailwind utilities and arbitrary values — `text-slate-400`, `text-indigo-300`, `rounded-[1.75rem]`, `bg-gradient-to-b from-white/[0.03]`, `border-white/8`, `text-[10px]`, `text-[11px]`. None of it is linted, none of it responds to theme, and all of it is the direct cause of §3.

There is a second hole: the lint deliberately does **not** match space-separated `rgb(R G B / A)` because that is the token syntax. That means a page stylesheet can inline `rgb(99 102 241 / 0.12)` — the exact literal the system is built from — and pass clean.

### Fix

1. Extend the lint to scan `.html` and `.js` for `text-{palette}`, `bg-{palette}`, `border-{palette}`, and arbitrary `[...]` values.
2. Add a `rgb(` space-form check that whitelists only `tokens.css`.
3. Migrate literals to tokens with a codemod, largest count first (`0.5rem`/`8px` → `--space-2`).

**Effort**: lint 1 day, migration 3–5 days. **Impact**: makes every later visual change a one-line change instead of a 50-file grep.

---

## 5. P1 — One component, three incompatible implementations

The tale card is the product's most repeated element (9 on home, 18 on library). It exists three times:

| Page      | Class              | Element   | Radius    | Convention                     |
| --------- | ------------------ | --------- | --------- | ------------------------------ |
| `index`   | `.home-tale-card`  | `div`     | **24 px** | BEM                            |
| `library` | `.tale-card`       | `article` | **20 px** | BEM + Tailwind utilities mixed |
| `shelf`   | `.vault-hero-card` | `div`     | **32 px** | Tailwind arbitrary values only |

Worse, `tale-cards.css` — the only file that defines `.tale-card` — is imported **only by `shelf`**:

```
shelf   -> base, nav, components, pages/tale-cards.css, pages/shelf.css
library -> base, nav, components, pages/library.css          <-- no tale-cards.css
home    -> base, nav, components, pages/home.css             <-- no tale-cards.css
```

So `library` renders elements with class `.tale-card` while the stylesheet that defines that class is not loaded. Whatever styling it receives comes from `library.css` or Tailwind utilities. This is the mechanism by which "one design" becomes three.

The same pattern repeats:

- `.atmosphere-base` is defined in **four** stylesheets with four different implementations — different gradients, and `z-index` of `-2`, `-3`, `-4`, and `var(--z-below)`. The page's ambient background is therefore a different composition per page, with a stacking order that shifts by two layers.
- `.ambient-orb` is defined in three stylesheets.
- `.comment-action-btn` and `.comment-replies-list` are defined in `reader.css`, `tale.css`, and `components.css` — the shared layer is overridden twice.

### Fix

Promote each to `components.css` with one implementation, delete the page copies, and import `tale-cards.css` wherever cards render. Start with `.atmosphere-base` (4 copies) and the tale card (3 copies).

**Effort**: 3–4 days. **Impact**: removes the per-page cascade roulette that `ARCHITECTURE.md` already warns about but does not prevent.

---

## 6. P1 — Button inconsistency, and a component contract being overridden

Measured across all pages:

| Property        | Distinct values | Range                   |
| --------------- | --------------- | ----------------------- |
| `border-radius` | 11              | `0px` → `9999px` (pill) |
| `font-size`     | 8               | `8.4px` → `18px`        |
| `height`        | 19              | `13px` → `73.3px`       |

`components.css` defines a careful `.btn` base — `var(--radius-lg)`, `var(--text-sm)`, and an explicit `min-height: 44px` with the comment _"Never smaller than the WCAG 2.5.5 target size, however tight the padding a page passes in."_

The home page overrides it:

```
.btn.btn-primary.home-search__submit
  radius      9999px     (components.css: var(--radius-lg) = 1rem)
  font-size   12px       (components.css: var(--text-sm) = 0.875rem)
  min-height  40px       (components.css: 44px, explicitly documented as a floor)
```

A 40 px primary button violates the contract the component file documents in a comment, and the pill shape violates the project's own anti-pill rule in `AGENTS.md` (_"Zero pill-type labels or badges... `border-radius: 9999px`"_). Nine other declarations in the CSS also use `9999px`.

### Fix

Move the home submit button onto `.btn-primary` defaults; delete the local overrides. Decide once whether the house allows a pill button, and if not, add `9999px` to the lint.

**Effort**: 2 hours. **Impact**: restores the documented target-size floor on the page with the most traffic.

---

## 7. P1 — Typography has no scale, and headings skip levels

### H1 is seven different sizes

| Page           | H1 `font-size` |
| -------------- | -------------- |
| `toc`          | 19.2 px        |
| `settings`     | 25.6 px        |
| `contribution` | (none)         |
| `shelf`        | 36 px          |
| `library`      | 48 px          |
| `index`        | 60 px          |
| `profile`      | 30 px          |

A page title should be one decision, not seven. `toc`'s page title is smaller than body text on `index`.

### Heading hierarchy is broken on four pages

| Page      | Sequence         | Skip                |
| --------- | ---------------- | ------------------- |
| `index`   | `h1 → h4`        | **skips h2 and h3** |
| `library` | `h1 → h3 → h3 …` | **skips h2**        |
| `shelf`   | `h1 → h3`        | **skips h2**        |
| `profile` | `h1 → h2 → h4 …` | **skips h3**        |

`contribution.html` has **no heading element at all** — no `h1` on the Scribe's Atelier page. Screen-reader users navigating by heading get a wrong outline or nothing.

**Effort**: 1 day (mostly markup). **Impact**: fixes WCAG 1.3.1 and gives the product one title scale.

---

## 8. P1 — Navigation is not consistent across pages

| Page           | `<header>` | `<nav>` | Nav height | `nav.css` loaded |
| -------------- | ---------- | ------- | ---------- | ---------------- |
| `index`        | yes        | yes     | 64 px      | yes              |
| `library`      | yes        | yes     | 64 px      | yes              |
| `shelf`        | yes        | **no**  | 65 px      | yes              |
| `settings`     | yes        | yes     | 64 px      | **no**           |
| `toc`          | yes        | yes     | 64 px      | yes              |
| `profile`      | **no**     | **no**  | —          | **no**           |
| `login`        | —          | —       | —          | **no**           |
| `tale`         | —          | —       | —          | **no**           |
| `reader`       | —          | —       | —          | **no**           |
| `contribution` | yes        | **no**  | **39 px**  | yes              |

Three defects:

1. **`profile.html` has no header and no nav.** It is a navigation dead end — the only way out is browser Back. Every other content page has a way back.
2. **`nav.css` is loaded on 6 of 10 pages.** Pages without it still render a `<header>`/`<nav>` (`settings`), so their nav is styled by page CSS or by nothing.
3. **Nav height is 64, 65, or 39 px** depending on page. `contribution`'s 39 px is a different bar, not a shorter one.

**Effort**: 1 day. **Impact**: a user can always leave a page, and the bar stops jumping between pages.

---

## 9. P2 — Touch targets below the 24 px minimum

WCAG 2.5.8 (AA, 2.2) requires 24 × 24 px. Measured:

- `profile`: an interactive element at **14 px**.
- `toc`: elements at **15–16 px**.
- `shelf`: several 12 px labels inside controls of unclear hit area.

`components.css` already enforces 44 px on `.btn`; these are icon buttons and inline links that bypass it.

**Effort**: 4 hours. **Impact**: usable on touch without mis-taps.

---

## 10. P2 — Accessibility defects in markup

| Issue                                               | Pages                            | Detail                                                                                                                                                  |
| --------------------------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `aria-hidden="true"` wrapping focusable descendants | `index`, `library`, `toc`        | Keyboard focus enters content announced as hidden — WCAG 4.1.2                                                                                          |
| `--font-body` referenced but never defined          | `login.css:144`, `login.css:179` | `font-family: var(--font-body)` is invalid at computed-value time and silently discarded; the token does not exist (`tokens.css` defines `--font-sans`) |

Clean on the positives, for the record: every page has `lang`, a unique `<title>`, a skip link, exactly one `<main>`, and **zero images without `alt`** across 36 images. That part of the foundation is solid and should not be touched.

---

## 11. P3 — Token file breaks its own stated rules

`ARCHITECTURE.md` and the `tokens.css` header both describe three layers where layer 2 (semantic) is _composed from_ layer 1 (primitives). In the file itself, semantic tokens are raw hex:

```css
--text-primary: #e2e8f0; /* line 102 — not derived from any primitive */
--rune: #c8a34f; /* line 115 */
--accent-hover: #7c7ff5; /* line 155 — hardcoded; will NOT follow --accent-rgb */
```

Consequences:

- `--accent-hover` does not track `--accent-rgb`. Changing the brand accent re-skins 14 opacity variants (as advertised) but leaves the hover state on the old hue.
- `--font-display` and `--font-serif` are byte-identical duplicates (lines 650–651).
- `--success-rgb`, `--warning-rgb`, `--danger-rgb`, `--info-rgb` are defined once in the transcendental block and never redefined per theme, so they cannot be theme-aware.

**Effort**: 1 day. **Impact**: makes the documented "change one line" claim true.

---

## 12. P3 — CSS weight

| File                   | Size        |
| ---------------------- | ----------- |
| `settings.css`         | **100 KB**  |
| `tokens.css`           | 38 KB       |
| Total hand-written CSS | **~600 KB** |

A single page's stylesheet is 2.6× the size of the entire design system. This is a symptom of §4 (values inlined per page instead of composed from tokens) more than a problem in itself, but it means no one can review a style change end to end.

**Measured again 2026-12-11**, after the spacing, radius and font migrations:
`dist/assets/*.css` totals 454 KB across 12 files. The token migration moved the
total by less than a kilobyte, because a token reference and the literal it
replaced are the same length.

**The earlier reading of those numbers was wrong, and correcting it matters
more than cutting bytes.** `epub-*.css` at 143 KB is not an EPUB stylesheet: it
is the _shared global_ chunk - `base.css`, `components.css` and the Tailwind
utility layer - emitted once because the eleven error-page entries and every
normal page import the same files. Vite names a shared chunk after one of the
modules inside it, and `epub.utils` happened to win. Every page loads it once
and the MPA cache serves it thereafter, so the sum of all chunks was never a
figure a single visitor pays: a settings visit downloads 143 + 77 + 9 KB, a
library visit 143 + 8 + 14 + 34 KB.

`settings.css` at 77 KB is the largest _page_ chunk and the only real outlier:
429 rule heads for a six-section page. Those include a second, later version of
the whole top bar (lines 1959-2110) overlapping the first, but it is not
redundancy that can be deleted - CSS merges declarations across rules, so the
earlier block still supplies `position`, `inset` and `z-index` that the later
one never restates. Declarations the later block provably overrides total 43,
about 1.5 KB, which is not worth the regression risk on a page nobody would
notice broke. Recorded so the next reader does not repeat the analysis; the
honest fix is to rewrite that section against the current design, as part of a
settings redesign rather than a cleanup pass.

---

## 13. Remediation plan

Ordered by impact per day of effort. Phases 0 and 1 are what I would do first.

Status as of 2026-12-08: **phases 0, 1, 6 and 7 are done** — see §13.1 and §13.2. Phases 2, 3, 4, 5 and 8 are open.

| Phase | Work                                                                                                                                         | Effort | Closes                |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------ | --------------------- |
| **0** | Light theme: replace palette classes with semantic utilities; re-derive the 5 failing tokens; make `color-scheme`/`theme-color` theme-driven | 2–3 d  | 146 WCAG failures, §3 |
| **1** | Extend `lint-tokens` to markup and to the `rgb(` space form                                                                                  | 1 d    | §4 guardrail holes    |
| **2** | Consolidate `.atmosphere-base` (4 copies), tale card (3 copies), `.ambient-orb`, comment components into `components.css`                    | 3–4 d  | §5                    |
| **3** | Spacing/radius literal migration via codemod, largest counts first                                                                           | 3–5 d  | §4 sprawl             |
| **4** | One H1 scale; fix heading skips; add `h1` to `contribution`                                                                                  | 1 d    | §7                    |
| **5** | Nav: delete the dead `nav.css` import from `profile`, `shelf`, `contribution`; child pages keep no global nav by design                      | 0.5 d  | §8                    |
| **6** | Button defaults, delete home override, resolve the pill question                                                                             | 2 h    | §6                    |
| **7** | Touch targets, `aria-hidden` focusables, `--font-body`                                                                                       | 1 d    | §9, §10               |
| **8** | Token layering, dedupe fonts, CSS weight                                                                                                     | 1–2 d  | §11, §12              |

Total: roughly **2.5–3 weeks** of focused work for a fully consistent, AA-compliant UI.

### 13.1 What phase 0 and 1 actually changed (2026-11-15)

**A latent build bug, found while verifying the fix.** `vite.config.js` sets
`root` to `src/views`, and Tailwind v4 derives its automatic content scan from
the Vite root. The result was that no utility class written inside
`src/pages/**/*.js`, `src/ui/**` or `src/services/**` was ever generated: the
class name appeared in the DOM and no rule existed for it. `base.css` now
declares the real source tree explicitly:

```css
@source '../../**/*.{js,ts,html}';
```

Verified by building before and after — `bg-danger`, `bg-rune`, `ring-accent`
and `fill-danger` were absent from `dist/assets/*.css` before the directive and
present after. Any styling defect that only appears in JS-rendered markup
should be re-measured after this, because the previous measurements were taken
against a stylesheet that was missing those rules.

**Palette → semantic codemod.** Every stock Tailwind palette utility in `src`
(including the tinted washes such as `bg-amber-500/10`) was replaced with its
semantic equivalent: `slate/zinc/gray → ink / line / surface`,
`indigo → accent`, `amber → rune`, `emerald → success`, `rose/red → danger`,
`violet/purple → accent-2`, `orange/yellow → warning`, `sky/blue → info`.
Alpha suffixes were preserved, since Tailwind resolves `<token>/<alpha>`
through `color-mix` and needs no extra token per opacity step. Residual count
outside `__tests__` is zero.

**Token re-derivation.** `--success`, `--rune` and `--danger` (light theme) were
the three tokens failing AA on their own surfaces at 2.06, 2.88 and 3.40. They
were re-derived against the parchment floor rather than patched per call site.

**Guardrail.** `scripts/lint-tokens.mjs` now scans `.html`, `.js` and `.ts` in
addition to `.css` for stock palette utilities, with block comments blanked so
migration notes can still name the old classes. Negative-tested: a re-inserted
`text-slate-400` fails the lint.

Still outside the guardrail, and still open: raw hex/`rgba()` literals in
markup (199 hex + 153 `rgba()` occurrences), spacing and radius literals in
page stylesheets, and the `rgb(R G B)` space form in CSS.

### 13.2 What phases 6 and 7 changed (2026-12-08)

**Buttons resolve to two heights, never five.** `components.css` already
declared `.btn { min-height: 44px }` and `.btn-sm { min-height: 36px }`, but six
page rules in `home.css` overrode them with 34, 38, 40 and 42 px. The overrides
are gone, so every `.btn` is 44 px and every `.btn-sm` is 36 px. 24 px is the
WCAG 2.2 AA floor (2.5.8) and 44 px the house default; both comments now say so
and name the script that enforces them.

**Inline text links get a real target.** `login.html`'s forgot-password and
toggle-auth buttons and the `toc.html` breadcrumb were single-line links a few
pixels tall. They now carry `inline-flex min-h-6 items-center`, which is 24 px —
the AA floor for inline text targets, without changing the visual line height.

**The home reliquary's only link was an invisible stop.** `#relic-inspector-link`
is `sr-only` so the inspector reads as one target for sighted users, which left
keyboard users tabbing onto a 1x1 element. `.relic-inspector a.sr-only:focus`
now drops the clip, restores inline flow and shows the link underlined on
focus (2.4.7, 2.5.8).

**`scripts/audit-targets.mjs`.** Measures every focusable element on each page
against its floor — 24 px by default, 36 px for `.btn-sm`, 44 px for `.btn` —
and exits 1 on a violation. `npm run audit:targets`. Current state: 337
elements across 10 pages, 0 failures.

**The contrast harness was measuring the wrong pages.** A fresh browser context
with no `tt_has_visited` redirects every page to the login gate, so the first
runs measured the gate ten times and reported 0 failures. Fixed by seeding the
flag; the honest measurement then found 9 light-theme failures, all fixed at
the token or call site: `--mythic-gold` `#b45309 → #92400e` (5.6:1 on the
darkest vellum), `--text-disabled` `#94a3b8 → #5a6779` (4.57:1), and two
contribution sidebar labels that composited `--a-11` (80 %) over a light panel.

**All three themes now measure at zero.** Running the corrected harness per
theme surfaced 3 dark-theme and 41 transcendental-theme failures, all from the
same class of cause:

| Cause                                                                                                  | Fix                                                                                                       |
| ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------- |
| `--text-muted` sat just under 4.5 on its own floor (4.44 transcendental, 4.07 dark)                    | `#7d8aa0` and `#8b99b0`                                                                                   |
| Inactive tabs used `rgb(--text-secondary-rgb / 0.6)` — an alpha ladder step, which is not a text token | `var(--text-muted)` in `profile.css` and `shelf.css`                                                      |
| White on a light indigo fill: 4.47 transcendental, 2.98 dark                                           | transcendental accent `#6366f1 → #5b5ee8` (white 4.99); dark `--text-on-accent` `#ffffff → #0b0d13` (6.5) |
| `var(--accent)` used as text on a dark card (4.09)                                                     | `var(--accent-tint)` — the token that exists for accent text                                              |
| Decorative rune glyphs at 40 % alpha                                                                   | `aria-hidden="true"`, which is what they are                                                              |

Light: 718 text nodes, 0 failures. Dark: 0. Transcendental: 0. Note that
`dark:` Tailwind variants key off `prefers-color-scheme`, not `data-app-theme`,
so they never fired on this app's own dark themes; one such dead variant in
`library.html` was replaced with the theme-aware token.

---

### 13.3 Fonts and CSS weight (2026-12-11)

**Seven spellings of three fonts.** The stylesheets declared `--font-*` tokens
93 times and then bypassed them six times: `'Cinzel', serif` in `nav.css` and
`contribution.css`, `'Merriweather', 'Georgia', serif` twice in
`contribution.css`, and `ui-monospace, 'JetBrains Mono', monospace` twice in
`reader.css`. All six now use the token. The interesting one was
`var(--font-cinzel)` in `toc.css` - a token that is defined nowhere, so the
declaration resolved to nothing and the stat card inherited Inter while every
other display surface rendered Cinzel.

**One font request, twenty pages.** Twenty of the twenty-one entry points now
share one Google Fonts URL. `contribution.html` was the odd one out for no
reason: it asked for Cinzel 900 and Merriweather italic 300, and nothing on the
page uses either (`font-weight: 900` there sits on `.chapter-row__num`, which
is body text). `settings.html` still asks for two extra families, Crimson Pro
and EB Garamond, and keeps them: that page previews the reader's font picker,
so the families are content, not decoration.

**`lint:tokens` now rejects a font stack outside `tokens.css`**, with `var()`
values allowed to name any `--*font*` token, including the reader's
`--reader-font-family` indirection. Same reasoning as the colour rule: seven
spellings of "serif" happened once and a comment would not have stopped it.

**Weight did not move, and the plan's framing was wrong.** Total `dist` CSS went
from 454,406 to 454,365 bytes - 41 bytes, the length difference between the six
stacks and their tokens. Font-family declarations are a rounding error next to
the real weight, and §12 now carries the corrected reading of what that weight
actually is.

### 13.4 The 20px rung (2026-12-11)

The spacing ladder stepped 1rem to 1.5rem, skipping 1.25rem, and the stylesheets
had reached for the literal instead: `20px` 34 times and `1.25rem` 24 times,
across nine files - the settings chrome, the nav, the reader and the shared
components. That is the single largest block of values the token layer could not
express, and it is a real step (5/4 of the base), not an arbitrary number.

`--space-4-5: 1.25rem` now exists and the codemod rewrote all 41 declarations
whose value was exactly that step, so `npm run lint:tokens` now rejects both
spellings. By construction nothing moved: a token and the literal it replaces
compute to the same length.

The values that remain untokenised are component _dimensions_, not spacing -
`3px` hairlines, `11px` and `13px` label sizes, `38px` and `44px` control
heights. Naming those would mean a second ladder for dimensions, which is a
different design decision and not something to grow by accident. `3px` (41
uses) and `1px` (35) are the largest of them and are deliberately left as
literals.

### 13.5 The atmosphere is one field (2026-12-12)

§3 called out `.atmosphere-base` living in four stylesheets with four
implementations and a `z-index` of `-2`, `-3`, `-4` and `var(--z-below)`. It is
now one field in `base.css`, and the page copies are deleted:

| Formerly                                                             | Now                                                                                                         |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `.atmosphere-base` (two faint glows)                                 | three glows - indigo top-left, violet bottom-right, amber centre - over `--bg-base`                         |
| `.atmosphere-base--profile` (the richest copy)                       | the shared rule; `profile.css` no longer defines it                                                         |
| `.atmosphere-base--shelf` (`z-index: -4`)                            | deleted; shelf uses the same field as everything else                                                       |
| `.atmosphere-base--dim` on settings (a hook with no rule of its own) | deleted from markup; the light-theme dimming is global in `base.css`                                        |
| `.particle-field` (three 1px `background-image` dots)                | two 2px dots whose `box-shadow` paints fourteen more, drifting on two cycles (`particleFloat`, 24s and 30s) |
| `.ambient-orb` (two copies, `opacity` 0.15 and 0.2)                  | one rule in `base.css`, 0.15; call sites keep their size, position and colour utilities                     |

Opt-outs, unchanged in intent and now explicit in one place: the reader paints
its own `.atmosphere` / `.particles` inside `.reader-surface` so reader themes
own their palette, and login paints its own vignette plus a tiled 200px
starfield - login.css switches the shared pseudo-stars off with
`content: none`, since both draw on the same class.

The theme does the colour work: every value is `--accent-rgb`,
`--accent-2-rgb`, `--rune-rgb` or `--light-rgb`, so all three app themes get
their own nebula from the same rule. The light theme is held back to `0.32`
atmosphere / `0.35` particles instead of being repainted, which is what
settings used to do for itself alone.

The plan in §13 said "promote to `components.css`". The field lives in
`base.css` instead, next to the other page chrome it belongs with, and every
page already loads that stylesheet. Same outcome - one implementation, no page
copies - without adding a component file import that has nothing component-like
in it.

### 13.6 Transcendental surfaces are panes (2026-12-12)

The transcendental theme is now glass end to end: a faint tint, a defined edge,
and the atmosphere visible through it. Two token values did the bulk of it,
because the app was already translucent almost everywhere and only a handful of
near-opaque raw compositions plus two opaque aliases were holding the look
back:

| Change                                                                                          | Effect                                                                                                                                                                                                                                                                               |
| ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `--bg-elevated` `var(--grey-900)` -> `rgb(var(--light-rgb) / 0.06)`                             | every surface on the lifted layer becomes a tint instead of paint                                                                                                                                                                                                                    |
| `--bg-overlay` `var(--grey-850)` -> `rgb(var(--light-rgb) / 0.08)`                              | command panel, modals, dropdowns, popovers follow                                                                                                                                                                                                                                    |
| 13 near-opaque raw fills (0.85-1.0) lowered to 0.45-0.65, blur added where the pane had none    | nav `.dropdown` 0.96 -> 0.45, `#sidebar .sidebar-inner` 1.0 -> 0.55, `.toast-card` 0.94 -> 0.5, `.settings-top-bar` / `.settings-sidebar` 0.95-0.96 -> 0.5, `#sort-panel` 0.98 -> 0.6, `.floating-bar__inner`, `.mobile-dock`, `.scroll-to-top`, `.relic-inspector`, `.options-menu` |
| `.manuscript-textarea` `transparent` -> `rgb(var(--bg-base-rgb) / 0.72)` plus an inset hairline | the one long-form prose surface outside the reader gets a well, so text never sits on drifting stars                                                                                                                                                                                 |
| `.editor-layout` floor -> `rgb(var(--bg-base-rgb) / 0.55)`                                      | the writing page stops being the last opaque slab                                                                                                                                                                                                                                    |
| transcendental glows stepped `a-04/a-03/a-02` -> `a-05/a-04/a-03`, `.ambient-orb` 0.15 -> 0.18  | the field is present enough to be seen _through_ a pane, which was the whole point                                                                                                                                                                                                   |

**Not converted, on purpose.** Scrims whose entire job is darkening an image
behind text stay dark: `.card-image-wrap`, the tale hero gradients, the
reliquary pill over a relic thumbnail, `.app-theme-card__indicator`. They are
not panes; lightening them would trade the image's legibility for an effect
nobody sees. `--bg-base` also stays opaque: it is the page floor and the field's
own last layer.

**A pre-existing bug this exposed.** `.manuscript-title::placeholder` was
`rgb(var(--text-secondary-rgb) / 0.10)` and the textarea's
`rgb(var(--text-secondary-rgb) / 0.15)` - effectively invisible, and worse once
a well sat behind them. Both now use `var(--text-muted)`, the value every other
input in the app uses.

**The guard.** `scripts/lint-tokens.mjs` gained two rules: an opaque surface
fill is a violation outside the page floor, the reader/login worlds, the dev
badge and the skip link; and the transcendental `--bg-elevated`,
`--bg-overlay` and `--surface-1..4` must not alias a grey primitive again. The
second rule is what makes "revert one token" impossible to do quietly.

**Measured.** `npm run audit:contrast` on all three themes: 0 failures
(transcendental 635 nodes checked, light and dark unchanged). Rendered checks
at 1112px: `#sidebar .sidebar-inner` `rgba(3,3,5,0.5)` + `blur(16px)`,
`.command-panel` tint + blur, `.identity-card` transparent + `blur(20px)
saturate(1.6)`, `.settings-card` `rgba(255,255,255,0.06)`, `.manuscript-textarea`
`rgba(3,3,5,0.72)`, zero horizontal overflow on library, settings, profile,
shelf and contribution. `npx vitest run`: 1063 passed, 2 skipped.

## 14. What not to change

Recorded so a later cleanup does not undo good work:

- The skip-link, `lang`, `<title>`, single-`<main>` and `alt`-text coverage — all correct on every page.
- The `.btn` base contract in `components.css`, including the 44 px floor and its comment.
- The `reader-themes.css` allowlist in the lint — twelve complete palettes are a legitimate exception.
- The `tokens.css` primitive/semantic split in principle; only the hex leakage in §11 needs fixing.

---

## Appendix A — Raw measurements

### Light-theme contrast failures by page and cause

```
profile.html   84 failing nodes   palette 51   page-css 33   worst 1.11
shelf.html     23                  palette 15   page-css  8   worst 1.09
library.html   23                  palette  4   page-css 19   worst 1.11
toc.html       16                  palette 14   page-css  2   worst 1.34
```

### Token adoption

```
spacing  841 decls   253 var()   588 literal   30% adoption
radius   336 decls   170 var()   166 literal   49% adoption
font-size                66 distinct values
```

### Duplicate cross-file selectors (3+ stylesheets)

```
4x  .atmosphere-base      base, login, profile, shelf      z-index: -2 / -3 / -4 / var(--z-below)
4x  .particle-field       base, login, profile, shelf
3x  .ambient-orb          profile, shelf, tale
3x  .comment-action-btn   components, reader, tale
3x  .comment-replies-list components, reader, tale
```

### Heading levels (first 10, rendered)

```
index       1,4,2,2,3,2,2,2      skip 1->4
library     1,3,3,3,3,3,3,3,3,3  skip 1->3
shelf       1,3                  skip 1->3
profile     1,2,2,2,4,4,4,4,4,4  skip 2->4
settings    1,2                  ok
toc         1,2,3,3,3,3,2,3,4,4  ok
contribution (no headings)
```

### 13.7 Glass surfaces: review remediation (2026-12-12)

A review of 13.6 found the branch had swept the visible slabs but left three
reachable ones behind aliases the token flip never touched, and two lint rules
whose blind spots would have let the next slab through silently.

| Finding                                                                                                                                | Fix                                                                                                                                                                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home cards and the home CTA box painted `--card-elevated-bg: var(--grey-900)`, an alias outside the flipped set                        | transcendental value is now `rgb(var(--light-rgb) / 0.06)`; the existing 20px blur on `.home-tale-card` finally has something to blur                                                                                |
| `.atelier-manuscript-pane` ended its gradient stack with `var(--bg-base)`, so the largest pane on the writing page was still the floor | ends with `rgb(var(--bg-base-rgb) / 0.45)`                                                                                                                                                                           |
| `--footer-bg: #020204` cut the atmosphere off at the page bottom                                                                       | `rgb(var(--light-rgb) / 0.04)`                                                                                                                                                                                       |
| Rule 1 matched per line, so a wrapped `background:` value was invisible to it, and it ignored raw `rgb(... / 0.95)` compositions       | rewritten to scan declaration by declaration over a brace-tracked prelude stack, with comments blanked first (an apostrophe in prose used to derail the scanner), covering opaque aliases and compositions `>= 0.85` |
| Selector recovery took the last line before the brace, so a multiline selector list or a `@media` wrapper mis-attributed the theme     | the full prelude chain is carried, and exemptions match against it                                                                                                                                                   |
| Rule 2 checked six tokens, the first definition only, and ignored gradient and alias tokens                                            | thirteen tokens, every definition, plus literal `rgb(...)` opacity                                                                                                                                                   |
| `.skip-link` had been left exempt while its fill went translucent, so a keyboard focus target over cover art could vanish              | fill is `rgb(var(--bg-base-rgb) / 0.92)`; the exemption now has a reason and a ratchet                                                                                                                               |
| The toast alpha edit was dead code behind a later `!important`                                                                         | removed rather than left to mislead                                                                                                                                                                                  |
| Placeholders in `.input-mythic` and `.home-search__input` sat at ~1.7:1                                                                | `var(--text-muted)`, matching contribution                                                                                                                                                                           |
| `.info-tooltip-box` 0.95 and `.chronicler-letter-card` gradient were still slabs                                                       | 0.65, and a 0.72-to-0.55 well. The `.shelf-card .options-menu` fill turned out to be dead behind a later `!important`, so it was deleted rather than retuned                                                         |
| Five alpha rungs were referenced but never defined                                                                                     | `--a-12/16/24/60/80` added; every declaration that used them had been dropped at computed-value time                                                                                                                 |

Scrims stay dark and are now declared: card image wraps, the tale hero gradient,
the pill over a relic thumbnail, the hero glow fading into the floor, the
atmosphere's own ground layer, and the two dialog overlays. Exemptions are
evaluated per selector-list branch, so `.card, .skip-link` cannot borrow the
skip link's opacity, and the ratchet counts only exemptions that still cover a
real opaque fill.

Both rules were verified by negative test against a probe stylesheet that was
then deleted: a multiline `background: var(--grey-900)`, a raw
`rgb(3 3 5 / 0.99)`, an `@media`-nested fill, `rgb(var(--bg-overlay-rgb) / 0.95)`,
`var(--grey-900) !important` and a mixed `.probe, .skip-link` list all fail;
a `@keyframes` percentage block and a `[data-app-theme='light']` rule do not.
