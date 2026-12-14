# TaleTranscend audit report — `feat/app-shell-template` branch

**Date:** 2026-12-14 · **Method:** repo-auditor twelve-pillar framework, static review plus executed checks
**Scope:** the uploaded source archive (410 files, no `.git`, no `node_modules`).
**Not in scope / not possible here:** the live site, production Firestore data, browser-level runtime audit.

## How to read confidence

| Label        | Meaning                                                                            |
| ------------ | ---------------------------------------------------------------------------------- |
| **Verified** | I ran code or a test that demonstrates it (the exploit or failure was reproduced). |
| **Likely**   | Directly supported by the code or config I read, not executed.                     |
| **Possible** | Plausible from the code; needs a check I could not do.                             |
| **Unknown**  | Could not be determined from the archive.                                          |

## Executive summary

**Verdict as received: production-ready with important fixes.** The engineering baseline is strong
(lint, Prettier, token lint and type-check all clean; 1,083 of 1,084 tests passing; no orphaned modules;
clear ADRs). But the audit found **three Verified high-severity security bugs** that this baseline did not catch,
a deploy workflow that would ship a non-functional build, and a number of places where code, config and
documentation contradict each other.

Everything marked **Fixed** below was applied, covered by tests where it is testable, and re-verified:
lint, format, token lint, type-check, **1,116 tests passing / 0 failing**, production build green.

### Baseline (before any change)

| Check                                                       | Result                                                      |
| ----------------------------------------------------------- | ----------------------------------------------------------- |
| `eslint`, `tsc --noEmit`, `prettier --check`, `lint:tokens` | all clean                                                   |
| `vitest run`                                                | 1,083 passed, **1 failed** (sitemap test needs git history) |
| `npm run build`                                             | passed; `vendor-icons` chunk 411 kB                         |
| `npm audit --omit=dev`                                      | 11 advisories (1 critical, 7 high)                          |

### After

| Check                          | Result                                                                                         |
| ------------------------------ | ---------------------------------------------------------------------------------------------- |
| Lint / format / tokens / types | all clean                                                                                      |
| `vitest run`                   | **1,116 passed, 0 failed**, 3 skipped (2 pre-existing, 1 git-dependent) across 115 files       |
| `npm run build`                | passed; `vendor-icons` 411 kB → **25.5 kB** (gzip 94 → 7.7 kB); PWA precache 2,580 → 2,228 KiB |
| Direct prod advisories         | **0** (zod, dompurify, vite updated); 8 transitive remain, none shipped to the browser         |

## Findings

Status: **Fixed** (applied + verified) · **Proposed** (patch drafted, not applied, needs your run) · **Open** (needs a decision or a check).

### Security

| ID     | Sev    | Conf                      | Finding                                                                                                                                                                                                                                                                                                                                                                                                                     | Status                                                          |
| ------ | ------ | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| SEC-01 | High   | Verified                  | **Stored XSS via reader TOC.** A chapter heading like `## a&quot;onmouseover=&quot;alert(1)` (no quote characters typed) puts real quotes in the heading `id`; `templates.js` wrote `data-section-id="${s.id}"` unescaped, producing a live `onmouseover` handler on the reader's page. Any anonymous user can be an author.                                                                                                | Fixed                                                           |
| SEC-02 | High   | Verified                  | **Stored XSS via tale `era`.** `library/ui.js` wrote `data-era="${era}"` unescaped; `era` is author-controlled and not validated by rules. Runs for every visitor to the library.                                                                                                                                                                                                                                           | Fixed                                                           |
| SEC-03 | High   | Verified (logic executed) | **Open redirect after login.** `safeReturnTarget` blocked `//` and `\` but not `/<TAB>/evil.com`; browsers strip tab/CR/LF before parsing, so it resolves off-site. `resolveHref` adds no second check. ADR 0005 claims this is safe.                                                                                                                                                                                       | Fixed                                                           |
| SEC-04 | Medium | Verified                  | **AI key sources contradict ADR 0003.** `app.config.js` exported `AI_API_KEY = VITE_GEMINI_API_KEY` (inlined into the public bundle if ever set), and `window.__GEMINI_KEY__` was read in three places. `CONTRIBUTING.md` told contributors to set the key.                                                                                                                                                                 | Fixed                                                           |
| SEC-05 | Medium | Verified                  | Gemini key sent in the URL query string (and a second, divergent Gemini client in `profile/ai-name.js` did the same).                                                                                                                                                                                                                                                                                                       | Fixed                                                           |
| SEC-06 | Medium | Likely                    | **Author contact email is world-readable** (`users/{uid}` is `allow read: if true`; the email is also copied into every public tale) and the form pre-fills the _sign-in_ email without saying it will be published.                                                                                                                                                                                                        | Partly fixed (disclosure added); architecture decision **Open** |
| SEC-07 | Medium | Likely                    | **Rules gaps:** `authorId` mutable on update; a moderator's `rejected` can be flipped back to `published` by the author; `commentCount`/`bookmarkCount` writable to any value by any signed-in user although no client writes them; reaction document id not bound to the user (unlimited reactions); comment authors can change `isHidden`/`isPinned`/`reportCount` while editing, and comments can be created pre-pinned. | **Proposed** (needs `npm run test:rules`)                       |
| SEC-08 | Medium | Likely                    | **Moderator = admin.** `isAdmin()` is true for `moderator`, so moderators can read other users' drafts/notifications, delete tales and write admin collections. `setModeratorClaim` implies a lesser role.                                                                                                                                                                                                                  | Open (decision)                                                 |
| SEC-09 | Medium | Verified                  | Direct dependency advisories: `dompurify` (the sanitizer), `zod`, `vite`.                                                                                                                                                                                                                                                                                                                                                   | Fixed                                                           |
| SEC-10 | Low    | Verified                  | Transitive advisories (`grpc-js`, `protobufjs`, `websocket-driver`, `nanoid`, `postcss`…) come via Firebase's Node entry points and build tools; checked absent from the built JS (the only `nanoid` match is zod's format name).                                                                                                                                                                                           | Accepted / monitor                                              |
| SEC-11 | Medium | Verified                  | No `Content-Security-Policy` header on either host. With SEC-01/02 this is the missing second layer. Adding one needs nonces/hashes for the inline scripts in the page heads.                                                                                                                                                                                                                                               | Open                                                            |

### Correctness and behaviour

| ID     | Sev    | Conf     | Finding                                                                                                                                                                                                                                                                       | Status                                            |
| ------ | ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| FUN-01 | Medium | Verified | **AI continuation continued from the wrong place.** `sanitizePrompt` ran on the _assembled_ prompt: it stripped every newline (all paragraph structure) and cut the prompt at 2,000 chars, dropping the _end_ of a long draft, which is the part the model must continue.     | Fixed                                             |
| FUN-02 | Medium | Likely   | **`deploy.yml` builds with no `VITE_FIREBASE_*` values**, while `firebase.config.js` reads only those. A deploy via the workflow would publish a build with an undefined Firebase config.                                                                                     | Fixed (needs you to set repository variables)     |
| FUN-03 | Medium | Verified | `/sitemap` is routed in `routes.js`, the Vite dev server and `vercel.json`, but **not in `firebase.json`**, the production host, so it 404s there.                                                                                                                            | Fixed + parity test                               |
| FUN-04 | Low    | Verified | `vercel.json` lacked `/settings/:path*` (Firebase had it).                                                                                                                                                                                                                    | Fixed                                             |
| FUN-05 | Medium | Unknown  | `sitemap.xml` lists 5 hard-coded tale ids (`gilgamesh`, …) that appear in neither seed script nor the e2e data (those use `tale-008`…`tale-031`). If they don't exist in production, the sitemap points search engines at empty pages.                                        | Open (question 3)                                 |
| FUN-06 | Low    | Verified | Sitemap listed each tale/chapter twice (clean URL + `?id=` form), listed private `/shelf` and `/contribution`, and there was no `robots.txt`; private pages were indexable.                                                                                                   | Fixed                                             |
| FUN-07 | Low    | Verified | `commentCount` and `bookmarkCount` are never written in production (no client writer, functions not deployed). ADR 0004 calls the rule exception "the permanent production mechanism"; `functions/README` says the client doesn't touch `commentCount`. Neither is displayed. | Documented; permission removed in SEC-07 proposal |
| FUN-08 | Low    | Verified | Lucide 1.x no longer exports `Twitter` / `Linkedin`; those registry entries were `undefined`, so the reader's author-social icons (`data-lucide="twitter"`) render blank.                                                                                                     | Open                                              |
| FUN-09 | Low    | Verified | Gemini requests had no timeout and up to 14 s of retry backoff.                                                                                                                                                                                                               | Fixed                                             |

### Delivery, CI and dependencies

| ID     | Sev    | Conf                  | Finding                                                                                                                                                                                                                                                             | Status                      |
| ------ | ------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| OPS-01 | Medium | Verified              | CI and deploy used **Node 20, end-of-life since April 2026**.                                                                                                                                                                                                       | Fixed (22)                  |
| OPS-02 | Medium | Verified              | CI ran lint and type-check but not `format:check`, `lint:tokens` or `build`, all of which `npm run verify` covers.                                                                                                                                                  | Fixed                       |
| OPS-03 | Medium | Verified              | Manual deploy had no verification gate and used a depth-1 checkout (every sitemap `lastmod` would equal the deploy date).                                                                                                                                           | Fixed                       |
| OPS-04 | Low    | Verified              | `.husky/pre-commit` used the husky shim that is deprecated in v9 and removed in v10.                                                                                                                                                                                | Fixed                       |
| OPS-05 | Low    | Verified              | Error-page codes were maintained in three places ("kept in sync with…" comment).                                                                                                                                                                                    | Fixed (single list + guard) |
| OPS-06 | Low    | Verified              | `@utils` alias existed only in `vitest.config.js`: code using it would pass tests and fail the build.                                                                                                                                                               | Fixed                       |
| OPS-07 | Low    | Verified              | Deprecated stub types `@types/firebase`, `@types/dompurify` installed; `dotenv` (scripts only) in production dependencies.                                                                                                                                          | Fixed                       |
| OPS-08 | Low    | Verified (2026-12-14) | Firebase `Cache-Control: must-revalidate` is declared for `**/*.html`; requests for clean URLs (`/library`) and rewrites (`/tales/x`) did not match that pattern, so they kept the 1 h default cache. Fixed by a `/**` `no-cache` rule ordered before `/assets/**`. | Fixed                       |
| OPS-09 | Info   | Verified              | `opencode.json` uses unpinned `@latest` `npx -y` servers; its `mcp` block shape (`timeout`/`servers` keys) may not match the current schema.                                                                                                                        | Open                        |
| OPS-10 | Info   | Verified              | Production source maps are published (`sourcemap: true`). Fine for an MIT repo; a choice to confirm.                                                                                                                                                                | Noted                       |

### Performance

| ID      | Sev    | Conf     | Finding                                                                                                   | Status          |
| ------- | ------ | -------- | --------------------------------------------------------------------------------------------------------- | --------------- |
| PERF-01 | Medium | Verified | `await import('lucide')` made the whole icon library reachable: **411 kB** (94 kB gzip) for 140 icons.    | Fixed → 25.5 kB |
| PERF-02 | Low    | Verified | `manualChunks` matched substrings (`includes('idb')`, `includes('zod')`) rather than package directories. | Fixed           |

### Architecture and maintainability

| ID     | Sev    | Conf     | Finding                                                                                                | Status                 |
| ------ | ------ | -------- | ------------------------------------------------------------------------------------------------------ | ---------------------- |
| ARC-01 | Medium | Verified | Two independent Gemini clients (endpoint, model and fetch logic duplicated), with divergent behaviour. | Fixed (one client)     |
| ARC-02 | Low    | Verified | Routes are declared in four places (client table, Firebase, Vercel, Vite dev).                         | Guarded by parity test |
| ARC-03 | Info   | Verified | Very large modules: `settings.js` 1,867 lines, `reader.js` 1,554, `settings.css` 4,235.                | Open (roadmap)         |
| ARC-04 | Info   | Verified | `tsc` checks only 20 `.ts` files (`checkJs` is off), so the JavaScript is not type-checked.            | Open (roadmap)         |
| ARC-05 | Info   | Verified | `vendor-core` grew 96 → 122 kB with the patched zod/dompurify.                                         | Accepted               |

### Documentation

DOC-01 to DOC-08, all **Fixed**: see the [conflicts register](2026-12-14-conflicts-register.md).

## Strengths worth keeping

- Clean static baseline and a design-token linter that actually enforces the design system.
- No orphaned modules; schema validation (zod) on the client boundary; escaping helpers used consistently in most templates.
- ADRs that explain _why_ (BYOK AI, permission-level rules, no Cloud Functions on Spark).
- Emulator-backed rules tests and Playwright accessibility/e2e suites exist.
- Rules deny by default and the tale/chapter/comment ownership model is mostly sound.

## What I could not verify

- **Firestore rules tests and Playwright e2e were not run**: the emulator JAR and browsers can't be downloaded in this environment. Run `npm run test:rules` and `npm run test:e2e` locally.
- **The live site**: caching was checked and fixed on 2026-12-14 (OPS-08); whether the five sitemap tales exist is still open (FUN-05).
- **Whether the author-email behaviour matches your intent for production data** (SEC-06).
- **Browser behaviour of the open redirect** was shown with the WHATWG URL parser (what browsers implement), not in a real browser.
