# App Shell Design — Build-Time Shell Template (Approach A)

Date: 2026-12-12
Status: Draft v3 — builder-checked and owner decisions locked (library A2, boot gate B2); awaiting owner approval.
Decisions made with owner: profile is a child page; bottom-bar canonical id is `#app-dock`; approach A (build-time template); library swap-root A2; boot-curtain head gate B2.

## Intent and why

TaleTranscend is an MPA: 10 page entries plus 11 generated error pages, built independently by Vite (`vite.config.js:140` maps `PAGES` to one Rollup input each). There is no shared layout file. Today the top bar and bottom bar exist only as JS-built strings injected by `initNav()` (`src/ui/components/nav/nav.js:51-93`, markup from `buildNav()` in `nav.templates.js:522-589`).

Problems this design fixes:

- Cold load flashes: the shell mounts after the page's first paint; the boot curtain masks most of it, but the injection itself is a visible DOM insertion.
- Per-page wiring: each shell page must remember to call `initNav()` (`home.js:31`, `library.js:30`, `toc.js:43` — toc's inside `initTOC()`, re-invoked on every soft-nav route init); forgetting or misclassifying breaks the shell silently.
- Classification drift: `src/utils/routes.js:6-11` declares `shell: 'app'` for home, library, profile, toc, but profile never calls `initNav()` (only `initGlobalPaletteShortcut` + `initPageReveal`, `profile.js:9,53-54`) and is e2e-tested as a child (`e2e/specs/child-pages.spec.js:8`). Same page, two chromes depending on entry path: direct load = child; soft-nav inbound passes the guard (`profile.html:203` `#main-content`; `routes.js:71-81`; `isSmallChange` `routes.js:204-206`) so shell chrome persists around profile content.
- Naming holes:
  - Library: `library.html:167` has `<div id="main-content" class="library-layout …">` wrapping sidebar and `<main id="library-main">` (`library.html:281`), so the router guard passes both directions and soft-nav does NOT always degrade — the real breakage is tag/class divergence (home `<main>` receives the div's `innerHTML`/`className`), `scrollTop` reset hitting the non-scrolling wrapper instead of the inner `.scroll-container`, and modals at `library.html:499-595` sitting outside the wrapper (close `497`) so inbound soft-nav loses them. See §Library swap-root (decision A2).
  - E2E asserts `#app-dock` (`child-pages.spec.js:23`), which never exists in the DOM today (real id `#mobile-dock-container`) — vacuous assertion.
  - `settings.html` is absent from `ROUTES` (`routes.js:27-123`) and works only because unknown routes default to standalone (`routes.js:166-169`).
  - `initNav()`'s guard returns if _any_ of its four nodes exists (`nav.js:56-62`), so a partial mount is unrecoverable (and `initAppTheme()` runs before the guard, `nav.js:53`).
  - Three vocabularies (`app`/`standalone`, parent/child, immersive) describe one split; `docs/CONVENTIONS.md` documents none of it; 11 generated error pages in `PAGES` (`vite.config.js:43,47-59`) are absent from the registry except 404.
  - Docs go stale already: `ARCHITECTURE.md:5,19-23` ("no client router") and `AGENTS.md:7` ("No client-side SPA router") are contradicted by the existing softNavigate (`router.js:235`); `ARCHITECTURE.md:242` says 11 entries vs 21 in `PAGES`. This design corrects those sentences rather than repeating them.

Goal state:

- One `shell.html` template is the single source of truth for shell chrome **in body**: boot-curtain div, atmosphere (`.atmosphere-base` + `.particle-field` only — no ambient orbs on any shell page; orbs live only on profile/shelf/tale), skip link, toast hub, `#app-nav` (top bar), `#app-dock` (bottom bar), floating notifications, command palette. Copy from the shell pages verbatim; no redesign. The boot-curtain **head gate** (style + 1500ms fallback + noscript, `index.html:63-148`) is a separate `<head>` concern — see §Boot curtain (decision B2).
- Shell pages (index, library, toc) contain only their own `<head>` assets (the head gate is injected — §Boot curtain) and `<main id="main-content">`. They never contain shell markup and never call `initNav()`; entry JS calls `hydrateNav()` instead.
- On cold load, the shell is in the first HTML paint. On same-shell soft navigation, the shell persists untouched; only the swap root's contents change (see §Router reality).
- Child pages (profile, shelf, tale, contribution, reader, login, settings, error pages) are untouched by the template and keep their own headers and `.btn-back-pill` controls.

Non-goals: no SPA rewrite; no change to the responsive rule (viewport width, see below); no change to the router's swap steps beyond the contract it already assumes; no redesign of nav visuals or copy.

## Constraints

- Vite MPA (Vite `^7.3.1`): independent entries, `root: src/views`, `appType: 'mpa'`. Firebase Hosting serves static files; no server-side includes at request time. Any shared chrome must be inlined at dev/build time.
- `transformIndexHtml` is the injection hook (serve + build, every MPA entry). `hierarchicalRoutesPlugin` (`vite.config.js:61-85`) is `configureServer` middleware rewriting `req.url` before the file is served/transformed, so injection order is safe. No existing `transformIndexHtml` in the repo (`vite.config.js:158-160`). Tailwind scanning hazard is settled by `base.css` `@source '../../**/*.{js,ts,html}'` (`AGENTS.md:52`, `ARCHITECTURE.md:196-199`), which covers a new `src/views/shell.html`. An `transform`-hook alternative is strictly less idiomatic; not used.
- `ARCHITECTURE.md` records the MPA decision (per-page entries, tale-page SEO, no _SPA_ router). Approach A preserves MPA entries; the limited shell soft-nav router already exists and is acknowledged, not introduced here.
- Responsive rule is viewport width, not device resolution: primary links hide below 1024px (`nav.css:550-551`), dock hides at/above 1024px (`nav.css:658-662`). The top bar is always present; the dock is added on narrow screens. "According to resolution dimensions" means these existing width breakpoints, unchanged.
- Persistence boundary: the shell persists only within one document's lifetime. Cold load, refresh, first visit to a route in a session (forces full reload, `router.js:248-254`, click path `423-425`), and any navigation to/from a child page is a full reload that re-inlines the shell. "Shell stays" means: one owner mounts it once per document; same-shell soft-nav never re-mounts.
- Body layout: home/library bodies are `h-screen overflow-hidden` (`index.html:153`, `library.html:151-153`); toc is `min-h-screen` (`toc.html:151`). The router **does** swap `body.className` (preserving `.booted`, `router.js:330-335`), so differing body modes are handled today and stay handled. (Earlier draft claimed otherwise — corrected by builder check.)
- PWA precache includes HTML (`vite.config.js:184` globPatterns), emitted flat (`vite.config.js:89,140`); per-file ceiling 4 MB (`vite.config.js:188`) with cleanup (`189`). Shell duplication is a few KB/page (markup `nav.templates.js:522-589`); no ceiling risk. `shell.html` is not in `PAGES` so it is never emitted/precached. Accepted cost: shell bytes × 3 shell pages.
- Vitest jsdom tests currently call `initNav()` against synthetic DOM. They move to the hydrate contract (see §Tests).
- Escaping (`CONVENTIONS.md:45-54`): template content is static config only (no user data), so the sanitize layer is not engaged. Test colocation (`CONVENTIONS.md:130-132`) constrains the guard test to `__tests__/`.

## Approaches considered

**A. Build-time shell template (chosen).** A `shell.html` template file holds all shell chrome between marker comments. A Vite plugin (`transformIndexHtml` hook) inlines it into shell pages at dev and build time. `nav.js` hydrates: it assumes the markup exists and wires listeners, icons, and auth. Pages contain no shell markup and no `initNav()` call. Trade-offs: dev/build parity must be proven (plugin runs in both); PWA precache grows by duplicated shell bytes; Vitest contract changes; `hierarchicalRoutesPlugin` dev rewrites must not break injection order (verified safe). Benefits: single source of truth for chrome; shell in first paint; "pages never inject nav" achieved literally; naming standardized in one place.

**B. Keep JS injection, fix holes.** `initNav()` keeps building the shell; fix library root, profile classification, settings registry entry, `#app-dock` rename, guard tests. Smallest safe diff; shell still JS-injected on cold load; per-page `initNav()` call remains as a convention nothing enforces. Rejected because the owner explicitly wants pages to not inject nav, and B leaves the drift mechanism intact. (Note: B's Ctrl+K "fix" — wiring standalone pages — is unnecessary; see §Ctrl+K.)

**C. SPA rewrite.** One HTML entry serves all pages; shell mounts once ever. Rejected: contradicts the recorded MPA decision in `ARCHITECTURE.md`; rewrites all 10 entries plus Firebase rewrites; largest cost by far.

## Design

### Shell template

New file `src/views/shell.html` — a partial, not a Vite entry (not in `PAGES`). Body-inserted content, in order:

1. Boot curtain div (`#app-boot-curtain`) — copied from `index.html:155-159` (identical in library/toc). Its head gate is separate — §Boot curtain.
2. Skip link (`href="#main-content"`) — fixes toc's broken `#toc-main` (`toc.html:159`; main is `#main-content` `toc.html:164`) and library's `#library-main` (`library.html:161`).
3. Atmosphere block (`.atmosphere-base` + `.particle-field` only, `index.html:163-164`) — no ambient orbs (none on shell pages).
4. Toast hub: `<div id="mythic-toast-hub" class="toast-region" role="region" aria-live="polite">` (canonical `toast.js:13,38-47`). Today shell pages have no canonical hub: index has legacy `#reader-toast-container.toast-region` at body end (`index.html:507-513`), library/toc have none; `toast.js:21-34` lazily creates `#mythic-toast-hub` or adopts/renames the legacy id (`25-26`). Template provides the canonical hub; `index.html:507-513` deleted.
5. `<header id="app-nav">` — rendered guest-state output of `buildNav()`'s header (`nav.templates.js:527-580`): brand, `.nav-primary` desktop links, `.nav-actions` user menu. **No active classes / `aria-current`** — active state is runtime-computed (`getCurrentPage()`, `nav.templates.js:523-524,22-35,297-298`); `hydrateNav()` calls `updateNavActiveLinks(location.href)` after attaching listeners (correct on cold load and toc re-init). Preserve the nested duplicate `#nav-user` verbatim (`nav.templates.js:573` outer + `252-258` skeleton) so the `updateNavUser` outerHTML swap (`nav.interactions.js:507`) is unchanged. Copy rendered output (hrefs already `resolveHref`-resolved, `nav.templates.js:23,124`), not raw template literals.
6. Floating notifications (`#nav-notifications-container`, `buildNotifications()` `324-365`, mounted `nav.js:74`).
7. `<div id="app-dock">` — `buildMobileDock()` (`nav.templates.js:296-306`, wrapping mount `582-586`), renamed from `#mobile-dock-container` (§Naming). Inner `.mobile-dock` class retained so CSS keeps working.
8. Command palette (`#nav-command-palette`, `buildCommandPalette()` `423-508`).

Also **not** in the template (runtime-created, stay as-is): scroll-to-top button (`scrollToTop.js:22-34`), router progress bar (`router.js:140-155`).

Marked with `<!-- shell:start -->` / `<!-- shell:end -->` (body segment) and `<!-- shell-head:start -->` / `<!-- shell-head:end -->` (head-gate segment, §Boot curtain B2). The template file itself is never served as a page. Run `format` on `shell.html` so `npm run verify` passes.

After templating: delete aggregate `buildNav()` + its import (`nav.js:27,67`); keep sub-builders still used at runtime (`buildAuthenticatedUser`, `buildBrandMark`, `buildCommandPalette` for `nav.global.js:32`, etc.); retarget `nav.templates.test.js:195-244` at `shell.html`.

### Boot curtain head gate — DECISION B2 (owner-locked)

The gate (CSS ~`index.html:86-106`, 1500ms fallback script `131-148`, noscript) lives in `<head>`, not the body. A body-inserted template cannot provide it. Alternative B1 (keep gate duplicated in all 3 shell pages, template provides only the curtain div) and B3 (gate inside body template segment — validator-hostile, parses after head resources) were considered and rejected by the owner.

**B2 (chosen):** the plugin injects the gate (style + fallback + noscript) into `<head>` of the 3 shell pages via `transformIndexHtml` tags; pages delete their copies. True single source with pre-paint guarantee in dev+build.

**Gate source of truth:** before switching, verify the 3 gates are byte-identical. If they are, extract one canonical gate into `shell.html` (marked `<!-- shell-head:start -->` / `<!-- shell-head:end -->`) and delete the per-page copies. If they differ, the difference is a bug to reconcile first: unify to the `index.html` gate (the reference copy) in the extracting commit — do **not** fall back to B1 silently; if unification is impossible without behavior change, stop and surface it. Implementation step: a one-time script compare (not committed) or manual diff; the result is recorded in the implementation commit message.

**Plugin fail-fast:** the handler asserts exactly one `<head>` insertion point in each shell page and throws if the marker/gate segment is missing or duplicated — a missing gate must fail the build loudly, never silently ship a page without FOUC protection.

### Vite plugin

New small plugin in `vite.config.js` (alongside `hierarchicalRoutesPlugin`, reusing its pattern):

- `transformIndexHtml: { order: 'pre', handler }`, matching on `ctx.filename` basename against the 3 shell files; re-reads `shell.html` per call (dev freshness); extracts marker segments; inserts body segment after `<body[^>]*>` and head-gate segment into `<head>` (B2), each with assert-on-one-replacement (fail-fast — §Boot curtain).
- Child pages are not touched (no injection, no stripping).
- Fetch path: soft-nav fetches served HTML that already includes the shell. The router reads the swap root, stylesheets, title/meta from the fetched document and ignores shell markup (§Router reality). No stripping needed. (Optional later optimization: strip on fetch to save bytes — out of scope.)
- Dev parity: `transformIndexHtml` runs in both `serve` and `build`; the same transformed HTML is what the router fetches in dev. `hierarchicalRoutesPlugin` rewrites URLs in `configureServer` middleware before Vite serves the file; injection happens after, on the HTML transform. Order-safe (verified).

### nav.js hydrate contract

`initNav()` becomes `hydrateNav()` (no alias — there must be no caller of the old name after the change):

- Precondition: all four template ids exist (`#app-nav`, `#app-dock`, `#nav-command-palette`, `#nav-notifications-container`) — check all four, not only `#app-nav`. If any is absent, log a warning and return — do not build. A missing template is loud, not silent.
- Actions: `initAppTheme()` (before the hydrated guard, as today `nav.js:53`), then guard, icon rendering, `attachGlobalListeners()`, auth subscription, `updateNavActiveLinks(location.href)`. It no longer inserts HTML.
- Guard: return early only if already hydrated (module flag / `data-hydrated` on `#app-nav`). The any-of-four early-return (unrecoverable partial mount) is gone because the code no longer creates partial DOM.
- `destroyNav()`: keep removing the four nodes (renamed dock id) — zero production callers today (only def `nav.js:105` + `nav.test.js:46`), so this preserves the `directives/navigation_routing_and_sitemaps.md:87` contract and the test contract; tests rebuild DOM per test (`nav.test.js:28`). Reset the hydrated flag. (If a future SPA teardown needs detach-only, that is a new decision.)

Call-site replacement in place: home/library top-level (`home.js:31`, `library.js:30`), toc inside `initTOC()` (`toc.js:41-44`, re-invoked on every soft-nav route init — hydrate must be idempotent there, which the guard provides).

### Page entries (shell pages)

`index.html`, `library.html`, `toc.html`:

- Remove duplicated boot-curtain div, atmosphere, skip link (template provides them). Remove index's legacy toast div (`index.html:507-513`). Head gate copies deleted (plugin injects — §Boot curtain B2).
- Swap root: exactly one element with `id="main-content"` per shell page (guard test enforces). Home/toc already comply (`index.html` main `#main-content`; `toc.html:164`). Library per §Library swap-root (A2): wrapper `div#main-content` → `<main id="main-content">`, inner `main#library-main` → `<div id="library-main">`; move modals `library.html:499-595` inside the swap root (before its close at `497`) else inbound soft-nav loses them.
- Remove `initNav()` calls; entry JS calls `hydrateNav()`.
- Body classes stay per page; router swaps them (§Router reality), so differing body modes remain correct.

### Library swap-root — DECISION A2 (owner-locked)

Today: wrapper `div#main-content.library-layout` (`library.html:167`) > sidebar + `main#library-main.scroll-container` (`281`). A naive rename ("`#library-main` becomes `#main-content`") is unbuildable as written because the id `main-content` already exists on the wrapper; a clean rename (A3) also breaks hooks (`library.js:112` pagination scroll — fallback `window.scrollTo:116` inert under `h-screen overflow-hidden` body `library.html:151-153`; `library.css:248,257,264`; `scrollToTop.js:52,77,119`). No e2e/unit references to `library-main` exist (grep). Alternatives A1 (keep div wrapper as swap root — violates the single-`<main>` goal literally; router scroll-reset hits the non-scrolling wrapper) and A3 (rename inner scroller — cleanest semantics, highest churn/risk to flex/padding layout and any external `#library-main` deep link) were considered and rejected by the owner.

**A2 (chosen):** wrapper becomes `<main id="main-content" tabindex="-1">`; inner becomes `<div id="library-main" class="scroll-container" tabindex="-1">`, retaining the id purely as a scroll hook. Single landmark = swap root; every existing JS/CSS `#library-main` hook works verbatim. Accepted costs: skip-to-wrapper lands sidebar-first (fixable later with a per-page skip override if a11y testing demands it); `library-main` name labels a div.

Regardless of the pick (already true under A2): move modals `library.html:499-595` inside the swap root (before its close at `497`) else inbound soft-nav loses them.

### Registry fixes (`src/utils/routes.js`)

- Profile: reclassify `shell: 'standalone'`, remove its `load`/`init` soft-nav hooks (`routes.js:71-81`). Matches its direct-load child behavior and e2e.
- Settings: add explicit route following the shelf pattern (`routes.js:95-101`): `settings.html`, standalone, `navActive: 'settings.html'`, no load/init. No longer relies on the unknown-route default.
- Error pages: one entry replacing the 404 entry (`routes.js:117-122`), regex `^/(400|401|403|404|405|408|429|500|502|503|504)(\.html)?/?$` mirroring `vite.config.js:43-44`, standalone. (No 501 exists; earlier draft's "500–504" was wrong.)
- Shell membership is now exactly: index, library, toc. One vocabulary: `app` (shell) vs `standalone` (child). "Parent/child" and "immersive" retired from code comments in `routes.js`/`router.js`/`child-pages.spec.js` header, replaced by shell/standalone. Documented in `docs/CONVENTIONS.md` (see §Docs).
- `isSmallChange` logic unchanged. First-visit-in-session full reload (`router.js:248-254`) is by design and unchanged.

### Naming standardization

Bottom bar id: `#mobile-dock-container` → `#app-dock` everywhere. Complete grep-verified reference set:

- `nav.templates.js:583`, `nav.js:58,116`, `nav.css:639,659,665-666,1320` (note: `nav.css:681` is the retained `.mobile-dock` class, not an id selector — do not rename), `router.js:102`, `routes.js:7` (comment), `src/assets/css/pages/shelf.css:8`, `src/assets/css/pages/contribution.css:11` (hide-rules retarget to `#app-dock`), `e2e/specs/mobile-dock.spec.js:31,40,49,56,62,93`, `nav.test.js:35`, `nav.templates.test.js:219`, `nav.interactions.test.js:72`, `router.test.js:25,109-110`, `directives/navigation_routing_and_sitemaps.md:85,87,112,115` (body-append rule → template direct-body-child; teardown id).
- CSS class `.mobile-dock` and item classes stay (visual contract unchanged); only the container id changes.
- E2E `child-pages.spec.js:23` assertion `expect(page.locator('#app-dock')).toHaveCount(0)` becomes meaningful instead of vacuous. `#app-nav` unchanged.

### Ctrl+K — no change needed (correction)

Earlier draft claimed the palette shortcut was wired only on profile. False: `initPageReveal()` calls `initGlobalPaletteShortcut()` internally (`src/utils/navigation.ts:145-160`, call at `158`), and every entry calls `initPageReveal` — home `home.js:30`, library `library.js:30`, toc `toc.js:32`, profile `profile.js:53`, shelf `shelf.js:31`, tale `tale.js:43`, contribution `contribution.js:41`, settings `settings.js:1843`, reader `reader.js:90`, login `login.js:47`, errors `error.js:20`. `profile.js:54` is a redundant second call no-oped by the flag (`nav.global.js:11,58`). On shell pages the capture-phase handler (`nav.global.js:61-71`) already pre-empts the bubble handler (`nav.interactions.js:254-257`); these are the only two Ctrl+K handlers — no conflict. Palette styling stays lazy via `nav.global.js:26`; do **not** add static `@css/nav.css` imports to standalone entries (preserves `child-pages.spec.js:26-35`). Optional cleanup: delete redundant `profile.js:54`.

### Router reality (contract the template must satisfy)

Soft-nav (repeat visits, shell↔shell only) does more than swap one div (`router.js:189-378`). It: preloads+appends missing stylesheets from the fetched head, never removing old ones (`189-223,295`); preloads route JS via `targetRoute.load()` (`300-308`); swaps swap-root `className`+`innerHTML` (`312-313`); syncs title (`316-318`) and meta description only (`319-328`); swaps `body.className` preserving `.booted` (`330-335`); removes stray `#tale-action-bar,.floating-bar` (`338-340`); pushState (`343-346`); resets swap-root + window scroll (`349-350`); updates active links (`353`, selectors `91,102`); runs `targetRoute.init` (`369-371`); finally `initIcons()` + `initScrollToTop()` (`377-378`). Fetched `<script>` tags are never executed except via route `load()`. The template changes none of these steps; it only changes where the shell markup comes from (static HTML vs JS strings) and standardizes the swap root id.

Known unchanged limitation: old page JS teardown does not exist (router loads new init; nothing tears down old listeners/observers/auth watchers). Out of scope here; the shell contract gains hydration idempotency, not a lifecycle system.

### Docs

- `docs/CONVENTIONS.md`: new section "Shell pages" — the two shell types, the template file, the plugin, the no-page-injection rule, `#main-content` contract, `#app-dock`/`#app-nav` naming, and the guard tests that enforce them.
- `ARCHITECTURE.md`: correct the router sentences (`19-23`) to acknowledge the limited shell soft-nav router (instead of "no client router"), fix the entry count (`242`: 11 → 21 entries), and add one paragraph on the build-time shell template under the MPA discussion.
- `AGENTS.md`: correct "No client-side SPA router" (`7`) to acknowledge the limited shell soft-nav router. (Verify exact wording at implementation; this file is load-bearing.)
- `docs/FILE_INVENTORY.md`: add `src/views/shell.html`, note entry changes.
- `directives/navigation_routing_and_sitemaps.md`: dock id rename + body-append rule update (see §Naming).

### Tests / guard rails

- Unit (`nav.test.js`): hydrate against template-shaped DOM (parse `shell.html` into jsdom); assert listeners attach, auth subscribes, active links recompute; assert hydrate-without-markup warns and no-ops; `destroyNav` per-element contracts. Add `hydrateNav` to `nav.js` mocks in home/library/toc page tests.
- Unit (`router.test.js`): flip `router.test.js:46` (profile standalone) and `54-66` (profile pairings no longer small-change — update to shell↔shell pairings + profile-as-standalone cases); dock fixtures `25,109-110` → `#app-dock`; library fixture uses the A2 swap-root shape (`main#main-content` wrapper, `div#library-main` scroller).
- Guard test (new, colocated per `CONVENTIONS.md:132`): `src/utils/__tests__/shell-contract.test.js`, fs-reading views — exactly one `id="main-content"` per shell view; no `app-boot-curtain`/skip/head-gate duplicates in shell pages (covers B2's "pages delete their copies"); no `initNav(` in the three entries; every `PAGES` name covered by `ROUTES` or the error pattern.
- Unit (`nav.templates.test.js:195-244`): retarget at `shell.html`.
- E2E: `child-pages.spec.js` — `#app-dock` assertion now real; add shell-page assertions (index/library/toc render `#app-nav` + `#app-dock`) paired with the source-level guard (presence alone can't distinguish injection from template). `mobile-dock.spec.js` selectors → `#app-dock`.
- `npm run verify` (format, lint, tokens, types, tests) must pass; `lint:tokens` unaffected (no new color literals; template markup reuses existing classes — but note `lint-tokens` scans `.css` only, markup is unlinted by design).

## Files touched (expected)

- New: `src/views/shell.html`
- `vite.config.js` (plugin; `PAGES` unchanged — shell.html is not an entry)
- `src/ui/components/nav/nav.js` (hydrate contract, guard, dock id), `nav.templates.js` (template source, dock id; aggregate `buildNav()` deleted after templating), `nav.global.js` (unchanged; optional redundant-call cleanup in `profile.js:54`)
- `src/views/index.html`, `library.html`, `toc.html` (remove duplicated boot-curtain div/atmosphere/skip; library swap-root per A2; library modals inside swap root; index legacy toast div deleted; head-gate copies deleted per B2)
- `src/pages/home/home.js`, `library/library.js`, `toc/toc.js` (`initNav()` → `hydrateNav()`, in place)
- `src/utils/routes.js` (profile reclassify, settings + error routes, vocabulary, comment), `src/utils/router.js` (dock selector)
- `src/assets/css/nav.css` (dock id selectors), `src/assets/css/pages/shelf.css:8`, `src/assets/css/pages/contribution.css:11` (hide-rules)
- `src/ui/components/scrollToTop.js` — **unchanged under A2** (`#library-main` hooks retained verbatim)
- Tests: `nav.test.js`, `nav.templates.test.js`, `nav.interactions.test.js` (dock fixture `72`), `router.test.js`, `home/library/toc` page tests (mocks), new `src/utils/__tests__/shell-contract.test.js`, `e2e/specs/child-pages.spec.js`, `e2e/specs/mobile-dock.spec.js` (+ grep `nav-brand-menu.spec.js`/`nav-notifications.spec.js` for dock id at implementation)
- Docs/directives: `docs/CONVENTIONS.md`, `ARCHITECTURE.md`, `AGENTS.md`, `docs/FILE_INVENTORY.md`, `directives/navigation_routing_and_sitemaps.md`

## Left to the builder

- Exact plugin implementation details beyond the settled shape (marker format, replacement assert).
- Whether `destroyNav()` removal set includes the template nodes in production (settled default: keep removing — see §nav.js; revisit only if tests disagree).
- Error-pages registry exact regex (settled shape above; mirror `vite.config.js:43-44`).
- Guard-test details within the settled file/mechanism.
- Whether fetched-HTML shell stripping is worth adding now (default: no).
- Three-gate byte-identity check and unification (build step, §Boot curtain B2): extract the canonical gate into `shell.html`; if the gates differ, unify to the `index.html` gate in the extracting commit. Not a report-back item unless unification would change behavior.

## Risks

- Dev/build parity: if `transformIndexHtml` behaves differently in serve vs build, dev passes and prod breaks (or vice versa). Mitigation: verify both (`npm run dev` + `npm run build` + preview) before merge; e2e runs against dev server by default.
- PWA precache size: HTML grows by shell size × 3 shell pages (a few KB each). Check `npm run build` output sizes; not expected to approach the 4 MB per-file ceiling.
- Library layout: A2 changes only tag names (`div`→`main`, `main`→`div`) on the wrapper and scroller; `library.css:248-267` flex/padding rules keyed on `#library-main` keep matching by id. Visual regression check on library at mobile + desktop still required (landmark/role change can affect cascade edge cases).
- Stale PWA cache serving pre-template HTML with new JS (or vice versa): `registerType: 'autoUpdate'` + `cleanupOutdatedCaches: true` exists; verify with a hard reload after deploy. Marked as deploy-time check, not a code blocker.
- Mid-session deploy: a document loaded before deploy soft-nav-fetches post-template HTML; the router uses swap root + head assets (§Router reality), so shell markup differences cannot break the swap. Confirmed by reading `router.js:189-378`.
- Toc re-init: `initTOC()` re-runs `hydrateNav()` on every soft-nav to toc; guard must make repeat calls no-ops (settled in §nav.js). Covered by unit test.
