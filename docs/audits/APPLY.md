# Applying the patch set

The changes are delivered as patch files so you can review and apply them yourself.
Run everything from the repository root. Commands work in Git Bash, macOS/Linux shells and PowerShell.

## 1. Prepare

Copy the delivered `patches/` folder into the repository root. It is only a working folder, so keep it out of Git:

```bash
echo patches/ >> .git/info/exclude
git checkout -b audit/2026-12-14-fixes
git status            # should be clean
```

## 2. Dry-run, then apply (in this order)

```bash
git apply --check patches/01-security.patch        && git apply patches/01-security.patch
git apply --check patches/02-hosting-seo-config.patch && git apply patches/02-hosting-seo-config.patch
git apply --check patches/03-icons-performance.patch  && git apply patches/03-icons-performance.patch
git apply --check patches/04-ci-deps.patch         && git apply patches/04-ci-deps.patch
git apply --check patches/05-docs.patch            && git apply patches/05-docs.patch
```

`--check` changes nothing; if it errors, stop and tell me the file it names (usually the file changed since the archive was taken).
Each patch covers a separate set of files, so they can be applied independently, in any order.

## 3. Install and verify

```bash
npm ci
npm run verify        # format, lint, tokens, types, unit tests
npm run build
```

Expected: all green; `vendor-icons-*.js` about 26 kB.

## 4. One-time GitHub setup (needed for the deploy workflow)

Repository → Settings → Secrets and variables → Actions → **Variables**: add
`VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`,
`VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`,
`VITE_FIREBASE_MEASUREMENT_ID` (same values as your local `.env`). They are public web identifiers, not secrets.

## 5. Commit

```bash
git add -A && git commit -m "fix: security, hosting parity, delivery and docs from 2026-12-14 audit"
```

## 6. The proposed rules (separate, not verified)

```bash
npm run test:rules                                        # baseline: must pass first (needs Java 21)
git apply --check patches/06-PROPOSED-firestore-rules.patch && git apply patches/06-PROPOSED-firestore-rules.patch
npm run test:rules                                        # must pass with the 11 new tests
```

If any test fails, **do not deploy the rules**: send me the failure output. Deploying rules is what
`firebase deploy --only firestore:rules` (or the manual deploy workflow) does.

## 7. Quick manual checks after deploying

- `https://<your-host>/sitemap` shows the table of contents (was a 404 on Firebase).
- `https://<your-host>/login.html?returnUrl=%2F%09%2Fevil.example` signs you in and lands on the app, not on evil.example.
- `curl -I https://<your-host>/library` → look at `Cache-Control` (audit item OPS-08).
