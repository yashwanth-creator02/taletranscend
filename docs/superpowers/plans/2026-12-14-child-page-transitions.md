# Child-Page Layered Transitions Implementation Plan

> **Status: implemented, design superseded in places.** Do not re-execute this plan as written. What shipped on `feat/app-shell-template` differs where the browser ground truth contradicted the draft:
>
> - **Direction detection (Tasks 1-2).** `getNavDirection()` / `initNavDirection()` in `src/utils/navigation.ts` do not exist. `pagereveal` fires before the deferred module runs, so the stamp moved to a parser-blocking head script, `src/utils/nav-direction-inline.js`, inlined into every page by `scripts/vite-plugin-shell-template.mjs`. Direction is stamped at first paint, not from a module `pagereveal` listener.
> - **Boot gate (Task 3).** The gate is no longer copied into each HTML template. It lives once in `src/utils/boot-gate-inline.js` and the same plugin inlines it; the error-page generator no longer carries a copy.
> - **Back consistency (Task 5).** `safeNavigateBack` and the reader's `goBackToTale` both delegate to `navigateBackTo()` in `src/utils/navigation.ts`, which owns the traversal-vs-push decision. `goBackToTale` no longer re-implements the referrer comparison.
> - **`replace` navigations** are no longer stamped forward: the history index does not move, so the direction is genuinely unknown and the default cross-fade plays.
> - **Added beyond the draft:** focus moves to `main#main-content` on a cross-document entry (`focusAfterCrossDocumentEntry()`), a persisted bfcache restore clears a stale `data-nav-dir`, and a development scan warns on duplicate `view-transition-name`s.
>
> The constraint this plan states as fact - "unsupported browsers behave identically to before" - needed one fix to hold: the curtain fast path is gated on `'PageSwapEvent' in window`, not just on a same-origin referrer.
>
> Current behaviour is documented in `ARCHITECTURE.md` (Cross-document page transitions) and `directives/accessibility_and_ui_standards.md`. Treat those as the source of truth.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make standalone child pages slide in over the shell on entry and slide out on Back, via cross-document View Transitions, without changing the MPA architecture or any routing decision.

**Architecture:** Add `@view-transition { navigation: auto; }` to the existing `prefers-reduced-motion: no-preference` block in `src/assets/css/base.css`, so every page that loads `base.css` (all 21 entries — verified: each page entry JS imports `@css/base.css`) opts in. Direction is detected once per load by a small pure helper `getNavDirection()` in `src/utils/navigation.ts`, called from a `pagereveal` listener that sets `document.documentElement.dataset.navDir`; directional keyframes in `base.css` consume that attribute. The two manual things that fight a cross-document transition — the opacity fade-out in `executeFullReload()` (`src/utils/router.js:121`) and the boot curtain — are skipped only when cross-document transitions are supported or the navigation is an internal same-origin one, so unsupported browsers keep today's behaviour byte-for-byte. Back consistency comes from `safeNavigateBack()` (already used by contribution, profile, shelf, settings): its `location.assign` fallback is a push that is semantically "back", so it sets a `sessionStorage` flag that `pagereveal` reads once and deletes. The tale page's hardcoded Library anchor gets a click interceptor calling `safeNavigateBack('/library.html')`; the reader's `goBackToTale` prefers `history.back()` when the previous entry is the tale, and otherwise marks the same flag on its push. The existing same-document soft navigation in `router.js` (`document.startViewTransition`, line 364) is untouched, and the new directional rules are scoped so they cannot change how Home ↔ Library ↔ TOC look.

**Tech Stack:** Vanilla JS/TypeScript (MPA, ES modules), Vite, Tailwind CSS (tokens from `src/assets/css/tokens.css`), Vitest, Playwright. Branch: `feat/app-shell-template` (stay on it; merge only into its parent per `AGENTS.md`).

**Spec:** The goal brief in this conversation (2026-12-14). No separate spec file exists; the brief is the source of truth and is quoted into Global Constraints below.

## Global Constraints

- Stay on branch `feat/app-shell-template`. Never commit to `main`; never merge to `main` unless the user says "merge to main" in that conversation. Every change on its own branch in principle, but the user directed staying on this branch for this goal.
- No SPA, no router rewrite, no changes to which pages are soft-navigated. Profile, shelf and settings joining soft navigation is out of scope.
- Feature-detect everything. Where `navigation.activation` or cross-document View Transitions are unavailable, behaviour must be identical to today (default fade / normal load). Nothing breaks where unsupported.
- Reduced motion: with `prefers-reduced-motion: reduce` there is no animation and the `@view-transition` rule must not apply (it lives inside the existing `no-preference` media block).
- `view-transition-name` only after feature-detecting support (`CSS.supports('view-transition-name', 'app-nav')`); named elements must be unique per page. Name `#app-nav`/`#app-dock` on shell pages only — child pages keep their own headers untouched.
- Durations 220–280ms, matching the existing 160/200ms same-document feel; do not retime the same-document fade.
- Never simplify away validation, error handling, security or accessibility basics. The `pageshow` reset of body opacity/pointer-events in `navigation.ts:347-355` stays as is.
- Single-source colours: all colours from `src/assets/css/tokens.css`. `npm run lint:tokens` must pass. No raw hex/rgba in CSS or markup; no pill shapes, no emojis, no glowing dots (project rules).
- Keep the `href` on the tale back anchor for middle-click and no-JS; the JS interceptor only handles the primary click.
- Every task runs focused checks only; the full suite runs once at the end (orchestrator rule). Reuse valid evidence; revalidate after edits.
- Keep `docs/FILE_INVENTORY.md` current in the same change whenever a tracked file is added/renamed/moved/deleted. Update `ARCHITECTURE.md` (view-transition section) and the relevant directive when behaviour changes.

## Review Focus

The five failure modes most likely to bite, most likely first. Each is pinned by a test in the owning task.

1. **Boot curtain captured as the "new" snapshot.** If an internal navigation keeps the curtain, the browser snapshots a hidden page and the transition animates to blank. → Task 3 adds the same-origin fast path in every head gate and pins it with a gate test.
2. **Cold load / refresh / external link loses its curtain.** Over-eager same-origin detection (e.g. a spoofed or empty referrer, or bfcache restore) must not show unstyled content on true cold loads, and must never leave a half-faded page. → Task 3 keeps the 1.5s fallback and the curtain for non-same-origin referrers; Task 7 checks refresh, deep link and bfcache Back by hand.
3. **Deep-link Back animates the wrong way.** `safeNavigateBack` falling back to `location.assign` is a push; without the `tt-nav-dir` flag the page slides in forward instead of out. → Task 2 (flag write + read/delete) and Task 5 tests.
4. **Same-document soft nav changes appearance.** New directional CSS leaking into Home ↔ Library ↔ TOC (where chrome already stays put) would regress the shell. → Task 1 scopes directional rules to cross-document pseudo-elements and `data-nav-dir` set only by `pagereveal`; Task 7 verifies shell nav visually and `shell-navigation.spec.js` must pass unchanged.
5. **Duplicate or mis-scoped `view-transition-name`.** A second element with the same name on one page silently breaks the transition; naming a child page's header would make it morph into the shell bar. → Task 1 names only `shell.html` `#app-nav`/`#app-dock`, behind a `CSS.supports` guard; Task 7 checks computed names per page.

Also watch: cross-document transitions time out after ~4s, so a child page whose JS-rendered content is slow may briefly show skeletons inside the slide — acceptable, but Task 7 tests every child page loads visibly.

Support note (verified 2026-12-14 against MDN `@view-transition` and caniuse `view-transitions`): cross-document `@view-transition { navigation: auto }` is Baseline 2026 — Chrome/Edge 126+, Safari 18.0+, Firefox 144+ (single-document API; Firefox 143 disabled by default). Older engines ignore the at-rule and load normally. The plan therefore needs no polyfill and no fallback animation beyond today's manual fade.

## Current state (verified against the code, 2026-12-14)

- `src/utils/router.js`: `executeFullReload()` at line 121 fades `body` opacity to 0 over 220ms (lines 127-129) before `window.location.href`. Same-document path at line 364: `document.startViewTransition(() => doSwap())` gated on `!prefersReduced`. `softNavigate()` calls `executeFullReload` for first-visit (line 252), large change (262) and failures (279, 290, 305, 377). Click interception only `preventDefault`s for small changes (433-436); first visits and large changes navigate natively.
- `src/assets/css/base.css:777-800`: inside `@media (prefers-reduced-motion: no-preference)`, `::view-transition-old(root)` (160ms fade-out) / `::view-transition-new(root)` (200ms fade-in) plus keyframes `tt-nav-fade-out`/`tt-nav-fade-in`. No `@view-transition` rule yet, no directional keyframes, no `z-index` on the pseudo-elements.
- `src/utils/navigation.ts`: `safeNavigateBack(fallback)` at line 294 — `history.back()` when same-origin non-login referrer (319-330) or soft-nav `history.state.url` (332-336), else `location.assign`/`href` fallback (339-343). Callers: `contribution.js:147`, `settings.js:92`, `shelf/interactions.js:67`, `profile.js:89` (all import from `@/utils`). `navigateTo()` at 249 also fades body opacity then sets `location.href` (275-284) — the reader uses this. `TRANSITION_DURATION_MS = 220` at line 20. `pageshow` reset at 347-355 keeps its place.
- `src/views/shell.html`: head gate (`shell-head` segment, lines 16-103) hides `body:not(.booted) > *:not(#app-boot-curtain)`, 1500ms fallback script (85-91), `noscript` twin (92-102). `#app-nav` at line 118, `#app-dock` at line 231. Inlined into index/library/toc by `scripts/vite-plugin-shell-template.mjs`.
- Every other page carries its own copy of the head gate (verified: all 21 `src/views/*.html` contain `#app-boot-curtain`): tale (lines 61-146, anchor `#btn-back-nav` at 178), contribution, login, profile, reader, settings, shelf, and 11 generated error pages. Error pages are generated by `scripts/generate-error-pages.js` (template lines 243-346 carry the same gate) — edit the template, then run `node scripts/generate-error-pages.js`; never hand-edit generated files.
- Every entry page's JS imports `@css/base.css` (verified for all 21, including `errors/error.js` and `login/login.js`), so one `@view-transition` rule in `base.css` opts every page in. No HTML `<link>` to base.css exists; do not add one.
- Tale: `src/pages/tale/tale.js` imports from `./index.js` (barrel) and `@/utils`; no back-button wiring exists today. `setupX` functions live in `src/pages/tale/interactions.js` and are re-exported by the barrel.
- Reader: `goBackToTale()` at `src/pages/reader/navigation.js:75` calls `navigateTo(taleUrl(readerState.taleId))` or `navigateTo('library.html')`. Bound to `[data-back-to-tale]` buttons at line 63. It does not check whether the previous history entry is the tale.
- Tests: `src/utils/__tests__/navigation.test.js` (has a `safeNavigateBack` block, line 335), `router.test.js`, `shell-contract.test.js`, `src/pages/tale/__tests__/`, `src/pages/reader/__tests__/navigation.test.js`. E2E: `e2e/specs/child-pages.spec.js` (asserts no `#app-nav`/`#app-dock`, back control visible), `e2e/specs/shell-navigation.spec.js`. Playwright projects: chromium, firefox, Mobile Chrome, Mobile Safari. Run focused: `npm run e2e -- e2e/specs/child-pages.spec.js --project=chromium`.

## File structure

**Create:**

- `src/utils/__tests__/nav-direction.test.js` — unit tests for `getNavDirection` and the pagereveal flag handling.
- `e2e/specs/child-transitions.spec.js` — Chromium-only E2E for slide-in/out, deep-link back, reduced motion, Firefox fallback, cold load.

**Modify:**

- `src/assets/css/base.css` (777-800 block) — `@view-transition` opt-in, directional keyframes, z-index, named-element rules.
- `src/utils/navigation.ts` — `getNavDirection()`, `initNavDirection()` (`pagereveal` listener), `tt-nav-dir` flag write in `safeNavigateBack`, exported so `initPageReveal` (already the per-page boot in `navigation.ts:145`) wires it on every page. Also gate `navigateTo`'s manual fade (see Task 4 note).
- `src/utils/router.js` — skip the manual fade in `executeFullReload()` when cross-document transitions are supported.
- `src/views/shell.html` — head gate same-origin fast path; named elements are set from CSS (base.css) not markup, so shell.html only changes in the gate script.
- `src/views/tale.html`, `contribution.html`, `login.html`, `profile.html`, `reader.html`, `settings.html`, `shelf.html` — head gate same-origin fast path (each page's own copy).
- `scripts/generate-error-pages.js` — same fast path in the template, then regenerate the 11 error pages.
- `src/pages/tale/interactions.js` — new `setupTaleBackButton()`; `src/pages/tale/index.js` barrel re-export; `src/pages/tale/tale.js` calls it.
- `src/pages/reader/navigation.js` — `goBackToTale()` history/traversal logic.
- `docs/FILE_INVENTORY.md` — new files (tests, spec, this plan).
- `ARCHITECTURE.md` — document cross-document transitions alongside the existing soft-nav description.
- `directives/` — update the navigation/chrome directive if one covers boot gating (check `directives/` for the shell/soft-nav SOP; fold into Task 7).

**Test (extend, not create):**

- `src/utils/__tests__/navigation.test.js` — `safeNavigateBack` flag write on the assign fallback.
- `src/pages/tale/__tests__/interactions.test.js` — `setupTaleBackButton` click behaviour.
- `src/pages/reader/__tests__/navigation.test.js` — `goBackToTale` traversal branch.

---

### Task 1: Cross-document opt-in, named chrome, and directional CSS

**Files:**

- Modify: `src/assets/css/base.css:774-800`
- Test: `e2e/specs/child-transitions.spec.js` (manual assertions in Task 7; CSS-only task verified by build + lint + visual)

**Interfaces:**

- Consumes: `document.documentElement.dataset.navDir` ∈ `'forward' | 'back' | undefined`, set by Task 2. Undefined (unsupported/cold) = today's default fade.
- Produces: `@view-transition { navigation: auto; }` inside `@media (prefers-reduced-motion: no-preference)`; `::view-transition-old(root)`/`::view-transition-new(root)` directional keyframes keyed on `[data-nav-dir='forward'|'back']`; `#app-nav { view-transition-name: app-nav; }` and `#app-dock { view-transition-name: app-dock; }` guarded by `@supports (view-transition-name: app-nav)`.

- [ ] **Step 1: Add the opt-in and directional rules to the existing media block**

In `src/assets/css/base.css`, inside the `@media (prefers-reduced-motion: no-preference)` block at line 777 (before the two existing `root` rules), add:

```css
@view-transition {
  navigation: auto;
}
```

Keep the existing `tt-nav-fade-out`/`tt-nav-fade-in` keyframes as the default (no `data-nav-dir`) so same-document soft nav and unsupported-direction loads are unchanged. Add after them, still inside the media block:

```css
/* Forward: new page slides in from the right, above the old page. */
html[data-nav-dir='forward'] ::view-transition-new(root) {
  animation: 240ms cubic-bezier(0.22, 1, 0.36, 1) both tt-slide-in-right;
}
html[data-nav-dir='forward'] ::view-transition-old(root) {
  animation: 240ms cubic-bezier(0.4, 0, 0.2, 1) both tt-dim-back;
}
/* Back: old page slides out to the right, above the new page. */
html[data-nav-dir='back'] ::view-transition-old(root) {
  animation: 240ms cubic-bezier(0.4, 0, 0.2, 1) both tt-slide-out-right;
  z-index: 2;
}
html[data-nav-dir='back'] ::view-transition-new(root) {
  animation: 240ms cubic-bezier(0, 0, 0.2, 1) both tt-fade-in-plain;
  z-index: 1;
}
@keyframes tt-slide-in-right {
  from {
    opacity: 0.6;
    transform: translateX(24px);
  }
  to {
    opacity: 1;
    transform: translateX(0);
  }
}
@keyframes tt-dim-back {
  to {
    opacity: 0.6;
    transform: scale(0.98);
  }
}
@keyframes tt-slide-out-right {
  from {
    opacity: 1;
    transform: translateX(0);
  }
  to {
    opacity: 0.6;
    transform: translateX(24px);
  }
}
@keyframes tt-fade-in-plain {
  from {
    opacity: 0;
  }
  to {
    opacity: 1;
  }
}
```

Forward also needs the new page on top: add `z-index: 2;` to the forward `::view-transition-new(root)` rule and `z-index: 1;` to the forward `::view-transition-old(root)` rule. Durations 240ms (within the 220–280ms band; the same-document 160/200ms rules above are not touched).

Note on scoping: `data-nav-dir` is set on the _destination_ document's `<html>` by `pagereveal` (Task 2) before the transition runs, and the pseudo-element rules are read from the destination document's styles. The same-document soft-nav path (`document.startViewTransition`) runs in a document that also had `pagereveal` fire — for a soft nav, `data-nav-dir` will typically be unset (no `navigation.activation` traversal across a same-document swap, and no flag), so the default fade applies. Do not add `data-nav-dir` handling to `router.js`'s same-document path in this plan.

- [ ] **Step 2: Name the shell chrome, behind a support guard**

Append to the same media block (or `base.css` near the existing `.app-nav` rules — prefer adjacent to the view-transition block):

```css
@supports (view-transition-name: app-nav) {
  #app-nav {
    view-transition-name: app-nav;
  }
  #app-dock {
    view-transition-name: app-dock;
  }
}
```

These selectors only match on shell pages (child pages have no `#app-nav`/`#app-dock` — enforced by `child-pages.spec.js`), so no per-page markup change is needed and names stay unique per page. Do NOT add `view-transition-name` to any child page header.

- [ ] **Step 3: Verify CSS-only**

Run: `npm run lint:tokens`
Expected: PASS, no new raw colour literals (transform/opacity/z-index only).

Run: `npm run build`
Expected: build succeeds; `grep` the built CSS for `@view-transition` and `tt-slide-in-right` to confirm both survived (Vite/Tailwind must not prune the pseudo-element rules). If Tailwind purges them, move the block after the Tailwind import in `base.css` (it already sits after; verify rather than assume).

- [ ] **Step 4: Commit**

```bash
git add src/assets/css/base.css
git commit -m "feat(transitions): opt into cross-document view transitions with directional slide"
```

---

### Task 2: Direction detection — `getNavDirection()` and the `pagereveal` listener

**Files:**

- Modify: `src/utils/navigation.ts` (new exports beside `safeNavigateBack`, ~line 294; wire in `initPageReveal()` at line 145)
- Test: `src/utils/__tests__/nav-direction.test.js` (create)

**Interfaces:**

- Consumes: `navigation.activation` (`{ navigationType, entry: {index}, from: {index} | null }`) when present; `sessionStorage['tt-nav-dir']`.
- Produces:
  - `export type NavDirection = 'forward' | 'back';`
  - `export function getNavDirection(activation, storedFlag): NavDirection | undefined` — pure, no DOM access. Rules, in order:
    1. If `storedFlag === 'back'`, return `'back'` (deep-link push that is semantically back wins over a `push` activation).
    2. If `activation?.navigationType === 'traverse'` and both `activation.from` and `activation.entry` exist: `activation.from.index > activation.entry.index` → `'back'`; `<` → `'forward'`; equal → `undefined`.
    3. If `activation?.navigationType === 'push'` (or `'replace'`) → `'forward'`.
    4. Otherwise (`activation` missing, `navigationType` `'reload'`, or any shape mismatch) → `undefined`.
  - `export function initNavDirection(): void` — registers a one-shot `pagereveal` listener (feature-detected: `if (!('navigationActivation' in window) && !window.navigation?.activation) return;` plus a `typeof window.addEventListener === 'function'` guard). On `pagereveal`: read `sessionStorage.getItem('tt-nav-dir')`, remove it immediately, compute `getNavDirection(window.navigation?.activation, flag)`, and if a direction resulted set `document.documentElement.dataset.navDir`. Sets nothing when unsupported so the default fade applies. Must be idempotent (module-level `let navDirectionWired = false` guard, mirroring `initRouter`'s pattern in `router.js:390`).
  - `initPageReveal()` calls `initNavDirection()` — every page already calls `initPageReveal()`, so no per-page wiring.

Flag contract (shared with Task 5): `sessionStorage` key `tt-nav-dir`, value `'back'`, written by `safeNavigateBack`'s assign fallback and by `goBackToTale`'s push branch, read once and deleted by the `pagereveal` listener. Storage access wrapped in try/catch (private mode can throw).

- [ ] **Step 1: Write the failing tests**

Create `src/utils/__tests__/nav-direction.test.js` modelled on `navigation.test.js` (Vitest, `vi` mocks, jsdom):

```js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { getNavDirection, initNavDirection } from '../navigation.ts';

describe('getNavDirection', () => {
  const act = (navigationType, fromIndex, entryIndex) => ({
    navigationType,
    from: fromIndex === null ? null : { index: fromIndex },
    entry: { index: entryIndex },
  });

  it('returns back for traverse to a lower index', () => {
    expect(getNavDirection(act('traverse', 3, 1), null)).toBe('back');
  });
  it('returns forward for traverse to a higher index', () => {
    expect(getNavDirection(act('traverse', 1, 3), null)).toBe('forward');
  });
  it('returns undefined for traverse with equal indices', () => {
    expect(getNavDirection(act('traverse', 2, 2), null)).toBeUndefined();
  });
  it('returns forward for a normal push', () => {
    expect(getNavDirection(act('push', 1, 2), null)).toBe('forward');
  });
  it('returns forward for replace', () => {
    expect(getNavDirection(act('replace', 1, 1), null)).toBe('forward');
  });
  it('stored back flag wins over a push activation', () => {
    expect(getNavDirection(act('push', 1, 2), 'back')).toBe('back');
  });
  it('returns undefined when activation is missing (unsupported browser)', () => {
    expect(getNavDirection(undefined, null)).toBeUndefined();
    expect(getNavDirection(null, null)).toBeUndefined();
  });
  it('returns undefined for reload', () => {
    expect(getNavDirection(act('reload', 1, 1), null)).toBeUndefined();
  });
  it('returns undefined for traverse with no from entry (deep link)', () => {
    expect(getNavDirection(act('traverse', null, 0), null)).toBeUndefined();
  });
});

describe('initNavDirection pagereveal wiring', () => {
  beforeEach(() => {
    vi.resetModules();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete document.documentElement.dataset.navDir;
    sessionStorage.removeItem('tt-nav-dir');
  });

  it('sets data-nav-dir=back and consumes the flag on pagereveal', async () => {
    sessionStorage.setItem('tt-nav-dir', 'back');
    const handlers = {};
    vi.spyOn(window, 'addEventListener').mockImplementation((ev, fn) => {
      handlers[ev] = fn;
    });
    // stub navigation.activation as a push so only the flag can produce 'back'
    Object.defineProperty(window, 'navigation', {
      value: { activation: { navigationType: 'push', entry: { index: 2 }, from: { index: 1 } } },
      configurable: true,
    });
    const { initNavDirection } = await import('../navigation.ts');
    initNavDirection();
    handlers['pagereveal']?.(new Event('pagereveal'));
    expect(document.documentElement.dataset.navDir).toBe('back');
    expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
  });

  it('sets nothing when navigation.activation is unavailable', async () => {
    Object.defineProperty(window, 'navigation', { value: undefined, configurable: true });
    const { initNavDirection } = await import('../navigation.ts');
    expect(() => initNavDirection()).not.toThrow();
    expect(document.documentElement.dataset.navDir).toBeUndefined();
  });
});
```

(If `vi.resetModules()` + dynamic import fights the module-level `log.debug` side effect in `navigation.ts`, follow the existing `router.test.js` session-tracking test pattern at line ~40 instead — match what the file already does.)

- [ ] **Step 2: Run to verify failure**

Run: `npm run test -- src/utils/__tests__/nav-direction.test.js`
Expected: FAIL — `getNavDirection is not a function` / import error.

- [ ] **Step 3: Implement in `src/utils/navigation.ts`**

Add `NavDirection`, `getNavDirection(activation, storedFlag)`, and `initNavDirection()` per the Interfaces contract above, placed next to `safeNavigateBack`. Call `initNavDirection()` inside `initPageReveal()` (after `initRouter()`). All `sessionStorage` access in try/catch. Type the activation parameter structurally:

```ts
type NavActivationLike =
  | {
      navigationType?: string;
      entry?: { index?: number } | null;
      from?: { index?: number } | null;
    }
  | null
  | undefined;
```

No new dependencies; no DOM writes beyond the one `dataset.navDir` assignment.

- [ ] **Step 4: Run to verify pass**

Run: `npm run test -- src/utils/__tests__/nav-direction.test.js src/utils/__tests__/navigation.test.js`
Expected: PASS (existing navigation tests unaffected; `safeNavigateBack` flag write is Task 5, not here).

- [ ] **Step 5: Commit**

```bash
git add src/utils/navigation.ts src/utils/__tests__/nav-direction.test.js
git commit -m "feat(transitions): detect navigation direction via pagereveal and activation indices"
```

---

### Task 3: Boot curtain — same-origin fast path in every head gate

**Files:**

- Modify: `src/views/shell.html:85-91` (the `shell-head` script — the single source for index/library/toc)
- Modify: own head gate in `src/views/tale.html:129-135`, `contribution.html`, `login.html`, `profile.html`, `reader.html`, `settings.html`, `shelf.html` (each page's copy; locate by the 1500ms script)
- Modify: `scripts/generate-error-pages.js:320-326` (template script), then regenerate
- Test: `src/utils/__tests__/shell-contract.test.js` stays green; new gate assertions in `e2e/specs/child-transitions.spec.js` (Task 7)

**Interfaces:**

- Consumes: `document.referrer`, `location.origin` — both available in the inline head script before first paint.
- Produces: in each head gate, before the 1500ms `setTimeout`, an immediate check: if `document.referrer` is same-origin with `location.origin`, add `booted` to `document.body` right away. Cold loads (empty/cross-origin referrer, typed URL, refresh) keep the curtain and the 1500ms fallback unchanged. The `pagereveal` listener from Task 2 is NOT involved here — the curtain decision must happen pre-paint in the head, which is why this is an inline script edit, not a module edit.

The replacement script body (identical logic in every gate; the error template uses the same shape at its line 320):

```html
<script>
  if (document.referrer && document.referrer.startsWith(location.origin)) {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.classList.add('booted');
    });
  }
  setTimeout(function () {
    if (document.body && !document.body.classList.contains('booted')) {
      document.body.classList.add('booted');
    }
  }, 1500);
</script>
```

Why `DOMContentLoaded` instead of adding `booted` immediately: `document.body` does not exist yet in the head script. The 1500ms fallback already guards `document.body`; the fast path waits for DOMContentLoaded, which is still before any view-transition snapshot matters (the snapshot is taken at navigation commit, after the new document's first paint — and `readyReveal()` in each page module still adds `booted` as today). If a page's module loads and calls `readyReveal()` before DOMContentLoaded fires, the class is simply added twice — harmless.

Edge cases to honour while editing:

- `document.referrer` empty (typed URL, refresh with no referrer, bfcache restore with a cleared referrer) → curtain kept. Bfcache restores already carry `body.booted` from the frozen document plus the `pageshow` reset in `navigation.ts:347-355`, so no blank page.
- Cross-origin referrer → curtain kept (true external entry).
- Private-mode/storage errors cannot affect this script (no storage access).

- [ ] **Step 1: Edit the shell gate**

In `src/views/shell.html`, replace the script at lines 85-91 with the block above. This one edit covers index, library and toc via the Vite shell plugin.

- [ ] **Step 2: Edit each standalone page's own gate**

Apply the identical replacement in `tale.html`, `contribution.html`, `login.html`, `profile.html`, `reader.html`, `settings.html`, `shelf.html` (7 files). Use `edit` with the exact existing script block as `oldString`; the block is identical in each file except surrounding whitespace — re-read each file's gate before editing rather than assuming.

- [ ] **Step 3: Edit the error-page generator template and regenerate**

Apply the same replacement in `scripts/generate-error-pages.js` (template script ~line 320), then run:

Run: `node scripts/generate-error-pages.js`
Expected: the 11 generated `src/views/{400,401,403,404,405,408,429,500,502,503,504}.html` files updated with the fast path. `git status` shows exactly those 11 files plus the generator script changed — nothing else.

- [ ] **Step 4: Verify shell contract still holds**

Run: `npm run test -- src/utils/__tests__/shell-contract.test.js`
Expected: PASS. (The contract test pins the shell segments and gate presence; if it asserts the exact 1500ms script text, update the expectation to the new block — that is a deliberate contract change, note it in the commit.)

Run: `npm run build`
Expected: build succeeds; spot-check one built standalone page (e.g. tale) and one shell page (library) contain the referrer fast path.

- [ ] **Step 5: Commit**

```bash
git add src/views/shell.html src/views/tale.html src/views/contribution.html src/views/login.html src/views/profile.html src/views/reader.html src/views/settings.html src/views/shelf.html scripts/generate-error-pages.js src/views/400.html src/views/401.html src/views/403.html src/views/404.html src/views/405.html src/views/408.html src/views/429.html src/views/500.html src/views/502.html src/views/503.html src/views/504.html
git commit -m "feat(transitions): skip boot curtain for same-origin internal navigations"
```

---

### Task 4: Stop the manual fades from fighting the cross-document transition

**Files:**

- Modify: `src/utils/router.js:121-133` (`executeFullReload`)
- Modify: `src/utils/navigation.ts:249-285` (`navigateTo`) — see note
- Test: `src/utils/__tests__/router.test.js` (extend `executeFullReload` coverage if present; otherwise add)

**Interfaces:**

- Consumes: `'PageSwapEvent' in window` (the cross-document View Transitions feature probe — `PageSwapEvent` exists only where `@view-transition navigation: auto` can run). Note: `'PageRevealEvent' in window` is the sibling probe for the destination side; Task 2 already guards on `navigation.activation`, so no extra probe needed there.
- Produces: `executeFullReload()` skips the opacity fade (lines 127-129) when `'PageSwapEvent' in window` is true, and navigates immediately. When unsupported, the existing fade runs exactly as today. `navigateTo()` gets the same guard for consistency (see note).

Note on `navigateTo`: the brief only names `executeFullReload`, but `navigateTo` (navigation.ts:275-284) performs the identical body-opacity fade before `location.href`, and the reader's `goBackToTale` routes through it on every back press. Leaving it would keep the fade fighting the transition on the reader path — the one path Task 6 touches. Apply the same one-line guard there; it is in scope because it is the same mechanism, same file family, and Task 6 depends on it. The reduced-motion branch (270-273) already navigates immediately and stays first.

- [ ] **Step 1: Write/extend the failing test**

In `src/utils/__tests__/router.test.js`, add (following the file's existing stubbing style):

```js
it('executeFullReload skips the manual fade when PageSwapEvent is supported', async () => {
  // softNavigate to a standalone target routes through executeFullReload
  vi.stubGlobal('PageSwapEvent', class {});
  // ... drive softNavigate to /tale.html?id=x with a first-visit cache state
  // assert document.body.style.opacity stays '' (no fade) and navigation was attempted
});
it('executeFullReload keeps the manual fade when PageSwapEvent is unsupported', async () => {
  vi.stubGlobal('PageSwapEvent', undefined); // or delete global
  // ... assert body.style.opacity === '0' and pointerEvents === 'none' after the call
});
```

If `executeFullReload` is not exported (it is not — `router.js:121` is module-private), test through `softNavigate` with `cacheService.isFirstVisit` forced true for the target, mirroring the existing session-tracking tests. Do NOT export `executeFullReload` just for the test.

- [ ] **Step 2: Run to verify failure**

Run: `npm run test -- src/utils/__tests__/router.test.js`
Expected: FAIL — body opacity is `'0'` in the supported case.

- [ ] **Step 3: Implement**

In `executeFullReload()` (`router.js:121-133`), wrap the fade block:

```js
function executeFullReload(targetUrl) {
  const crossDocumentSupported =
    typeof window !== 'undefined' && 'PageSwapEvent' in window;
  if (typeof document !== 'undefined' && document.body && !crossDocumentSupported) {
    const reduced = /* existing matchMedia check */;
    if (!reduced) {
      document.body.style.transition = 'opacity 220ms var(--ease-standard, ease)';
      document.body.style.opacity = '0';
      document.body.style.pointerEvents = 'none';
    }
  }
  window.location.href = targetUrl;
}
```

In `navigateTo()` (`navigation.ts:266-284`), add the same condition to the fade branch: only fade when `!('PageSwapEvent' in window)`. Keep the reduced-motion early return first, keep the `TRANSITION_DURATION_MS + delay` timeout only on the fading path; on the supported path assign `window.location.href` immediately (respecting the existing `delay` parameter by keeping the setTimeout when `delay > 0` — check current callers before simplifying; `delay` defaults to 0 and no caller passes a non-zero delay today, verify with grep and keep the parameter).

- [ ] **Step 4: Run to verify pass**

Run: `npm run test -- src/utils/__tests__/router.test.js src/utils/__tests__/navigation.test.js`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/router.js src/utils/navigation.ts src/utils/__tests__/router.test.js
git commit -m "feat(transitions): skip manual fade-out when cross-document transitions are supported"
```

---

### Task 5: `safeNavigateBack` deep-link flag (`tt-nav-dir`)

**Files:**

- Modify: `src/utils/navigation.ts:338-344` (assign fallback)
- Test: `src/utils/__tests__/navigation.test.js` (`safeNavigateBack` block, line 335)

**Interfaces:**

- Consumes: nothing new. Produces the write side of the Task 2 contract: before `window.location.assign(resolvedFallback)` (and the `location.href` branch), `sessionStorage.setItem('tt-nav-dir', 'back')` in try/catch. The `history.back()` branches (319-336) do NOT set the flag — a real traversal is detected by `navigation.activation` (Task 2, rule 1 vs 2). Login-referrer and no-history deep links both land on this fallback, which is exactly the "push that is semantically back" case.

- [ ] **Step 1: Write the failing test**

Extend the `describe('safeNavigateBack')` block in `src/utils/__tests__/navigation.test.js`:

```js
it('sets tt-nav-dir=back before the assign fallback (deep link)', () => {
  delete window.location;
  window.location = { origin: 'http://localhost:3000', href: '', assign: vi.fn() };
  Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  Object.defineProperty(window.history, 'length', { value: 1, configurable: true });

  safeNavigateBack('/library.html');

  expect(sessionStorage.getItem('tt-nav-dir')).toBe('back');
  expect(window.location.assign).toHaveBeenCalledWith('/library.html');
});

it('does not set the flag when history.back() is taken', () => {
  const historyBackSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  Object.defineProperty(document, 'referrer', {
    value: `${window.location.origin}/library.html`,
    configurable: true,
  });
  Object.defineProperty(window.history, 'length', { value: 3, configurable: true });
  sessionStorage.removeItem('tt-nav-dir');

  safeNavigateBack('/index.html');

  expect(historyBackSpy).toHaveBeenCalled();
  expect(sessionStorage.getItem('tt-nav-dir')).toBeNull();
  historyBackSpy.mockRestore();
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm run test -- src/utils/__tests__/navigation.test.js`
Expected: FAIL — flag is `null` in the deep-link case.

- [ ] **Step 3: Implement**

In the fallback block (navigation.ts:339-343):

```ts
try {
  sessionStorage.setItem('tt-nav-dir', 'back');
} catch {
  // Storage unavailable; direction falls back to activation/default fade.
}
if (typeof window.location.assign === 'function') {
  window.location.assign(resolvedFallback);
} else {
  window.location.href = resolvedFallback;
}
```

- [ ] **Step 4: Run to verify pass**

Run: `npm run test -- src/utils/__tests__/navigation.test.js src/utils/__tests__/nav-direction.test.js`
Expected: PASS all.

- [ ] **Step 5: Commit**

```bash
git add src/utils/navigation.ts src/utils/__tests__/navigation.test.js
git commit -m "feat(transitions): mark safeNavigateBack fallback pushes as back navigation"
```

---

### Task 6: Tale back button and reader `goBackToTale` consistency

**Files:**

- Modify: `src/pages/tale/interactions.js` (new `setupTaleBackButton`), `src/pages/tale/index.js` (barrel), `src/pages/tale/tale.js` (call site)
- Modify: `src/pages/reader/navigation.js:75-81` (`goBackToTale`)
- Test: `src/pages/tale/__tests__/interactions.test.js`, `src/pages/reader/__tests__/navigation.test.js`

**Interfaces:**

- Tale: `export function setupTaleBackButton(): void` — finds `#btn-back-nav`; if absent, no-op. On `click`: `event.preventDefault(); safeNavigateBack('/library.html');`. Import `safeNavigateBack` from `@/utils` (add to the existing import block in `interactions.js:3-12`). The anchor keeps `href="/library.html"` in `tale.html:178` for middle-click/no-JS — no markup change. Call it from `tale.js` alongside the other `setup*` calls (find the existing init sequence; do not reorder existing calls).
- Reader: `goBackToTale()` new logic:
  1. If `readerState.taleId` is set AND the previous history entry is the tale page → `window.history.back()` (a traversal, so Task 2 detects direction from activation indices). "Previous entry is the tale": `document.referrer` same-origin and its pathname matches the tale route (`/tale.html` or `/tales/{taleId}` — use `taleUrl(readerState.taleId)` resolved against origin), AND `window.history.length > 1`. Referrer is the only previous-entry evidence available without the Navigation API's `entries()`; keep the check to referrer + length, mirroring `safeNavigateBack`'s existing guards (navigation.ts:316-330). Do not import `safeNavigateBack` here — the reader's fallbacks differ (tale vs library) and the brief asks for inline logic; reuse the flag write from Task 5 by duplicating the 3-line try/catch setItem, or export a tiny `markBackNavigation()` helper from `navigation.ts` if duplication is worse — prefer the helper only if the reader file already imports from navigation.ts for other reasons (it imports `navigateTo` from `@/utils`, so a named export `markNextNavigationBack()` added in Task 5's file is acceptable; decide at implementation, keep it one line at the call site either way).
  2. Otherwise → set the `tt-nav-dir` flag, then `navigateTo(taleUrl(readerState.taleId))` (or `'library.html'` when no taleId, as today).

- [ ] **Step 1: Write failing tests**

Tale (`src/pages/tale/__tests__/interactions.test.js`, following the file's existing setup patterns):

```js
it('setupTaleBackButton intercepts the click and calls safeNavigateBack with the library fallback', () => {
  document.body.innerHTML = '<a href="/library.html" id="btn-back-nav">Library</a>';
  setupTaleBackButton();
  const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
  // same-origin referrer + history length so safeNavigateBack takes the back path
  Object.defineProperty(document, 'referrer', {
    value: `${window.location.origin}/library.html`,
    configurable: true,
  });
  Object.defineProperty(window.history, 'length', { value: 3, configurable: true });

  document.getElementById('btn-back-nav').click();

  expect(back).toHaveBeenCalled();
  back.mockRestore();
});
it('setupTaleBackButton is a no-op when the anchor is absent', () => {
  document.body.innerHTML = '';
  expect(() => setupTaleBackButton()).not.toThrow();
});
```

(If `@/utils` is mocked in that test file, assert on the mock instead — match the file's existing conventions; the observable contract is: click → preventDefault + `safeNavigateBack('/library.html')`.)

Reader (`src/pages/reader/__tests__/navigation.test.js`):

```js
it('goBackToTale uses history.back() when the referrer is the tale page', () => {
  readerState.taleId = 'tale-008';
  Object.defineProperty(document, 'referrer', { value: `${window.location.origin}/tale.html?id=tale-008`, configurable: true });
  Object.defineProperty(window.history, 'length', { value: 2, configurable: true });
  const backSpy = vi.spyOn(window.history, 'back').mockImplementation(() => {});

  goBackToTale();

  expect(backSpy).toHaveBeenCalled();
  backSpy.mockRestore();
});
it('goBackToTale marks tt-nav-dir and navigates when the referrer is not the tale', () => {
  readerState.taleId = 'tale-008';
  Object.defineProperty(document, 'referrer', { value: '', configurable: true });
  Object.defineProperty(window.history, 'length', { value: 1, configurable: true });
  const navigateSpy = ...; // spy on the module's navigateTo usage / location assignment per existing test style

  goBackToTale();

  expect(sessionStorage.getItem('tt-nav-dir')).toBe('back');
  // and navigateTo was invoked with the tale URL
});
```

- [ ] **Step 2: Run to verify failure**

Run: `npm run test -- src/pages/tale/__tests__/interactions.test.js src/pages/reader/__tests__/navigation.test.js`
Expected: FAIL — `setupTaleBackButton is not a function`; reader back-path assertions fail.

- [ ] **Step 3: Implement tale wiring**

Add `setupTaleBackButton` to `src/pages/tale/interactions.js` (place it near `initHeaderScroll`, the other chrome-level setup), add `safeNavigateBack` to the `@/utils` import, re-export from `src/pages/tale/index.js` barrel (alphabetical position among the `setup*` exports), import and call in `src/pages/tale/tale.js` next to the other setup calls.

- [ ] **Step 4: Implement reader logic**

Rewrite `goBackToTale` in `src/pages/reader/navigation.js:75-81` per the Interfaces contract. Keep the `data-back-to-tale` binding at line 63 unchanged.

- [ ] **Step 5: Run to verify pass**

Run: `npm run test -- src/pages/tale/__tests__/interactions.test.js src/pages/reader/__tests__/navigation.test.js`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add src/pages/tale/interactions.js src/pages/tale/index.js src/pages/tale/tale.js src/pages/reader/navigation.js src/pages/tale/__tests__/interactions.test.js src/pages/reader/__tests__/navigation.test.js
git commit -m "feat(transitions): consistent back behaviour on tale and reader pages"
```

---

### Task 7: E2E coverage, manual matrix, docs, and graph rebuild

**Files:**

- Create: `e2e/specs/child-transitions.spec.js`
- Modify: `docs/FILE_INVENTORY.md`, `ARCHITECTURE.md`, relevant `directives/` file if one covers the boot gate/soft nav
- Test: full focused set (below)

**Interfaces:**

- Consumes: everything above. Produces the acceptance evidence. Chromium-only for transition assertions (Firefox 144+ also supports cross-document transitions but CI/dev coverage for the fallback path matters more; the Firefox fallback is asserted by absence of breakage, not by animation). Playwright's bundled Chromium supports `navigation.activation` and `pagereveal`.

Spec (`e2e/specs/child-transitions.spec.js`), modelled on `shell-navigation.spec.js` (priming via `tt_has_visited`, `body.booted` waits):

```js
test('library to tale: data-nav-dir=forward is set on the tale page', ...)
test('tale back button returns to library and sets data-nav-dir=back', ...)
test('deep-linked tale back lands on library (flag path)', ...)
test('cold load keeps the boot curtain until booted', ...)
test('reduced motion: no data-nav-dir animation is applied', ...) // emulateMedia reduced; assert computed transition none / no slide keyframe
test('shell pages keep chrome mounted across soft nav (unchanged)', ...) // delegate to shell-navigation.spec.js; do not duplicate — just run it
```

Each test primes `localStorage.setItem('tt_has_visited', 'true')` via `addInitScript` (existing pattern) so the login gate does not interfere. For the forward/back assertions, read `document.documentElement.dataset.navDir` after `body.booted` — `pagereveal` fires before `DOMContentLoaded`, so by the time `booted` lands the attribute is set. If Playwright's Chromium build lacks `navigation.activation`, the test must assert gracefully (skip with a clear message) rather than pass vacuously — check `typeof window.navigation?.activation` in the page and `test.skip` when absent, noting the gap in the report.

- [ ] **Step 1: Write the spec**

Create `e2e/specs/child-transitions.spec.js` per the Interfaces above. Gate animation assertions to the `chromium` project; run the cold-load and deep-link tests on all projects (they must pass in Firefox via normal loads).

- [ ] **Step 2: Run focused E2E**

Run: `npm run e2e -- e2e/specs/child-transitions.spec.js e2e/specs/child-pages.spec.js e2e/specs/shell-navigation.spec.js --project=chromium --workers=2`
Expected: PASS. (`--workers=2` per project memory: default 10 workers times out on `body.booted` from dev-server contention.)

Then: `npm run e2e -- e2e/specs/child-transitions.spec.js --project=firefox`
Expected: PASS via normal-load fallback (no `data-nav-dir` requirement asserted there).

- [ ] **Step 3: Manual matrix (record results in the task report)**

With `npm run dev` in Chromium and in Firefox:

1. Library → click a tale card → tale slides in from the right over Library.
2. Tale → Back pill → slides out to the right, lands on Library. Browser Back → same.
3. Deep link: open `/tale.html?id=<known-id>` in a fresh tab (no referrer) → Back pill → lands on Library sliding out (flag path).
4. Home ↔ Library ↔ Profile via nav/dock → top bar and dock do not flicker; Profile is a full load but chrome-less, unchanged.
5. Cold load: typed URL and refresh on tale/library → curtain shows briefly, then content; no blank snapshot.
6. Bfcache: Library → Tale → browser Back twice (bfcache restore) → page fully visible, not half-faded; body opacity/pointer-events reset (existing `pageshow` handler).
7. Reduced motion: emulate `prefers-reduced-motion: reduce` → no slide, no fade.
8. Every child page (profile, shelf, contribution, settings, reader, login) entered from a shell page → no stuck skeleton beyond normal load, no blank snapshot.

- [ ] **Step 4: Docs**

- `docs/FILE_INVENTORY.md`: add entries for `e2e/specs/child-transitions.spec.js`, `src/utils/__tests__/nav-direction.test.js`, and this plan (follow the existing one-line format at lines 71-73).
- `ARCHITECTURE.md`: extend the soft-navigation/view-transition mention with cross-document transitions, direction detection, and the curtain fast path (keep it to the existing "Shared chrome template"/soft-nav area; do not rewrite).
- `directives/`: if a directive describes the boot gate or soft nav, add the same-origin fast path and the `tt-nav-dir` flag contract there; if none exists, note that in the final report instead of inventing a file.

- [ ] **Step 5: Full verification (once, at settled state)**

Run: `npm run verify`
Expected: PASS (format check, lint, lint:tokens, type-check, unit tests). Note: `npm run verify` does not include E2E — E2E evidence is Step 2 above.

Run: `graphify extract . --code-only`
Expected: graph rebuilt (`graphify-out/` is gitignored; do not commit it).

- [ ] **Step 6: Commit**

```bash
git add e2e/specs/child-transitions.spec.js docs/FILE_INVENTORY.md ARCHITECTURE.md
git commit -m "test(transitions): child-page slide e2e, manual matrix, and docs"
```

---

## Self-review checklist (run before handoff)

1. **Spec coverage:** Step 1 (opt-in + named chrome + directional CSS) → Task 1. Direction detection + flag read → Task 2. Manual fade skip (router) → Task 4. Boot curtain fast path, both sides opt in (all entries load base.css — verified, no HTML change needed) → Task 3 + Current State. Tale back intercept → Task 6. Reader `goBackToTale` → Task 6. Deep-link flag write → Task 5. Reduced motion / Firefox / bfcache / same-document unchanged → Review Focus + Task 7 manual matrix. Tests for `getNavDirection` and tale back → Tasks 2 & 6. `child-pages.spec.js` still passing → Task 7 Step 2.
2. **Step scan:** every implementation step names an exact file, signature and values; every test step names assertions. No step carries more than one decision. The one judgment call left open (`markNextNavigationBack()` helper vs inline try/catch in the reader) is bounded to a 3-line either/or with the decision rule stated.
3. **Type consistency:** `NavDirection`, `getNavDirection(activation, storedFlag)`, `initNavDirection()`, `tt-nav-dir` key, `data-nav-dir` attribute (`'forward'|'back'`), `setupTaleBackButton()`, view-transition names `app-nav`/`app-dock`, keyframe names `tt-slide-in-right`/`tt-dim-back`/`tt-slide-out-right`/`tt-fade-in-plain` — identical across Tasks 1, 2, 5, 6, 7.
4. **Review Focus coverage:** curtain snapshot → Task 3; cold-load curtain loss → Tasks 3+7; deep-link direction → Tasks 2+5; same-document regression → Tasks 1+7 (`shell-navigation.spec.js`); duplicate names → Task 1 (shell-only selectors) + Task 7 checks.
5. **Proportion:** plan length is comparable to the brief; code blocks are signatures, contracts and test assertions, not full implementations (the CSS in Task 1 is values the spec fixes verbatim, so it stays).
