# Optimization and organization

## Done

### 1. Icon bundle: 411 kB → 25.5 kB (−94%)

`icons.js` did `const L = await import('lucide')` and picked icons off `L`. A dynamic-import namespace
can't be tree-shaken, so all ~1,950 Lucide exports shipped for the 140 icons actually used.

- New `src/ui/icon-set.js`: the 140 icons as **static named imports** (generated from the existing map, not retyped).
- `icons.js` still loads it lazily with `import()`, so the "an icon failure never blocks a page" design is unchanged.
- Result: `vendor-icons` 411.4 → 25.5 kB (gzip 94.0 → 7.7 kB); PWA precache 2,579.7 → 2,228.0 KiB (−352 KiB).
- To add an icon: import it and add it to `ICON_SET`. `icons.test.js` (which checks every `data-lucide` name in the views resolves) still guards typos.

| Chunk                      | Before             | After                                                |
| -------------------------- | ------------------ | ---------------------------------------------------- |
| `vendor-icons`             | 411.4 kB (94.0 gz) | **25.5 kB (7.7 gz)**                                 |
| `vendor-core`              | 96.4 kB (28.8 gz)  | 121.7 kB (38.1 gz): patched zod/dompurify are larger |
| `vendor-firebase`          | 350.9 kB           | unchanged                                            |
| Net transfer on first load |                    | about **−77 kB gzip**                                |

### 2. Chunk rules match packages, not substrings

`id.includes('idb')` / `'zod'` captured any path containing those letters. Now `/node_modules/<pkg>/` is matched.

### 3. One source of truth instead of copies

| Was duplicated                                                | Now                                                                      |
| ------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Gemini client (endpoint, model, fetch) in two files           | `ai.service.js` only; `ai-name.js` is a 10-line wrapper                  |
| Key lookup (`localStorage`, env, `window` global) in 4 places | `getStoredApiKey()`                                                      |
| Error-page code list in 3 places                              | `scripts/lib/error-codes.mjs` + a generator guard                        |
| Route knowledge across 4 layers                               | unchanged layers, but `hosting-parity.test.js` fails on any disagreement |

### 4. Dependencies

- Removed the deprecated stub `@types/firebase` and `@types/dompurify` (both libraries ship their own types).
- `dotenv` moved to devDependencies (only scripts use it).
- Patched `zod`, `dompurify`, `vite` (see SEC-09).

### 5. Delivery pipeline

CI now mirrors `npm run verify` and builds the production bundle; deploy verifies before it builds; Node 22; husky v9 hook.

### 6. Crawlers and private pages

`robots.txt`, `noindex` on the five signed-in pages, de-duplicated sitemap.

## File organization changes

| Change                              | Why                                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| `scripts/lib/error-codes.mjs` (new) | Shared build-time constant for scripts and `vite.config.js`                            |
| `src/ui/icon-set.js` (new)          | Separates _which icons exist_ from _how they load_                                     |
| `docs/audits/` (new) with an index  | Keeps audit output out of the root and out of `docs/reports/` (historic phase records) |
| `docs/FILE_INVENTORY.md` updated    | New files listed; the stale "named imports" claim is now true                          |

I deliberately **did not move or rename existing files**: the repo's own rule is to update the inventory and every doc link in the same change,
and there is no runtime/e2e verification available here to prove a large move is safe.

## Recommended next steps (not done)

Ordered by value for effort.

1. **Set a CSP** (SEC-11). Highest remaining security value: it turns any future escaping slip into a non-event. The inline anti-flash scripts need hashes or a move to external files first.
2. **Run `npm run test:rules` and `npm run test:e2e`** locally, then apply the rules proposal.
3. **Replace the blank Twitter/LinkedIn icons** (FUN-08) with small inline SVGs.
4. **Split the three largest modules** along their existing sections: `settings.js` (1,867 lines), `reader.js` (1,554), `settings.css` (4,235). Do it one file at a time with the Playwright suite as the safety net.
5. **Turn on `checkJs` gradually** (e.g. a `// @ts-check` per folder, starting with `src/services/`), since `tsc` currently covers only 20 `.ts` files.
6. **Server-side sitemap** once Blaze is on (the function exists but is undeployed and invents a `lastmod`), or a build-time Firestore fetch with a read-only credential, so tales are listed without hard-coded ids.
7. **Workload Identity Federation** for the deploy workflow instead of a long-lived service-account JSON secret.
8. **Pin the `@latest` MCP servers** in `opencode.json` and check its schema against current OpenCode docs.
9. **Decide on production source maps** (currently published).
