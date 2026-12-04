# Process, State Tracking & Release Rules

Governs engineering workflow, `PROJECT_STATE.md`, `IndexedDB` migrations, CI/CD, and releases. Full reference: `SPEC-FLOW-01`, `SPEC-OPS-01`, `STATE-01`.

## 1. End-to-End Lifecycle (`SPEC-FLOW-01`)
Follow the 8-stage flow: `Research & Spike → Spec & ADR → Plan & State Sync → Dev & TDD → Self-Audit → Automated & Real-Device QA → Release & Deploy → Ops & Post-Mortem`.
- Verify upstream API facts against official docs/MCP before specifying or coding.
- Every `P0/P1` production incident requires a Post-Mortem regression `TC` in `SPEC-QA-01` (and a new `BR` if architectural).

## 2. State Synchronization (`docs/PROJECT_STATE.md`)
Update `docs/PROJECT_STATE.md` in the **same commit/PR** whenever:
- A Milestone changes state (`NOT_STARTED | IN_PROGRESS | GATE_REVIEW | COMPLETED`).
- Any `FR-xx` changes state (`PLANNED | SPEC_READY | IN_SPIKE | IN_DEV | IN_QA | DONE | BLOCKED`).
- A document transitions between `DRAFT | IN_REVIEW | APPROVED | DEPRECATED`.
- An Open Decision (`OD-xx`) is added, updated, or resolved.

## 3. Git, Docs-Sync & Versioning
- Use trunk-based short-lived branches (`feat/*`, `fix/*`, `docs/*`, `perf/*`, `refactor/*`, `spike/*`) from green `main` and Conventional Commits (`feat:`, `fix:`, `docs:`, `perf:`, `refactor:`, `test:`, `ci:`, `chore:`).
- **Docs-Sync Rule**: Any change to `FR`, `UC`, `BR`, `AppError` (`LL-*`), or protocol contracts MUST update the matching `docs/specs/*` file in the same PR. Update `CHANGELOG.md` for `feat:`, `fix:`, and `perf:` PRs.
- Android `versionCode` formula: `X * 1_000_000 + Y * 10_000 + Z * 100 + RC` (GA = `99`), synced via `scripts/sync-version.mjs`.

## 4. Storage, PWA & Deployment Safety
- **IndexedDB**: Keep optional-field additions schemaless (do not bump `DB_VERSION`). On `DB_VERSION` bumps, run a version-less snapshot before upgrade, handle `onversionchange`/`onblocked`, and catch `VersionError` with a version-less fallback (`LL-DB-601`) for safe Cloudflare rollbacks.
- **PWA Safety (`BR-31`)**: Never auto-reload while `SessionState !== 'Idle'`. Disable Service Worker in `VITE_TARGET=capacitor` builds and use `@capacitor-community/sqlite` for `M3` native storage.
- **Cloudflare `_headers`**: Enforce `no-cache, no-store, must-revalidate` on `/sw.js`, `/registerSW.js`, `/index.html`, `/manifest.webmanifest`, and strict CSP locking `connect-src` to `'self'`, `https://generativelanguage.googleapis.com`, and `wss://generativelanguage.googleapis.com`.
- **Cloudflare D1 (Optional `ADR-005`)**: Keep D1 schema changes additive in `migrations/` (bound via `wrangler.toml`) and run `npx wrangler d1 migrations apply <D1_DATABASE_NAME> --remote` in `deploy-web.yml` only when `D1_DATABASE_ID` is configured.
