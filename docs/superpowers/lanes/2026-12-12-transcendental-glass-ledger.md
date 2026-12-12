# Ledger — transcendental glass surfaces

Date: 2026-12-12 · Branch: feat/transcendental-glass-surfaces · Base: d3e94e0

## Rulings made by the builder (user said "do whichever is convenient")

1. **Token flip carries the sweep.** `--bg-elevated` (`--grey-900` → 6% white) and
   `--bg-overlay` (`--grey-850` → 8% white). Per-selector edits only where a near-opaque
   raw composition (0.85–1.0) or a missing blur remained: 13 selectors.
2. **No new `.glass-well` class.** The only long-form prose surface outside the reader is
   `.manuscript-textarea`, which got the well inline (72% `--bg-base` + inset hairline, no blur).
   An unused class in `components.css` would have been vocabulary nobody adopted.
3. **`.editor-layout` converted, exemption removed.** The contribution page floor became a
   pane, so the allowlist entry was deleted instead of retained — the ratchet only shrinks.
4. **Image scrims stay dark.** `.card-image-wrap`, tale hero gradients, `.reliquary-item__pill`,
   `.app-theme-card__indicator` are legibility scrims, not panes; lightening them would cost
   image legibility for an effect nobody sees.
5. **Placeholders fixed (pre-existing bug).** `.manuscript-title::placeholder` was 10% alpha,
   `.manuscript-textarea::placeholder` 15% — invisible, and worse once a well sat behind them.
   Both now `var(--text-muted)`, matching every other input in the app.
6. **Population legend only.** 13 near-duplicate `[data-app-theme='light'|'dark']`-style
   `.legend` rules in `home.css` were left alone (dark/light out of scope).
7. **Contrast evidence is the dev-server audit, not the emulator spec.**
   `e2e/specs/contrast.spec.js` needs the Firebase emulators and was not run; the audit measured
   the same populated surfaces against real data instead (library 47 nodes, toc 401, profile 39,
   settings 30, shelf 18, contribution 33).

## Evidence

- `npm run lint:tokens` → 0 violations, both new rules active.
- `npm run audit:contrast -- --theme transcendental|light|dark` → 0 failures each.
- `npx vitest run` → 1063 passed, 2 skipped.
- Rendered: `#sidebar .sidebar-inner` rgba(3,3,5,0.5)+blur(16px), `.command-panel` tint+blur,
  `.identity-card` transparent+blur(20px), `.settings-card` rgba(255,255,255,0.06),
  `.manuscript-textarea` rgba(3,3,5,0.72); overflowX 0 on five pages at 1112px.

## Skipped

- No pixel check at ≥1200px or <768px (the browser tab cannot be resized from here).
- The emulator-backed populated contrast spec.
