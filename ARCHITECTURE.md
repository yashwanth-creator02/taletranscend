# TaleTranscend Architecture

## Overview

TaleTranscend is a **Multi-Page Application (MPA)** built with vanilla JavaScript and Firebase. Each page is an independent HTML file with its own entry point, bundled by Vite. This approach keeps the bundle size small and avoids the complexity of a full client-side router; the only client-side navigation is a narrow soft-navigation pass between the three shell pages (`src/utils/router.js`, `softNavigate`), which swaps `<main id="main-content">` while the shared chrome stays put.

## Data Flow

```plain
[Firebase Auth] → appState.userId
       ↓
[Service Layer] → Firestore queries → Schema factories → Page state → DOM render
       ↑
[User Interaction] → Event handlers → State mutation → Firestore write / localStorage
```

## Key Decisions

### Why MPA instead of SPA?

- **Simpler mental model:** Each page loads only what it needs, reducing initial payload.
- **No router complexity:** Standard browser navigation handles page transitions. The one exception is a soft-navigation pass between shell pages that reuses the mounted chrome; it only runs once a page has been visited in the session, and every standalone page is always a full load.
- **SEO & Performance:** Better standard SEO for public tale pages and fast first-contentful paint.
- **Auth Persistence:** Firebase Auth naturally persists across standard page navigations.

### Why no frontend framework?

- **Minimal Overhead:** Vanilla JS keeps the project dependency-free and the learning curve low.
- **Imperative Alignment:** The Firebase SDK is inherently imperative; using vanilla JS allows for a direct mapping between data fetching and UI updates without a heavy abstraction layer.

### Why schema factories?

Every Firestore read passes through a factory function (found in `src/state/schemas/`) that applies safe defaults and performs type coercion (e.g., ensuring counts are numbers). This prevents `undefined` errors from propagating and makes the data layer resilient to schema changes.

## State Management

| Scope     | Location                    | Pattern                 |
| --------- | --------------------------- | ----------------------- |
| Global    | `src/state/app.state.js`    | Mutable singleton       |
| Page      | `src/pages/{page}/state.js` | Mutable object          |
| Component | Inline in render functions  | Direct DOM manipulation |

State mutations happen via direct assignment, and UI updates are triggered by calling dedicated render functions or updating text/attributes manually.

## Firebase Path Structure

All project data is nested under the root path defined in `src/firebase/paths.js`:
`v1/taletranscend/projects/v1/`

### Public Data

- `/public/data/tales/{taleId}`: Tale metadata
  - `/chapters/{index}`: Individual chapter content
  - `/comments/{commentId}`: Reader comments
  - `/reactions/{uid}`: User reactions (likes, etc.)
  - `/versions/{versionId}`: Snapshots taken on each publish
- `/public/meta/featured`: Admin-curated featured tales
- `/public/meta/stats`: Global application counters

### Private User Data

- `/users/{uid}/`
  - `preferences/reader`: User-specific reader settings (theme, font size)
  - `bookmarks/{taleId}`: List of tales bookmarked by the user
  - `drafts/{draftId}`: In-progress tales before publication
  - `readerProgress/{taleId}`: Tale-level progress
    - `chapters/{index}`: Precise chapter-level scroll position
  - `readingHistory/{taleId}`: Recently visited tales
  - `notifications/{id}`: User activity notifications
  - `achievements/{id}`: Earned user badges

## Design System

Every colour, size, radius, duration and elevation value in the app lives in
one file, `src/assets/css/tokens.css`, organised in three layers:

1. **Primitives** — raw channel triplets (`--accent-rgb: 99 102 241`) and
   scale steps (a fixed alpha ladder, a fixed duration scale). The only
   place a hex value or an `rgba()` literal is allowed to exist.
2. **Semantic** — what a value means (`--surface-2`, `--text-muted`,
   `--border-strong`), composed from primitives via the CSS Color 4
   `rgb(R G B / A)` syntax so that, for example, every one of the accent's
   fourteen opacity variants updates from a single line.
3. **Component** — values one specific part of the UI owns
   (`--nav-height`, `--reader-measure`), composed from semantic tokens.

Component and page stylesheets may reference layers 2 and 3. They must
never reference layer 1 directly, and must never contain a raw colour
literal of their own — `npm run lint:tokens` fails the build on one, with
two narrow, documented exceptions (`reader-themes.css`, which is by
definition twelve complete alternative palettes, and the theme picker's own
swatch-preview metadata in `config/theme.config.js`).

**Why this exists:** page stylesheets have independently declared their own
`:root` blocks re-defining spacing, radius and transition tokens under the
same names as the shared ones, with slightly different values, silently
overriding the shared design system for that one page only for as long as
its stylesheet happened to load last. A button or panel using a shared
class name could render with different padding, blur or timing depending
on which page it was viewed from, with no error and no visual cue as to
why. `npm run lint:tokens` exists specifically to catch a page
re-introducing this pattern before it reaches review.

If a page genuinely needs a duration, colour or spacing value the shared
scale doesn't have, the scale should grow to include it (see
`--dur-normal` and `--transition-normal` in `tokens.css` for a real
example, added because the profile page's motion needed a step the
original four-step duration scale didn't have) — not be worked around with
a page-local re-declaration of the same name.

**Contrast, 2026-11-15.** The audit's 146 light-theme failures came from two
buckets: stock Tailwind palette utilities in markup, and raw colours in page
stylesheets. Both are now closed by construction — palette utilities are gone
(`grep`-verified zero across `.html`, `.js`, `.ts`) and `lint:tokens` fails on
one, and page stylesheets contain no raw colour literal, only
`rgb(var(--token-rgb) / alpha)` compositions. Three light-theme tokens were
also re-derived because they failed AA on their own surfaces: `--success`
2.06:1, `--rune` 2.88:1, `--danger` 3.40:1. `scripts/audit-contrast.mjs`
(`npm run audit:contrast`) measures the rendered result per page and theme;
run it after any colour or theme change. It reports 0 failures on the static
shell of every page. Populated surfaces - tale cards, comment threads, chapter
bodies, bookmarks - are measured by `e2e/specs/contrast.spec.js`, which runs
against the Firebase emulators so the populated state is reachable headlessly:

```powershell
$env:VITE_FIREBASE_USE_EMULATOR = 'true'
$env:VITE_FIREBASE_PROJECT_ID = 'demo-taletranscend'
npx firebase emulators:exec --only firestore,auth --project demo-taletranscend `
  "node e2e/seed-emulator.mjs && npm run e2e -- e2e/specs/contrast.spec.js --project=chromium"
```

Both variables are required locally. `--project demo-taletranscend` only redirects the CLI; without `VITE_FIREBASE_PROJECT_ID` the app itself connects to the emulator under the real `taletranscend` project id, sees no documents, and the spec silently measures empty surfaces. CI sets both (`ci.yml`, e2e job env).

The spec skips unless the project id is `demo-*` and the emulator flag is set,
so it can never report on production data. Both harnesses share the measurement
in `scripts/lib/contrast.mjs`.

**Spacing and radius, 2026-12-11.** `lint:tokens` now also fails on a spacing
or radius literal whose value is exactly a rung of the ladder, because the two
render identically and the literal is the copy that drifts when the scale
changes. 507 declarations were migrated by `scripts/migrate-css-literals.mjs`
(dry run by default; it rewrites only exact-value matches, and refuses any
declaration mixing a literal with `calc()`/`clamp()` or a negative value).
298 literal parts remain, all of values the ladder has no rung for - `3px`,
`20px`, `1.25rem`, `1px`, `50%`, `4px`, `2px`, `5px` - so they pass by
definition: the lint reports only what it can fix, and a page that needs a new
step adds it in `tokens.css` first. The two rules share their logic in
`scripts/lib/css-token-literals.mjs`, so the codemod and the lint can never
disagree about what counts as "has a token".

**Still unguarded:** raw colour literals in markup (199 hex, 153 `rgba()`) sit
outside the lint.
Read `docs/DESIGN_AUDIT.md` (and its §13.1 remediation log) before adding a
new page stylesheet.

### Surfaces are panes

In the transcendental theme no surface is a slab: every panel, card, bar and
popover is a tint over the atmosphere with a 1px border, and the field shows
through it. Three rules keep that true:

1. **Fill from a surface token.** `--bg-elevated` (6% white) and `--bg-overlay`
   (8% white) are tints in transcendental, not paints. `--surface-1..4` add
   steps for quieter panes. `--bg-base` is the only opaque fill, and only as a
   page floor.
2. **A floating surface blurs.** Anything over live content — command panel,
   popover, dropdown, modal, toast, sort panel — carries
   `backdrop-filter: blur(var(--blur-xl))` with its `-webkit-` twin. A pane
   inside an already-blurred pane does not add a second blur; it uses a denser
   tint instead, because nested blurs re-sample the backdrop twice.
3. **Prose gets a well.** Long-form text (today only the manuscript editor's
   textarea) sits on `rgb(var(--bg-base-rgb) / 0.72)` with an inset hairline and
   no blur, so the words are never competing with the stars behind them.

`npm run lint:tokens` enforces rules 1 and the token half of 3: an opaque
surface fill, or a transcendental surface token aliased back to a grey
primitive, fails the build (`scripts/lint-tokens.mjs`, the "Surface opacity"
block). It scans declaration by declaration rather than line by line, because a
`background` whose value wraps onto the next line is exactly the shape that hid
two slabs, and it treats an `rgb(var(--bg-overlay-rgb) / 0.95)` composition as
opaque whatever route it takes.

The dark and light themes keep their opaque surfaces deliberately and are
excluded by selector; the reader and login pages own their own palettes and are
excluded by file. Image scrims are not panes and stay dark — card image wraps,
the tale hero gradient, the pill over a relic thumbnail, and the hero glow that
fades into the page floor — as are dialog scrims (`.modal-overlay`,
`.command-overlay`), the atmosphere's own ground layer, the skip link (a focus
target that must never be see-through) and the dev badge. Those seven
exceptions are declared in one `EXEMPT` map with a reason each, checked per
selector branch (a list like `body, .card` is not a floor rule) and an entry
stops counting the moment it no longer covers a real opaque fill, so the list
can only shrink.

Every `--a-NN` alpha rung a stylesheet references must exist: five were
referenced but never defined (`--a-12`, `--a-16`, `--a-24`, `--a-60`, `--a-80`),
which silently dropped their whole declaration at computed-value time — a
missing tooltip colour, a danger state with no tint.

Tailwind scans `src/**` explicitly via `@source '../../**/*.{js,ts,html}';` in
`base.css`. Do not remove it: `vite.config.js` sets `root` to `src/views`, and
without the directive every utility class written in `src/pages/**`,
`src/ui/**` or `src/services/**` is silently dropped from the build.

### Page titles and the document outline

Every page carries exactly one `h1` and declares what kind it is with
`data-title-scale`:

| Value    | Meaning                                                                                                                                                    |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `page`   | A hero title, styled by `.page-title` in `components.css` — one `--text-5xl` step for every page that uses it, so the page title is one component.         |
| `inline` | An `h1` that belongs to its context and keeps its own type: the profile's user name, the reader's article title, the login card, the error status numeral. |
| `hidden` | Screen-reader only, where the design has no title slot (the contribution editor).                                                                          |

`e2e/specs/headings.spec.js` enforces this on every page at mobile and desktop
widths: one h1, an allowlisted `data-title-scale`, no skipped heading level in
the visible outline, the h1 no smaller than any heading below it, and one shared
computed size across every `page` title. Headings rendered from JS templates
count too — a level chosen in a template is as much part of the outline as one
written in HTML.

### Atmosphere

One fixed background field for the whole app, defined once in `src/assets/css/base.css`:
`.atmosphere-base` (three nebula glows — indigo top-left, violet bottom-right, amber centre,
over `--bg-base`) and `.particle-field` (drifting star dust, two 2px dots whose `box-shadow`
paints the rest). Both are `pointer-events: none`, `contain: paint`, and sit at `z-index`
-3 / -2, so they can never create scroll overflow or intercept a click.

Pages do not re-declare either selector. The two opt-outs are the reader, which paints its
own `.atmosphere`/`.particles` inside `.reader-surface` because reader themes own their
palette, and login, which paints its own vignette and tiled starfield. The theme supplies
the colour: every value is an accent/rune/light token, so all three app themes get their
own nebula from the same rule; the light theme is dimmed to 0.32/0.35 rather than
repainted.

### Multi-Theme System

TaleTranscend features three global interface themes configured in `src/assets/css/tokens.css` and managed via `src/config/theme.config.js`:

1. **Transcendental (`transcendental`, default)**: Signature cosmic dark theme with deep obsidian floors (`#030305`), subtle cosmic gradients, and glowing warm amber runes.
2. **Midnight Dark (`dark`)**: High-contrast charcoal obsidian theme (`#0b0d13`) with electric indigo highlights and silver typography.
3. **Illuminated Light (`light`)**: Authentic mythic archival parchment theme (`#f7f5f0`) with ivory surfaces, warm slate borders, and imperial dark slate ink typography.

Every HTML entry point (21, listed in `PAGES` in `vite.config.js`) employs a synchronous `<head>` script to eliminate visual flash during boot. On the three shell pages the critical anti-FOUC gate `<style>` block, its 1.5 s fallback and its `<noscript>` twin come from the `shell-head:*` segment of `src/views/shell.html`, injected into `<head>` by `scripts/vite-plugin-shell-template.mjs`; every other page carries its own copy. Theme changes in Settings synchronize across active tabs via the `storage` event.

### Shared chrome template

The header, mobile dock, notifications trigger, command palette, toast hub, skip link, atmosphere and boot curtain are defined once, in `src/views/shell.html`. A Vite `transformIndexHtml` plugin inlines the `shell:*` and `shell-head:*` segments into `index.html`, `library.html` and `toc.html` at dev and build time; those views contain only `<main id="main-content">` and their own page assets. `hydrateNav()` in `src/ui/components/nav/nav.js` attaches behaviour to the already-rendered markup instead of injecting it, so the chrome is in the first paint and persists across the shell-to-shell soft-navigation pass. Profile, shelf, tale, reader, settings, login, contribution and the error pages are standalone: they own their chrome and always load as full documents. `src/utils/__tests__/shell-contract.test.js` enforces the contract.

### Cross-document page transitions

Standalone child pages load as full documents, but entry and exit are animated with cross-document View Transitions instead of a hard cut: entering slides the child in over the current page (forward), Back slides it out to the right above the destination (back). Both documents opt in with `@view-transition { navigation: auto; }` in `src/assets/css/base.css` (inside `prefers-reduced-motion: no-preference`; every entry page already loads `base.css` via its page JS). Direction is stamped as `<html data-nav-dir="forward|back">` by a parser-blocking head script, `src/utils/nav-direction-inline.js`, which `scripts/vite-plugin-shell-template.mjs` inlines into every page's `<head>` before first paint - the only point early enough to influence the browser's new-page snapshot. It reads `navigation.activation` entry indices on traverses (lower index = back), treats a push as forward, leaves `replace` unstamped (the index does not move, so direction is unknown and the default cross-fade plays), and lets a `tt-nav-dir` session flag (written by `markNextNavigationBack()`) win for pushes that are semantically back, e.g. `safeNavigateBack`'s deep-link fallback; the flag is consumed on read. Both back paths - `safeNavigateBack` and the reader's `goBackToTale` - delegate to `navigateBackTo()` in `src/utils/navigation.ts`, which owns the traversal-vs-push decision, so they cannot drift apart. `#app-nav`/`#app-dock` carry `view-transition-name` on shell pages only, so the chrome does not flicker; during same-document soft navigation `router.js` clears `data-nav-dir` and sets `data-soft-nav`, which drops those names so Home/Library/TOC keep their original single-root cross-fade. Two things that would fight the browser's snapshot are handled: the manual opacity fades in `router.js`/`navigation.ts` are skipped where `'PageSwapEvent' in window`, and the boot gate reveals at `DOMContentLoaded` for same-origin internal navigations only where `'PageSwapEvent' in window` (cold loads and browsers without cross-document transitions keep the curtain and its 1.5 s fallback). That gate exists once, in `src/utils/boot-gate-inline.js`, and the same plugin inlines it into every page; `focusAfterCrossDocumentEntry()` then moves focus to `main#main-content` so keyboard and screen-reader users start at the new content. Where cross-document transitions are unsupported the behaviour is exactly the previous normal load. `e2e/specs/child-transitions.spec.js` covers the direction stamps, the deep-link flag path, a real card click, a slow-data reveal, cold loads and reduced motion.

### Service status and quota exhaustion

The Firebase Spark daily allowance (50,000 Firestore reads / 20,000 writes per day, resets 00:00 Pacific) surfaces as `resource-exhausted` (Firestore, unprefixed) or `auth/quota-exceeded`; `detectQuotaStatus()` in `src/utils/service-status.ts` recognises these with a phrase rule (Firestore's `Quota exceeded` message) plus an optional `serviceHint` from page controllers, and `routeError()` hands them to `/status.html` instead of the generic `/429` page. The status page is a standalone, noindex document generated by `scripts/generate-error-pages.js` from `STATUS_PAGES`, and its controller (`src/pages/status/status.js`) deliberately imports no Firebase module so it renders while the backend is refusing requests. The hand-off and the once-per-service-window guard live in sessionStorage (`tt_quota_context`, `tt_quota_shown`); Cloud Storage is not covered because it requires Blaze and the app does not use it. `/status` is rewritten in `vite.config.js` (through `scripts/lib/clean-urls.mjs`), `firebase.json`, and `vercel.json`; `e2e/specs/status-page.spec.js` and `src/utils/__tests__/service-status.test.ts` cover it.

## Security Model

- **Auth:** Every visitor is signed in anonymously by default so data has an owner without a sign-up wall; Google, email and guest sign-in give a durable identity (ADR 0005). Anonymous sessions are real authenticated users to Firestore rules, so a rule that says "any authenticated user" includes them.
- **Ownership-based:** Security rules (defined in `firestore.rules`) ensure users can only modify their own drafts, bookmarks, and progress.
- **Public reads:** Published tales, chapters, comments and user profile documents are readable by anyone, signed in or not (`allow read: if true` / visibility checks, see `firestore.rules`). Do not store anything in them that should be private, including contact details.

## Testing Strategy

| Layer                   | Tool       | Coverage Target |
| ----------------------- | ---------- | --------------- |
| **Schema factories**    | Vitest     | 100%            |
| **Utilities**           | Vitest     | 80%             |
| **Services (mocked)**   | Vitest     | 60%             |
| **Critical user flows** | Playwright | Core paths      |

## Known Limitations

1. **No server-side rendering (yet):** Tales are only discoverable by direct link if pre-rendered or indexed via dynamic metadata.
2. **No real-time updates:** The library and comments use batched fetching to optimize costs and complexity.
3. **Client-side validation:** Most validation happens at the factory/UI level; production should implement server-side validation via Cloud Functions.
4. **Anonymous sessions are device-bound:** an anonymous user cannot recover their account after clearing browser data or switching device; signing in with Google or email avoids this.

## Future Roadmap

- Implement **Email/OAuth** for account persistence.
- Add **Cloud Functions** for server-side validation and automated moderation.
- Implement **SSR or SSG** for better SEO on tale detail pages.
- Add **Full-text search** using Algolia or Typesense integration.
