# App Shell Template Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the shared top bar / bottom dock a single build-time template that shell pages never inject, while fixing the shell's naming, registry and swap-root holes.

**Architecture:** A `src/views/shell.html` partial holds the body chrome (boot-curtain div, atmosphere, skip link, toast hub, `#app-nav`, `#app-dock`, notifications, palette) and later the boot-curtain head gate. A Vite `transformIndexHtml` plugin inlines it into the three shell pages at dev and build time. `nav.js` hydrates the injected markup (listeners, icons, auth, active links) instead of building HTML.

**Tech Stack:** Vanilla ES2022 + Vite 7 (MPA), Tailwind CSS, Firebase, Vitest (jsdom), Playwright, Prettier/ESLint.

**Spec:** `docs/superpowers/specs/2026-12-12-app-shell-design.md` (v3, approved). Read it alongside this plan.

## Global Constraints

- Shell pages are exactly `index.html`, `library.html`, `toc.html`. Everything else is standalone (child).
- Bottom bar id is `#app-dock`; top bar id is `#app-nav`. CSS classes `.mobile-dock*` are unchanged.
- Exactly one `id="main-content"` per shell page; it is the soft-nav swap root.
- Shell pages must not contain shell chrome and must not call `initNav(`. They call `hydrateNav()`.
- `shell.html` is not a Vite entry; do not add it to `PAGES` in `vite.config.js`.
- Template markup is static config only — no user data, no sanitize layer.
- Never write raw colour literals in `.css` (`npm run lint:tokens` fails); the head-gate `<style>` lives in `.html`, which the lint does not scan.
- Follow `docs/CONVENTIONS.md`: tests colocated in `__tests__/`, path aliases, no emojis anywhere.
- `npm run verify` (format:check, lint, lint:tokens, type-check, test) must pass at each task's end.

## Review Focus

- **Double hydration** — `initTOC()` re-runs on every soft-nav to toc; a second `hydrateNav()` must not attach duplicate listeners or a second auth subscription. Pinned in Task 4.
- **Fetched document already contains shell markup** — after a deploy, an old document soft-nav-fetches new HTML; the router must ignore the injected chrome and still swap. Pinned in Task 4.
- **Template absent** (plugin not applied, or a test page) — `hydrateNav()` must warn and no-op, never throw, so the failure is diagnosable. Pinned in Task 4.
- **Library inbound soft-nav** — the swap root must be the scroll container's ancestor, and modals must live inside it, or a visit to Library loses its dialogs and scroll resets nowhere. Pinned in Task 3.
- **Head gate missing from a built page** — must fail the build, never ship a page that flashes unstyled content. Pinned in Task 5.

---

### Task 1: Rename the bottom-bar id to `#app-dock`

**Files:**

- Modify: `src/ui/components/nav/nav.templates.js:583`
- Modify: `src/ui/components/nav/nav.js:56-62,115-118`
- Modify: `src/utils/router.js:102`
- Modify: `src/utils/routes.js:7` (comment)
- Modify: `src/assets/css/nav.css:639,658-662,665-666,1320` (do NOT touch `681-700`, the `.mobile-dock` class)
- Modify: `src/assets/css/pages/shelf.css:8`, `src/assets/css/pages/contribution.css:11`
- Test: `src/ui/components/nav/__tests__/nav.test.js:35`, `nav.templates.test.js:219`, `nav.interactions.test.js:72`, `src/utils/__tests__/router.test.js:25,109-110`, `e2e/specs/mobile-dock.spec.js:31,40,49,56,62,93`
- Modify: `directives/navigation_routing_and_sitemaps.md:85,87,112,115`

**Interfaces:**

- Consumes: nothing.
- Produces: the single container id `#app-dock` used by every later task; `.mobile-dock` / `.mobile-dock__item*` classes unchanged.

- [ ] **Step 1: Update the dock fixture and assertion to the new id so it fails first**

In `src/utils/__tests__/router.test.js:25`, change the fixture `<div id="mobile-dock-container">` to `<div id="app-dock">`; at `109-110` change both `document.querySelector('#mobile-dock-container ...')` to `#app-dock`. In `src/ui/components/nav/__tests__/nav.test.js:32-37`, assert `document.getElementById('app-dock')` instead of `mobile-dock-container`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npx vitest run src/utils/__tests__/router.test.js src/ui/components/nav/__tests__/nav.test.js`
Expected: FAIL — `#app-dock` is null / nav still mounts `mobile-dock-container`.

- [ ] **Step 3: Rename the id in the templates, mount/teardown, router, CSS and comments**

Replace every occurrence of the literal `mobile-dock-container` in the files listed above with `app-dock`. In `nav.templates.js:583` the mount wrapper becomes `<div id="app-dock">`; the inner `<nav class="mobile-dock">` is untouched. In `nav.js` keep the guard list and `destroyNav()` removal set otherwise identical. In `nav.css`, rename only the id selectors; `body.has-sidebar-open #app-dock` and `body:has(...) #app-dock` keep their behaviour.

- [ ] **Step 4: Run the unit tests again**

Run: `npx vitest run src/utils/__tests__/router.test.js src/ui/components/nav/__tests__/`
Expected: PASS.

- [ ] **Step 5: Update the remaining fixtures and the e2e selectors, then run the dock e2e**

Update `nav.templates.test.js:219`, `nav.interactions.test.js:72`, `e2e/specs/mobile-dock.spec.js` (all six lines) to `#app-dock`, and the directive lines. Run: `npm run e2e -- e2e/specs/mobile-dock.spec.js --project=chromium`
Expected: PASS — dock items still visible below 1024px, hidden above.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(nav): rename dock container id to #app-dock"
```

---

### Task 2: Make the route registry match reality

**Files:**

- Modify: `src/utils/routes.js:6-11,71-81,117-122`, append settings + error routes
- Test: `src/utils/__tests__/router.test.js:46,54-66`; new `src/utils/__tests__/routes.test.js` only if no routes test exists (check `src/utils/__tests__/` first — extend the existing one if present)

**Interfaces:**

- Consumes: `RouteShell = 'app' | 'standalone'`, `getRouteByUrl`, `isSmallChange`.
- Produces: profile and settings resolve to `shell: 'standalone'`; every error code routes standalone; shell set is exactly `index`, `library`, `toc`. Later tasks rely on this in the guard test (Task 4) and in the router fixture.

- [ ] **Step 1: Write the failing test**

```js
// in the existing routes/router test file
it('classifies profile and settings as standalone', () => {
  expect(getRouteByUrl('/profile.html').shell).toBe('standalone');
  expect(getRouteByUrl('/settings.html').shell).toBe('standalone');
});
it('registry classifies every shell page as app', () => {
  for (const p of ['/', '/index.html', '/library.html', '/toc.html']) {
    expect(getRouteByUrl(p).shell).toBe('app');
  }
});
it('routes every generated error page standalone', () => {
  for (const c of [400, 401, 403, 404, 405, 408, 429, 500, 502, 503, 504]) {
    expect(getRouteByUrl(`/${c}.html`).shell).toBe('standalone');
  }
});
it('treats profile as a large change from a shell page', () => {
  expect(isSmallChange('/index.html', '/profile.html')).toBe(false);
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/utils/__tests__/router.test.js`
Expected: FAIL — profile reports `app`; settings/error codes fall through to the unknown-route default.

- [ ] **Step 3: Edit `src/utils/routes.js`**

Profile entry: set `shell: 'standalone'` and delete its `load` and `init` properties. Add after the shelf entry:

```js
{
  id: 'settings',
  file: 'settings.html',
  shell: 'standalone',
  navActive: 'settings.html',
  match: (path) => path === '/settings.html' || path === '/settings',
},
```

Replace the 404 entry with one error entry whose `match` is `/^\/(400|401|403|404|405|408|429|500|502|503|504)(\.html)?\/?$/`. Update the file's header comment to use only `app` (shell) and `standalone` (child) vocabulary.

- [ ] **Step 4: Run the tests and the router suite**

Run: `npx vitest run src/utils/__tests__/`
Expected: PASS. If `router.test.js:54-66` asserted profile pairings as small changes, invert those assertions to `false` and add one shell↔shell pair (`/index.html` → `/library.html` → `true`).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix(routes): classify profile/settings/error pages as standalone"
```

---

### Task 3: Library swap-root A2 and modals inside it

**Files:**

- Modify: `src/views/library.html:167,281,497-595` (wrapper, inner scroller, modals)
- Test: `src/utils/__tests__/router.test.js` (library fixture), `e2e/specs/child-pages.spec.js` untouched here
- Verify visually: `src/assets/css/pages/library.css:248-267` (no edits expected)

**Interfaces:**

- Consumes: `#main-content` as the swap root (Task 4's guard test asserts one per shell page).
- Produces: `main#main-content` (wrapper, `tabindex="-1"`) containing the sidebar and `div#library-main.scroll-container` (inner scroller, `tabindex="-1"`). `#library-main` id retained — all `library.css`, `library.js:112` and `scrollToTop.js:52,77,119` hooks keep working.

- [ ] **Step 1: Write the failing test**

```js
it('library exposes one main-content wrapper whose inner scroller keeps its id', () => {
  const html = readFileSync('src/views/library.html', 'utf8');
  expect(html.match(/id="main-content"/g)).toHaveLength(1);
  expect(html).toMatch(/<main[^>]*id="main-content"/);
  expect(html).toMatch(/<div[^>]*id="library-main"/);
  expect(html).not.toMatch(/<main[^>]*id="library-main"/);
});
it('library modals live inside the swap root', () => {
  const html = readFileSync('src/views/library.html', 'utf8');
  const swapClose = html.lastIndexOf('</main>');
  for (const id of ['confirm-modal', 'copy-link-modal']) {
    expect(html.indexOf(`id="${id}"`)).toBeGreaterThan(html.indexOf('id="main-content"'));
    expect(html.indexOf(`id="${id}"`)).toBeLessThan(swapClose);
  }
});
```

The real modal ids are `confirm-modal` (`library.html:501`) and `copy-link-modal` (`:545`); both sit after the wrapper close at `:497` today.

- [ ] **Step 2: Run it to verify it fails**

Run: `npx vitest run src/utils/__tests__/router.test.js`
Expected: FAIL — wrapper is a `<div>` and the modals sit after `</div>` at `:497`.

- [ ] **Step 3: Swap the tags and move the modals**

Change the wrapper opening tag to `<main id="main-content" class="library-layout …" tabindex="-1">` and its closing tag to `</main>`. Change the inner `<main id="library-main" class="scroll-container" …>` to `<div id="library-main" class="scroll-container" tabindex="-1">` and its matching close to `</div>`. Move the modal block currently after the wrapper's close to just before it. Keep every class and attribute otherwise identical.

- [ ] **Step 4: Run the tests and check the layout in a browser**

Run: `npx vitest run src/utils/__tests__/router.test.js`
Expected: PASS. Then `npm run dev`, open `/library.html` at 375px and 1440px: sidebar, card grid, sort/filter panel width, and modal centering must look unchanged.

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "fix(library): make main-content the swap root and move modals inside it"
```

---

### Task 4: Shell template, injection plugin, hydrate contract

**Files:**

- Create: `src/views/shell.html`
- Modify: `vite.config.js` (new `shellTemplatePlugin()` in `plugins`, before `tailwindcss()`)
- Modify: `src/ui/components/nav/nav.js` (hydrate), `nav.templates.js` (delete aggregate `buildNav()` and its export)
- Modify: `src/views/index.html` (remove boot-curtain div, atmosphere, skip link, legacy toast div), `library.html`, `toc.html` (same minus toast)
- Modify: `src/pages/home/home.js:31`, `src/pages/library/library.js:30`, `src/pages/toc/toc.js:43`
- Modify: `src/pages/shelf/index.js:15` (re-export follows the rename; shelf never mounts it, so re-export `hydrateNav` or delete the re-export)
- Test: `src/ui/components/nav/__tests__/nav.test.js`, `src/ui/components/nav/__tests__/nav.templates.test.js` (retarget the `buildNav` block at `shell.html`), page-test mocks (`home`, `library`, `toc` `__tests__` that stub `initNav`), new `src/utils/__tests__/shell-contract.test.js`, `src/utils/__tests__/router.test.js`

**Interfaces:**

- Consumes: `#app-dock` (Task 1), registry (Task 2), `main#main-content` (Task 3).
- Produces: `hydrateNav(): void` exported from `@ui/components/nav/nav.js`; `shell.html` markers `<!-- shell:start -->` … `<!-- shell:end -->` and `<!-- shell-head:start -->` … `<!-- shell-head:end -->`; plugin `shellTemplatePlugin()`.

- [ ] **Step 1: Create `shell.html` from the rendered guest header**

Create `src/views/shell.html` with the head segment empty for now (`<!-- shell-head:start --><!-- shell-head:end -->`) and a body segment containing, in order:

1. `<div id="app-boot-curtain" aria-hidden="true">` with the `.boot-crest` img block, copied from `index.html:155-159`;
2. `<a class="skip-link" href="#main-content">Skip to content</a>`;
3. the atmosphere div with `.atmosphere-base` and `.particle-field` only, from `index.html:163-164`;
4. `<div id="mythic-toast-hub" class="toast-region" role="region" aria-live="polite"></div>`;
5. the `#app-nav` header, `#nav-notifications-container`, `#app-dock` and `#nav-command-palette` markup — copy the **rendered guest-state output** of `buildNav()`, not its template literals. Produce it once with a throwaway jsdom script in `.tmp/` that imports `buildNav()` and writes the four fragments; do not commit the script.

Header edits during the copy: strip `nav-link--active`, `mobile-dock__item--active` and every `aria-current` (active marking becomes runtime in Step 3). Keep the nested duplicate `#nav-user` (outer `nav.templates.js:573` and the skeleton inside) exactly as rendered — `updateNavUser` replaces it by outerHTML.

- [ ] **Step 2: Write the failing hydrate and contract tests**

In `src/ui/components/nav/__tests__/nav.test.js`:

```js
import { readFileSync } from 'node:fs';
function shellDom() {
  document.body.innerHTML = readFileSync('src/views/shell.html', 'utf8');
}
it('hydrateNav attaches auth once and is idempotent', async () => {
  shellDom();
  const { hydrateNav } = await import('../nav.js');
  hydrateNav();
  hydrateNav();
  expect(onAuthStateChanged).toHaveBeenCalledTimes(1);
  expect(document.getElementById('app-nav').hasAttribute('data-hydrated')).toBe(true);
});
it('hydrateNav warns and no-ops without template markup', async () => {
  document.body.innerHTML = '';
  const { hydrateNav } = await import('../nav.js');
  expect(() => hydrateNav()).not.toThrow();
  expect(warnSpy).toHaveBeenCalled();
});
```

Mock `@fb/index.js` and `@config/theme.config.js` the way the existing test already does. Add the idempotency case to whatever this file currently mocks for `onAuthStateChanged`.

New `src/utils/__tests__/shell-contract.test.js`:

```js
const SHELL = ['index', 'library', 'toc'];
it.each(SHELL)('%s.html keeps exactly one main-content and no injected chrome', (name) => {
  const html = readFileSync(`src/views/${name}.html`, 'utf8');
  expect(html.match(/id="main-content"/g)).toHaveLength(1);
  expect(html).not.toContain('app-boot-curtain');
  expect(html).not.toContain('id="app-nav"');
  expect(html).not.toContain('id="app-dock"');
  expect(html).not.toMatch(/initNav\s*\(/);
  expect(html).toContain('href="#main-content"'); // skip link target exists
});
it('shell.html carries every chrome id once', () => {
  /* ids: app-boot-curtain, mythic-toast-hub, app-nav, app-dock, nav-notifications-container, nav-command-palette */
});
it('every PAGES entry is registered or matches the error pattern', () => {
  /* import PAGES names by regex-reading vite.config.js; assert getRouteByUrl across them */
});
```

Add to `router.test.js`: a fetched-document fixture that already contains `id="app-nav"` and `#app-dock`, asserting the swap still succeeds.

- [ ] **Step 3: Run the new tests to verify they fail**

Run: `npx vitest run src/ui/components/nav/__tests__/nav.test.js src/utils/__tests__/shell-contract.test.js`
Expected: FAIL — `hydrateNav` is not exported; shell pages still contain chrome; `shell.html` assertions not yet satisfied.

- [ ] **Step 4: Implement `hydrateNav` and delete `buildNav`**

In `nav.js`: rename the export to `hydrateNav`. Order of operations: `initAppTheme()`; return if `#app-nav` has `data-hydrated`; if any of the four ids is missing, `log.warn('Shell template missing — nav not hydrated')` and return; set `data-hydrated`; `renderIcons()`; `attachGlobalListeners()`; subscribe to auth (unsubscribe any previous); `updateNavActiveLinks(location.href)` (import statically from `@/utils/router.js` — verify no new cycle with `navigation.ts`; if one appears, import inside the function instead). Delete `buildNav()` and its import from `nav.templates.js`/`nav.js`, keeping the sub-builders still used at runtime. Retarget the deleted function's assertions in `nav.templates.test.js:195-244` at `shell.html`. Update `shelf/index.js:15` and every page-test mock that stubs `initNav`.

- [ ] **Step 5: Add the plugin and clean the pages**

In `vite.config.js`:

```js
function shellTemplatePlugin() {
  const SHELL_PAGES = new Set(['index.html', 'library.html', 'toc.html']);
  return {
    name: 'app-shell-template',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (!ctx.filename || !SHELL_PAGES.has(path.basename(ctx.filename))) return html;
        const tpl = fs.readFileSync(r('src/views/shell.html'), 'utf8');
        const segment = (start, end) => {
          const s = tpl.indexOf(start),
            e = tpl.indexOf(end);
          if (s < 0 || e < 0 || e < s) throw new Error(`shell.html missing ${start}/${end}`);
          return tpl.slice(s + start.length, e);
        };
        const body = segment('<!-- shell:start -->', '<!-- shell:end -->');
        const out = html.replace(/<body[^>]*>/, (m) => m + body);
        if (out === html) throw new Error(`No <body> found in ${ctx.filename}`);
        return out;
      },
    },
  };
}
```

Register it in `plugins` before `tailwindcss()`. Then delete from each shell page: boot-curtain div, skip link, atmosphere block, and (index only) the legacy `#reader-toast-container` block at `index.html:507-513`. Replace `initNav()` with `hydrateNav()` in the three entry modules (toc's inside `initTOC()`).

- [ ] **Step 6: Run the tests, the dev server and the build**

Run: `npx vitest run src/ui/components/nav/__tests__/ src/utils/__tests__/` → PASS.
Run: `npm run build` → succeeds; `grep -c 'id="app-nav"' dist/index.html dist/library.html dist/toc.html` returns `1` for each.
Run: `npm run dev`, open `/`, `/library.html`, `/toc.html` at 375px and 1440px — shell present on first paint, active link correct per page, dock hidden ≥1024px.

- [ ] **Step 7: Commit**

```bash
git add -A
git commit -m "feat(shell): build-time shell template with hydrate-based nav"
```

---

### Task 5: Boot-curtain head gate B2

**Files:**

- Modify: `src/views/shell.html` (head segment fills)
- Modify: `vite.config.js` (`shellTemplatePlugin` injects the head segment)
- Modify: `src/views/index.html:63-148`, `library.html`, `toc.html` (delete gate copies)
- Test: `src/utils/__tests__/shell-contract.test.js`

**Interfaces:**

- Consumes: `shellTemplatePlugin()` body injection (Task 4), markers `<!-- shell-head:start -->` / `<!-- shell-head:end -->`.
- Produces: each built shell page contains the gate `<style>`, 1500ms fallback `<script>` and `<noscript>` exactly once, before `</head>`.

- [ ] **Step 1: Prove the three gates are identical**

Run: `git --no-pager diff --no-index --word-diff=porcelain <(sed -n '63,148p' src/views/index.html) <(sed -n '63,148p' src/views/library.html)` (use PowerShell equivalents or a temporary node script). Expected: no differences. If differences exist, diff against toc too and reconcile every page to the `index.html` gate **before** continuing; record the reconciliation in the commit message.

- [ ] **Step 2: Write the failing test**

```js
it.each(['index', 'library', 'toc'])('%s.html no longer carries its own head gate', (name) => {
  const html = readFileSync(`src/views/${name}.html`, 'utf8');
  expect(html).not.toContain('Critical Anti-FOUC Gate');
  expect(html).not.toContain('#app-boot-curtain {');
  expect(html).not.toContain('boot-pulse');
});
it('shell.html carries exactly one head gate segment', () => {
  const tpl = readFileSync('src/views/shell.html', 'utf8');
  expect(tpl.match(/Critical Anti-FOUC Gate/g)).toHaveLength(1);
  expect(tpl).toContain('shell-head:start');
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `npx vitest run src/utils/__tests__/shell-contract.test.js`
Expected: FAIL — pages still carry the gate.

- [ ] **Step 4: Move the gate into `shell.html` and inject it**

Copy `index.html:63-148` verbatim between the `shell-head` markers in `shell.html`. Extend the plugin handler: extract the head segment and insert it before `</head>` (`html.replace('</head>', head + '</head>')`, asserting exactly one `</head>`); throw if the segment is empty or the marker pair is malformed. Delete lines 63-148 from all three pages (line numbers shift after Task 4's removal — match on the `<style>`…`</noscript>` block, not numbers).

- [ ] **Step 5: Verify build output and boot behaviour**

Run: `npm run build`; then `node -e "..."` or grep: each of `dist/index.html`, `dist/library.html`, `dist/toc.html` contains `Critical Anti-FOUC Gate` exactly once and it appears before `</head>`.
Run: `npx vitest run src/utils/__tests__/shell-contract.test.js` → PASS.
Run: `npm run dev` with network throttling ("Slow 4G") on `/`: content must stay hidden behind the curtain and reveal after boot — no flash of unstyled content.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "refactor(shell): inject boot-curtain head gate from the template"
```

---

### Task 6: Documentation and directives

**Files:**

- Modify: `docs/CONVENTIONS.md` (new "Shell pages" section)
- Modify: `ARCHITECTURE.md:19-23,242` plus a shell-template paragraph
- Modify: `AGENTS.md:7` (the "No client-side SPA router" sentence)
- Modify: `docs/FILE_INVENTORY.md` (add `src/views/shell.html`)
- Modify: `directives/navigation_routing_and_sitemaps.md` (template-owned chrome, `#app-dock`)

**Interfaces:**

- Consumes: the implemented behaviour from Tasks 1-5.
- Produces: documentation only.

- [ ] **Step 1: Write the CONVENTIONS section**

Cover: the two shell types and which pages are which; `shell.html` as the single source of chrome; the plugin and its markers; the no-injection rule; the one-`main#main-content` contract; `#app-nav` / `#app-dock` naming; the guard test file that enforces all of it.

- [ ] **Step 2: Correct the architecture and agent docs**

Replace the "no client router" claims with a sentence acknowledging the limited shell soft-nav router (`softNavigate`, shell↔shell only, first visit reloads). Fix the entry count (11 → 21, driven by `PAGES`). Add one paragraph on the build-time shell template.

- [ ] **Step 3: Update the inventory and directive**

Add `src/views/shell.html` to `docs/FILE_INVENTORY.md` with its purpose and the plugin that consumes it. In `directives/navigation_routing_and_sitemaps.md`, replace the body-append rule with "chrome is template-injected, never appended by page JS" and rename the teardown id.

- [ ] **Step 4: Verify formatting and links**

Run: `npm run format:check`
Expected: PASS (run `npm run format` first if it fails).

- [ ] **Step 5: Commit**

```bash
git add -A
git commit -m "docs(shell): document the shell contract and template"
```

---

### Task 7: Whole-branch verification

**Files:** none modified (fix-ups only if a check fails).

**Interfaces:**

- Consumes: everything above.
- Produces: evidence the branch is shippable.

- [ ] **Step 1: Run the full static + unit gate**

Run: `npm run verify`
Expected: exit 0 — format, lint, tokens, types, tests all green.

- [ ] **Step 2: Build and inspect the shell pages**

Run: `npm run build`
Expected: success; `dist/{index,library,toc}.html` each contain exactly one `id="app-nav"`, one `id="app-dock"`, one `main#main-content`, and one head gate.

- [ ] **Step 3: Run the shell-related e2e suites against the preview build**

Run: `npm run preview` in one shell, then `npm run e2e -- e2e/specs/mobile-dock.spec.js e2e/specs/child-pages.spec.js e2e/specs/nav-brand-menu.spec.js e2e/specs/nav-notifications.spec.js --project=chromium`
Expected: PASS. Child pages show no `#app-nav`/`#app-dock`; shell pages show both; dock visibility flips at 1024px.

- [ ] **Step 4: Walk the shell journeys by hand**

At 375px and 1440px: home → library → toc → home (shell persists, only content changes, active link follows), home → profile (full reload, no shell), library sort panel and modal still work after arriving from home, Ctrl+K opens the palette on every page.

- [ ] **Step 5: Commit any fixes, then report**

```bash
git add -A
git commit -m "test(shell): verify shell contract end to end"
```

---

## Notes for the executor

- Do not add `shell.html` to `PAGES`; it is a partial.
- Do not add static `@css/nav.css` imports to standalone entries — palette styling stays lazy via `nav.global.js`.
- `profile.js:54` calls `initGlobalPaletteShortcut()` redundantly (`initPageReveal` already does). Leave it; removing it is unrelated cleanup.
- A soft-nav to a shell page still fetches the full document including injected chrome; the router ignores it. Do not add stripping.
