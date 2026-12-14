# Conflicts register

Places where two parts of the repository disagree. For each: what conflicts, which side was right, and what was done.
IDs refer to the [audit report](2026-12-14-audit-report.md).

## Code vs. decision record

| #   | Conflict                                                                                                                                                                                                                                | Right side                                                        | Resolution                                                                                               |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| C1  | ADR 0003 says `app.config.js` has **no** client-side AI key export and regressions must be flagged. Code exported `AI_API_KEY` from `VITE_GEMINI_API_KEY`, and read `window.__GEMINI_KEY__` in 3 files.                                 | ADR                                                               | Removed both. One resolver: `getStoredApiKey()` (localStorage only). (SEC-04)                            |
| C2  | ADR 0005 says return-URL handling is safe from open redirects. It was not (`/<TAB>/evil.com`).                                                                                                                                          | ADR's intent                                                      | Hardened `safeReturnTarget`; added regression tests. (SEC-03)                                            |
| C3  | ADR 0004 says the `commentCount`/`bookmarkCount` rule exception is the "permanent production mechanism". No client code writes either field and the functions that would are not deployed.                                              | Neither: the field is dead                                        | Documented. The rules proposal narrows the exception to `reactionCount` (the only real writer). (FUN-07) |
| C4  | The data model has `submitted` / `rejected` / `moderationNotes` and admin-only `moderationLogs`, but `publish.js` auto-approves (`reviewedBy: 'auto-approve'`) and rules let an author set any status, including reversing a rejection. | Open publishing looks intentional; reversal of a rejection is not | Proposal: an admin must lift a rejection. Auto-approve left as is (question 4). (SEC-07)                 |
| C5  | `functions/src/admin/setModeratorClaim` guards "only admins may grant moderator" (a lesser role), but `isAdmin()` in rules treats moderators as full admins.                                                                            | Unclear                                                           | Open (question 5). (SEC-08)                                                                              |

## Code vs. configuration

| #   | Conflict                                                                                                   | Resolution                                                                                  |
| --- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| C6  | `/sitemap` served by `routes.js`, Vite dev and Vercel but not Firebase Hosting (production).               | Added to `firebase.json`; `hosting-parity.test.js` now guards it. (FUN-03)                  |
| C7  | `vercel.json` lacked `/settings/:path*`.                                                                   | Added. (FUN-04)                                                                             |
| C8  | Error codes listed in `vite.config.js`, `generate-error-pages.js` and `routes.js`.                         | One list in `scripts/lib/error-codes.mjs`; generator throws if its copy disagrees. (OPS-05) |
| C9  | `@utils` alias in `vitest.config.js` only.                                                                 | Removed (unused). (OPS-06)                                                                  |
| C10 | `deploy.yml` builds without the variables `firebase.config.js` requires.                                   | Variables wired from repository `vars`. (FUN-02)                                            |
| C11 | Two Gemini clients (`ai.service.js`, `profile/ai-name.js`) with different retry, timeout and key handling. | `ai-name.js` is now a thin wrapper over the shared client. (ARC-01)                         |
| C12 | Sitemap script emits a URL for tales that the seed data doesn't contain.                                   | Flagged in code and report; question 3. (FUN-05)                                            |

## Code vs. documentation (all fixed)

| #      | Document said                                                         | Reality                                                                             | Fixed in                       |
| ------ | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------ |
| DOC-01 | README: "Current rules use test-mode logic."                          | Production rules, deny-by-default, emulator-tested                                  | `README.md`                    |
| DOC-02 | README / ARCHITECTURE: anonymous auth only, no recovery               | Google, email and guest sign-in exist (ADR 0005)                                    | `README.md`, `ARCHITECTURE.md` |
| DOC-03 | ARCHITECTURE: published content readable "by all authenticated users" | Readable by anyone (`allow read: if true` on `users/*`, visibility checks on tales) | `ARCHITECTURE.md`              |
| DOC-04 | README structure: `pages/404/`, "11 pages"                            | `pages/errors/`, plus `settings/` and `toc/`; 21 views (10 + 11 generated)          | `README.md`                    |
| DOC-05 | CONTRIBUTING: "fill in … Gemini API key" in `.env`                    | ADR 0003: no key in env                                                             | `CONTRIBUTING.md`              |
| DOC-06 | `functions/README`: deploy workflow runs "on every push"              | `workflow_dispatch` only                                                            | `functions/README.md`          |
| DOC-07 | CONVENTIONS: `src/shared/components/`, `apiKeyModal/`                 | `src/ui/components/`, `geminiModal.js`                                              | `docs/CONVENTIONS.md`          |
| DOC-08 | FILE_INVENTORY: icons use "named imports" keeping the bundle small    | It used a whole-namespace import (411 kB) until this audit; now true                | `docs/FILE_INVENTORY.md`       |

## Checked and _not_ a conflict

- `AGENTS.md` mentions `directives/instantiate_project_skills.md` etc.: those belong to the separate brand-leo-utils repo.
- Soft navigation in `router.js` vs. "no client-side router" in the README: ARCHITECTURE describes the narrow three-shell soft-nav accurately.
- `sanitizeHtml` allowing `class`/`id`/`style`: the app generates those itself (`materialize`, heading ids) _after_ escaping the author's text, so removing them would break rendering. SEC-01 was a different gap (an unescaped id re-used in another template).
