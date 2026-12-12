# Transcendental Glass Surfaces — Design

**Date:** 2026-12-12
**Status:** approved by the user in conversation ("do whichever is convenient, text should stay readable")

## Intent

In the transcendental (default) theme, every surface should read as a see-through pane: a faint
tint, a clearly defined edge, and the atmosphere faintly visible through it. Today most surfaces
are already translucent, but enough of them are opaque that the app reads as solid slabs on an
ambient background rather than as glass floating in one.

Text legibility outranks transparency. Where the two conflict, the text wins and the pane gets
denser, never the other way round.

## Goals

- No solid slab remains in the transcendental theme except the page floor.
- The atmosphere is visibly present _through_ panes, not only in the gaps between them.
- Every pane has a defined edge: `1px solid var(--border)` plus `--shadow-inset-hairline`, and
  `--border-accent` for the selected/active state.
- Body text keeps WCAG AA (4.5:1) and large text 3:1, measured on the rendered page, not assumed.
- One vocabulary: `.glass`, `.glass-strong`, and a new `.glass-well` for long-form text. Pages stop
  painting their own pane recipes.

## Non-goals

- The `reader` page and the `login` page. They own their worlds and keep them.
- The `dark` and `light` themes. Their values do not change; their `[data-app-theme='light']`
  overrides stay exactly as they are.
- Print styles.
- Any layout, spacing, typography or interaction change. This is a surface treatment only.
- Reworking the 100+ existing `.glass*` call sites into a renamed component layer.

## Constraints

- Colour comes from `tokens.css` only. `npm run lint:tokens` fails on a raw literal, and it will
  also be extended to fail on a new opaque fill (see Guard).
- Transcendental-only values live in the transcendental token block, so dark and light are
  untouched by construction.
- No new dependencies.
- `backdrop-filter` is expensive: 132 declarations exist already. Do not add blur to an element
  that already sits inside a blurred pane (nested blur re-samples the backdrop twice), and never
  animate it.
- Panes that were promoted with `transform: translateZ(0)` keep that promotion.
- Touch targets, focus rings, and the 44px `.btn` contract are unchanged.

## What exists today

`components.css:29` already defines the vocabulary:

| Class                                                          | Fill                                  | Border            | Blur               |
| -------------------------------------------------------------- | ------------------------------------- | ----------------- | ------------------ |
| `.glass`, `.glass-panel`, `.glass-card`                        | `--surface-gradient` (2% → 1% white)  | `--border`        | `--blur-lg` (28px) |
| `.glass-strong`, `.glass-card-strong`, `.glass-panel-elevated` | `--surface-gradient-strong` (3% → 1%) | `--border-strong` | `--blur-xl` (40px) |

`tokens.css` supplies `--surface-1..4` (2/4/6/8% white on dark), `--bg-base` (opaque floor),
`--bg-elevated` (`#07070b`, opaque), `--bg-overlay` (`#0d0d14`, opaque), `--surface-veil`
(`rgb(13 13 20 / 0.85)`).

81 declarations across 13 stylesheets paint an opaque fill. Only 18 of them are reachable in the
transcendental theme; 63 are `[data-app-theme='light']` overrides and 4 are `body`/`html` floors.
The transcendental eighteen:

| File               | Selectors                                                                                                                                                                                                                                  |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `components.css`   | `.footer-theme-control__box.active`, `.settings-modal-card` (×2)                                                                                                                                                                           |
| `nav.css`          | `.command-panel`, `.nav-notifications-popover`, and the transcendental popover override                                                                                                                                                    |
| `settings.css`     | `.settings-modal-card` (×2), `.settings-search-wrapper`, `.settings-card`, `.settings-input`, `.settings-textarea`, `.settings-avatar-preview`, `.app-theme-card`, `.theme-option-card`, `.settings-font-chip`, `.settings-account-google` |
| `contribution.css` | `.editor-layout`, `.grimoire-cover-frame`                                                                                                                                                                                                  |
| `base.css`         | `.skip-link` (a11y control), `.dev-badge` (dev-only)                                                                                                                                                                                       |
| `profile.css`      | `body` floor (exempt)                                                                                                                                                                                                                      |

## Why the theme does not already look like glass

Two reasons, and the second is the one that matters:

1. Those 18 opaque fills are the loud ones — a popover, a settings card and a modal are large
   areas, and each one is a hole in the effect.
2. The atmosphere itself is too faint to survive a pane. Its strongest glow is indigo at 8%, once,
   in one corner. Behind a 2% tint with 28px of blur, a nearly flat field is still a nearly flat
   field: the pane looks like a slightly lighter rectangle, not like glass. Making panes
   transparent without making the field present would produce a diff with no visible change.

So this work has two halves: remove the opaque fills, and give the field enough presence to be
seen through a pane — while proving text still clears AA against the brightest backdrop a token
can now sit on.

## Approaches considered

**A. Token flip only.** Redefine transcendental `--bg-elevated` and `--bg-overlay` as translucent
values and stop there. One commit, every opaque fill follows. Rejected alone: those tokens are
consumed as bare `background` declarations with no blur, so a 55–72% dark tint over text reads as
mud, not glass, and nothing gets the defining edge the user asked for.

**B. New `.pane` component layer.** Replace `.glass*` with `.pane` / `.pane--raised` /
`.pane--well` and migrate every call site. Rejected: 100+ markup edits across 11 entry points for
a rename, in the same change that alters appearance, so any regression is unattributable.

**C. Token flip plus an explicit pane pass (chosen).** Redefine the two transcendental fill tokens
so the bulk of the app turns transparent in one place, then walk the floating surfaces that consume
them bare and give each the shared glass treatment (blur plus border), then add the one missing
level — a reading well for long-form text — and raise the field enough to be seen. Small, ordered,
and every step observable in a screenshot.

## Decisions

These are the builder's contract; values are final unless a measurement in Task 6 contradicts them.

1. **Transcendental fills.** `--bg-elevated: rgb(var(--light-rgb) / var(--a-03))` (6% white) and
   `--bg-overlay: rgb(var(--light-rgb) / var(--a-04))` (8% white). Both stop being opaque, so an
   element that consumes them bare becomes a tint. `--bg-base` stays opaque: it is the page floor
   and the atmosphere's own last layer, and a transparent floor would show the canvas.
2. **Floating surfaces get the strong pane.** Anything that floats over content — command panel,
   notification popover, dropdown, modal card, tooltip, toast, sort panel — carries
   `backdrop-filter: blur(var(--blur-xl))` and `border: 1px solid var(--border-strong)`. Blur is
   what keeps 8% of white legible over live content underneath.
3. **One new level: `.glass-well`.** `background: rgb(var(--bg-base-rgb) / 0.72)`,
   `border: 1px solid var(--border)`, `border-radius: var(--radius-lg)`, and _no_ blur — for
   long-form prose only: the tale chapter body, comment bodies, and settings prose blocks. A pane
   inside a pane does not blur again (constraint 4 above); the well darkens instead. This is the
   user's "glass frame around an opaque reading well".
4. **Every pane states its edge.** Fill plus `1px solid var(--border)` plus
   `--shadow-inset-hairline`; active/selected uses `--border-accent`. A tint with no border is what
   the user called "not clearly defined".
5. **Sync check.** A transcendental pane may not sit on a `backdrop-filter` pane it is nested in,
   and no `:hover` rule may change a pane's blur.
6. **Field presence.** Raise the transcendental glows one ladder step each
   (`--a-04 → --a-05` indigo, `--a-03 → --a-04` violet, `--a-02 → --a-03` amber) and
   `.ambient-orb` opacity 0.15 → 0.18. This is a measurement-driven decision: Task 6 must show a
   visible delta through a pane _and_ 0 contrast failures, and if AA breaks the values step back
   one rung rather than the text moving.
7. **The guard.** `scripts/lint-tokens.mjs` gains a rule: an opaque surface fill
   (`--bg-base` / `--bg-elevated` / `--bg-overlay` / `--grey-900..950` / `--surface-veil`)
   reachable in the transcendental theme fails the build. Exempt: `reader.css`, `login.css`,
   `print.css`, `body`/`html` floor declarations, `.dev-badge`, `.skip-link`, and any declaration
   inside a `[data-app-theme='light']` or `[data-app-theme='dark']` selector. Without this rule the
   next late-night fix re-opens the hole, which is the same reason the colour rule exists.

## What is left to the builder

- The order in which pages are swept, as long as each page is verifiably glass at the end.
- Whether a given pane is a tint (`.glass*`) or a well (`.glass-well`) — the rule is prose versus
  chrome, and the builder applies it where the spec is silent.
- The exact blur radius on any surface that already has one; do not add a second.
- How the screenshots and measurements are captured, as long as the numbers are in the report.

## Verification

1. `npm run lint:tokens` — 0 violations, including the new opaque-fill rule.
2. `npm run audit:contrast -- --theme transcendental` (and `light`, `dark` to prove no drift) — 0
   failures.
3. `e2e/specs/contrast.spec.js` against the emulators — populated surfaces (cards, comments,
   chapter bodies) still pass, since those are the surfaces this change moves.
4. Rendered inspection per page: a pane's sampled colour differs from the field behind it, the
   nebula is visible through it, and the border is present at 1px.
5. No new scroll overflow, no nested blur, blur count in the transcendental shell stays ≤ the
   current count + the floating-surface pass.
