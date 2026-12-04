# Phase 1A / M1-A — Core Data, Cloud Sync, Scoring & Content Packs Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement LingoLive's M1 data/storage layer (8 IndexedDB stores + `VersionError` guard + WebCrypto Vault), optional Cloudflare D1 delta sync (`functions/api/sync.ts` + `CloudSyncAdapter`), scoring/language core (`ToeicScaler`, `IeltsScaler`, `ActiveSpeakingCalculator`, `WpmSpmCpmCalculator`, `LanguageRegistry`, lazy `pinyin-pro`), prompt/mistake/lookup core, and validated starter `EN + ZH + TOEIC Q1–Q11` content packs while preserving initial Web JS `< 180KB` gzipped.

**Architecture:** Unidirectional layering `src/ui/ -> src/state/ -> src/core/ -> src/adapters/` (zero DOM/WebAudio/IndexedDB/Worker imports inside `src/core/`). Web storage adapters implement `LocalDbAdapter`, `SecureKeyStorageAdapter`, and `CloudSyncAdapter` cleanly so M3 Capacitor/Tauri adapters drop in via `createPlatformAdapters(VITE_TARGET)` without altering core logic. `functions/api/sync.ts` exports pure `handleSyncRequest(request, env)` isolated under `tsconfig.functions.json` (`@cloudflare/workers-types`) for zero-cloud Vitest contract testing.

**Tech Stack:** TypeScript 5 (`strict: true`), `idb`, `zod`, `pinyin-pro` (dynamic `import()` only), `zustand` (installed for M1-B), `lucide-react`, `@tailwindcss/vite`, `vite-plugin-pwa`, Cloudflare Pages Functions + D1 SQLite, Vitest + `fake-indexeddb`.

**Spec:** [2026-12-04-phase-1-m1-core-web-pwa-design.md](../specs/2026-12-04-phase-1-m1-core-web-pwa-design.md) (`SPEC-P1-M1` `v1.1`), [05-data-models-and-prompts.md](../../05-data-models-and-prompts.md) (`DOC-05` `v1.2`), [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) (`SPEC-API-01` `v1.2`), [scoring-and-rubric-spec.md](../../specs/scoring-and-rubric-spec.md) (`SPEC-SCORE-01` `v1.2`), and [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) (`SPEC-ERR-01` `v1.2`).

## Global Constraints

- `src/core/` MUST NEVER import DOM globals (`window`, `document`, `AudioContext`, `IndexedDB`, `localStorage`, or raw `WebSocket`). Inject WebCrypto `subtle` via `globalThis.crypto` cleanly in `BackupCrypto` only where standard WebCrypto exists or accept DI for tests.
- Strict 8 IndexedDB Object Stores (`apiKeys`, `settings`, `sessions`, `audioBlobs`, `mistakes`, `phrasebook`, `customScenarios`, `vaultMeta`) + `updatedAt` indexes on synced stores; `vaultMeta` stores non-extractable `wrappingKey` and encrypted `syncToken` locally ONLY (NEVER exported in `BackupExportPayload` or pushed to Cloud D1).
- Default JSON export sets `includeApiKeys: false` and omits `encryptedApiKeys` (`undefined`); encrypted backup & D1 `encryptedKeyVault` MUST use `PBKDF2-HMAC-SHA-256`, `iterations: 600_000`, `16`-byte random salt, `12`-byte random IV, `AES-256-GCM`; wrong passphrase throws `LL-AUTH-105` (backup) / `LL-SYNC-804` (sync).
- `IndexedDbAdapter` MUST handle `VersionError` by falling back to version-less `indexedDB.open(DB_NAME)` and verifying core object stores (`LL-DB-601`/`LL-DB-607`), attach `onversionchange`/`onblocked`, run pre-upgrade snapshot check, and evict `audioBlobs` FIFO when `> 50MB` or `> 15 sessions` while keeping `sessions`/`mistakes`/`phrasebook` intact.
- `functions/api/sync.ts` MUST fail closed (`503 SYNC_NOT_CONFIGURED` if `!env.SYNC_TOKEN?.trim()`), compare `SHA-256(provided)` vs `SHA-256(env.SYNC_TOKEN)` via `crypto.subtle.timingSafeEqual` (`401` on mismatch), enforce `1_048_576` B body limit (`413`), max `100` upserts, `262_144` B/item, reject binary audio & raw `AIza...`/`AQ....` keys (`400`), clamp `client_updated_at <= serverNow + 300_000`, use atomic LWW `ON CONFLICT` SQL, and paginate pulls (`limit <= 200`) by monotonic `(server_updated_at, entity_type, entity_id)` composite cursor.
- `pinyin-pro` MUST NEVER enter the initial entry JS chunk (`dist/assets/index-*.js` `< 184_320` B gzipped); all `public/packs/` JSON packs must pass Zod validation and exam `.webp` images must be `<= 51_200` B (`<= 720px` wide).
- Vitest coverage MUST maintain `>= 80%` across `src/core/**` and `src/adapters/**`.

## Review Focus

1. Clock-skew & LWW conflict overwrite on Cloud D1 Sync (`client_updated_at` clamped vs monotonic `server_updated_at` composite cursor across multiple devices) — pinned in Task 3 `tests/functions/sync.test.ts`.
2. Safari/Cloudflare Web rollback `VersionError` on IndexedDB (stored DB version > app `TARGET_DB_VERSION`, missing core store → `LL-DB-607`, intact stores → `versionless_fallback`) — pinned in Task 2 `tests/adapters/web/IndexedDbAdapter.test.ts`.
3. `SYNC_TOKEN` or raw API key leaking into `BackupExportPayload`, `AppSettings` sync, or unencrypted D1 payload — pinned in Tasks 1, 2, 3 tests.
4. PTT immediate-speech spike at `0–200ms` inflating EMA `noiseFloor`, or `activeSpeakingSec < 6` returning `Infinity` instead of `null` — pinned in Task 4 `tests/core/scoring/*.test.ts`.
5. `pinyin-pro` statically imported into entry bundle or missing dynamic fallback — pinned in Tasks 4 & 6 (`npm run build` check + `LanguageRegistry.test.ts`).

---

### Task 1: Core Storage Models, Zod Schemas, Ports, `BackupCrypto` (`PBKDF2 600_000`) & `FifoCleanup`

**Files:**
- Create: `src/core/storage/types.ts`, `src/core/storage/schemas.ts`, `src/core/storage/ports.ts`, `src/core/storage/BackupCrypto.ts`, `src/core/storage/FifoCleanup.ts`
- Test: `tests/core/storage/schemas.test.ts`, `tests/core/storage/BackupCrypto.test.ts`, `tests/core/storage/FifoCleanup.test.ts`

**Interfaces:**
- Consumes: `LingoAppError`, `createAppError` from `src/core/errors/AppError.ts`; `bytesToBase64` from `src/core/audio/wavEncoder.ts`
- Produces:
  - `src/core/storage/types.ts`: all `DOC-05` v1.2 data model interfaces (`LanguageCode`, `TrackId`, `TrainingMode`, `MistakeCategory`, `ApiKeyProfile`, `AppSettings`, `SessionRecord`, `TurnRecord`, `EvaluationDimensionScore`, `EvaluationResult`, `TurnAudioBlob`, `MistakeEntry`, `PhrasebookEntry`, `CustomScenarioRecord`, `VaultMetaRecord`, `LocalCipherEnvelope`, `EncryptedVaultEnvelope`, `BackupExportPayload`, `SyncEntityType`, `SyncEntityEnvelope`, `SyncDeltaRequest`, `SyncDeltaResponse`, `LanguageProfile`, `WarmupPhrase`, `GuidedTemplate`, `ScenarioPack`, `ExamQuestionItem`, `ExamPack`, `PackManifest`, `WordLookupResult`)
  - `src/core/storage/schemas.ts`: Zod runtime schemas (`ScenarioPackSchema`, `ExamPackSchema`, `LanguageProfileSchema`, `PackManifestSchema`, `EncryptedVaultEnvelopeSchema`, `BackupExportPayloadSchema`, `SyncDeltaRequestSchema`, `WordLookupResultSchema`) and `parseWithSchema<T>(schema, data, errorCode)` helper
  - `src/core/storage/ports.ts`: `LocalDbAdapter`, `SecureKeyStorageAdapter`, `CloudSyncAdapter`, `GlobalHotkeyAdapter`, `PlatformAdapters` matching `SPEC-API-01` §4.1 + `SPEC-P1-M1` §2
  - `src/core/storage/BackupCrypto.ts`: `export const PBKDF2_ITERATIONS = 600_000`, `encryptVaultPayload(keys, passphrase)`, `decryptVaultPayload(envelope, passphrase, errorCode?: 'LL-AUTH-105' | 'LL-SYNC-804')`, `buildBackupPayload(data, passphrase?)`
  - `src/core/storage/FifoCleanup.ts`: `export interface AudioBlobMeta { id: string; sessionId: string; sizeBytes: number; createdAt: number }`, `planAudioFifoEviction(items: AudioBlobMeta[], maxMb: number, maxSessions: number): { evictIds: string[]; freedBytes: number }`

- [ ] **Step 1: Write failing tests (`schemas.test.ts`, `BackupCrypto.test.ts`, `FifoCleanup.test.ts`)**

Test:
- `schemas.test.ts`: valid & invalid `ScenarioPack`, `ExamPack`, `BackupExportPayload` (`LL-CNT-702` / `LL-DB-605`), `EncryptedVaultEnvelope` (`iterations: 600000`).
- `BackupCrypto.test.ts`: `TC-34` — `buildBackupPayload` with `includeApiKeys: false` leaves `encryptedApiKeys: undefined` and strips `syncToken`/`wrappingKey`; with `passphrase`, produces `PBKDF2-AES-GCM` `iterations: 600_000`, roundtrips keys cleanly, and rejects wrong passphrase with `LL-AUTH-105` (or `LL-SYNC-804` when passed); asserts Review Focus #3 (settings object sanitized of any accidental `syncToken`).
- `FifoCleanup.test.ts`: `TC-33` — 16 sessions evicts oldest session's blobs; `52MB` across 4 sessions evicts oldest blobs until `<= 50MB`, preserving newest session intact.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/storage/schemas.test.ts tests/core/storage/BackupCrypto.test.ts tests/core/storage/FifoCleanup.test.ts`
Expected: FAIL (missing modules).

- [ ] **Step 3: Implement `types.ts`, `schemas.ts`, `ports.ts`, `BackupCrypto.ts`, `FifoCleanup.ts`**

Use `globalThis.crypto.subtle` + `globalThis.crypto.getRandomValues` (standardized WebCrypto in browser & Node 22) and `bytesToBase64` for envelope serialization. Ensure `buildBackupPayload` clones `settings` without secret slots.

- [ ] **Step 4: Run tests and verify pass**

Run: `npm run typecheck && npm run lint && npx vitest run tests/core/storage`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/storage/types.ts src/core/storage/schemas.ts src/core/storage/ports.ts src/core/storage/BackupCrypto.ts src/core/storage/FifoCleanup.ts tests/core/storage/
git commit -m "feat(m1a): add storage schemas, adapter ports, PBKDF2 BackupCrypto, and FIFO planner"
```

---

### Task 2: Web Storage Adapters — `IndexedDbAdapter` (8 Stores + `VersionError` Guard) & `WebCryptoKeyVault`

**Files:**
- Modify: `package.json`, `vitest.config.ts`, `tsconfig.json` (`exclude: ["functions"]`)
- Create: `src/adapters/web/IndexedDbAdapter.ts`, `src/adapters/web/WebCryptoKeyVault.ts`
- Test: `tests/adapters/web/IndexedDbAdapter.test.ts`, `tests/adapters/web/WebCryptoKeyVault.test.ts`

**Interfaces:**
- Consumes: `types.ts`, `ports.ts`, `planAudioFifoEviction`, `createAppError`, `bytesToBase64`
- Produces:
  - `src/adapters/web/IndexedDbAdapter.ts`: `export const DB_NAME = 'lingo_live_db'`, `export const DB_VERSION = 1`, `export const CORE_STORE_NAMES = ['apiKeys','settings','sessions','audioBlobs','mistakes','phrasebook','customScenarios','vaultMeta']`, `export class IndexedDbAdapter implements LocalDbAdapter` (with optional `idbFactory` / `onUpgradeSnapshot` hook for deterministic unit testing of `VersionError` & pre-upgrade snapshots)
  - `src/adapters/web/WebCryptoKeyVault.ts`: `export class WebCryptoKeyVault implements SecureKeyStorageAdapter` (stores non-extractable AES-GCM wrapping `CryptoKey` and wrapped `sync_token` in Store #8 `vaultMeta`, stores wrapped `apiKey` cipher `{ v: 1, alg: 'AES-GCM', ivBase64, ctBase64 }` in `apiKeys`)

- [ ] **Step 1: Install M1 dependencies & configure `tsconfig.json` / `vitest.config.ts`**

Install deps: `npm install idb zustand lucide-react pinyin-pro` and devDeps: `npm install -D fake-indexeddb @cloudflare/workers-types tailwindcss @tailwindcss/vite vite-plugin-pwa`.
Add `"exclude": ["functions"]` in `tsconfig.json` and include `'src/adapters/**/*.ts'` in `vitest.config.ts` coverage targets.

- [ ] **Step 2: Write failing tests for `IndexedDbAdapter` and `WebCryptoKeyVault`**

Include Review Focus #2 & `TC-04`, `TC-33`, `TC-40`, `TC-42`:
- `IndexedDbAdapter.test.ts` (using `fake-indexeddb/auto` or isolated `IDBFactory`):
  - Creates all 8 stores + required indexes (`updatedAt`, `[language+createdAt]`, `[language+status]`, etc.).
  - `saveSessionWithAudio()` runs FIFO eviction across 16 sessions and across `> 50MB`, verifying `audioBlobs` count shrinks while all 16 `sessions` & `mistakes` remain intact.
  - Simulates `VersionError` when on-disk DB is at version 99 (higher than app `DB_VERSION = 1`) with all 8 stores present -> `open()` returns `{ mode: 'versionless_fallback' }` cleanly (`LL-DB-601` resilience); simulates higher-version DB missing a core store -> rejects with `LL-DB-607`.
  - Soft-deletes (`deletedAt`) filtered out on `listSessions()`/`listMistakes()`/`listPhrasebook()`/`listCustomScenarios()`, while preserved in `getChangesSince()` and merged LWW in `applySyncBatch()`.
- `WebCryptoKeyVault.test.ts`:
  - Stores key via `saveKey`, verifies raw IndexedDB `apiKeys` record contains encrypted `{ v: 1, alg: 'AES-GCM', ivBase64, ctBase64 }` JSON (NEVER raw `apiKey` string!), sets active key atomically, exports/imports raw keys cleanly, stores/reads/deletes `'sync_token'` inside `vaultMeta`.

- [ ] **Step 3: Run tests to verify failure**

Run: `npx vitest run tests/adapters/web/IndexedDbAdapter.test.ts tests/adapters/web/WebCryptoKeyVault.test.ts`
Expected: FAIL.

- [ ] **Step 4: Implement `IndexedDbAdapter.ts` and `WebCryptoKeyVault.ts`**

Note: In `WebCryptoKeyVault.ts`, store AES-GCM wrapping key as non-extractable `{ name: 'AES-GCM', length: 256 }` inside `vaultMeta` (`id: 'wrappingKey'`), cached in memory after first read/create. Handle environments without `navigator.storage?.persist` gracefully.

- [ ] **Step 5: Run tests and verify pass**

Run: `npm run typecheck && npm run lint && npx vitest run tests/adapters/web`
Expected: PASS.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json tsconfig.json vitest.config.ts src/adapters/web/IndexedDbAdapter.ts src/adapters/web/WebCryptoKeyVault.ts tests/adapters/web/IndexedDbAdapter.test.ts tests/adapters/web/WebCryptoKeyVault.test.ts
git commit -m "feat(m1a): add 8-store IndexedDbAdapter with VersionError guard and WebCryptoKeyVault"
```

---

### Task 3: Optional Cloud Sync (`functions/api/sync.ts`, `wrangler.toml`, `migrations/`, `CloudSyncAdapter`)

**Files:**
- Create: `wrangler.toml`, `tsconfig.functions.json`, `migrations/0001_create_sync_items.sql`, `functions/api/sync.ts`, `src/adapters/web/CloudSyncAdapter.ts`
- Test: `tests/functions/sync.test.ts`, `tests/adapters/web/CloudSyncAdapter.test.ts`

**Interfaces:**
- Consumes: `SyncEntityEnvelope`, `SyncDeltaRequest`, `SyncDeltaResponse`, `LocalDbAdapter`, `SecureKeyStorageAdapter`, `EncryptedVaultEnvelopeSchema`, `encryptVaultPayload`, `decryptVaultPayload`, `createAppError`
- Produces:
  - `functions/api/sync.ts`: `export interface SyncEnv { DB: D1DatabaseLike; SYNC_TOKEN?: string; ALLOWED_NATIVE_ORIGINS?: string }`, `export async function handleSyncRequest(request: Request, env: SyncEnv): Promise<Response>`, `export const onRequestPost`, `export const onRequestOptions`
  - `src/adapters/web/CloudSyncAdapter.ts`: `export class WebCloudSyncAdapter implements CloudSyncAdapter` (`syncDelta()`, `testConnection()`, `getLastStatus()`)

- [ ] **Step 1: Create `wrangler.toml`, `tsconfig.functions.json`, `migrations/0001_create_sync_items.sql` and write failing tests (`sync.test.ts`, `CloudSyncAdapter.test.ts`)**

Test in `tests/functions/sync.test.ts` (in-memory SQLite-like mock D1):
- Unset `SYNC_TOKEN` -> `503 { code: 'SYNC_NOT_CONFIGURED' }`; wrong token or different-length token -> `401` (never throws `RangeError`/`TypeError` on `timingSafeEqual`).
- Oversized body `> 1_048_576` bytes -> `413`; `> 100` upserts or invalid `entityType` or `data:audio/` WAV or raw `AIza...`/`AQ....` key -> `400`.
- **Review Focus #1 (Clock-skew & Atomic LWW)**: Device A (`client_updated_at = serverNow - 120_000`) pushes after Device B pulled at `serverNow`; Device B's cursor pull still receives Device A's item cleanly because `server_updated_at` is monotonic (`> cursor`) even though `client_updated_at < serverNow`! Stale push (`client_updated_at` older than D1's stored `client_updated_at`) returns in `conflicts[]` instead of overwriting newer D1 row!
- Composite cursor pagination with `limit: 2` across 5 items sets `hasMore: true` and exact `nextCursor` until drained.

Test in `tests/adapters/web/CloudSyncAdapter.test.ts`:
- `TC-41`: pushes dirty local entities, pulls remote changes across paginated cursors (`hasMore`), decrypts `encryptedKeyVault` with `passphrase` and calls `keyVault.importRawKeys()`; `LL-SYNC-804` on wrong passphrase.
- `TC-42`: `401` emits `LL-SYNC-801`; `503` / `500` / network failure emits `LL-SYNC-802` without dropping local dirty state or mutating `settings` with secrets.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/functions/sync.test.ts tests/adapters/web/CloudSyncAdapter.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `functions/api/sync.ts` and `src/adapters/web/CloudSyncAdapter.ts`**

Ensure `npx tsc -p tsconfig.functions.json --noEmit` passes cleanly with `@cloudflare/workers-types`.

- [ ] **Step 4: Run tests and verify pass**

Run: `npm run typecheck && npx tsc -p tsconfig.functions.json --noEmit && npm run lint && npx vitest run tests/functions tests/adapters/web`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add wrangler.toml tsconfig.functions.json migrations/0001_create_sync_items.sql functions/api/sync.ts src/adapters/web/CloudSyncAdapter.ts tests/functions/sync.test.ts tests/adapters/web/CloudSyncAdapter.test.ts
git commit -m "feat(m1a): add Cloudflare D1 delta sync endpoint, migrations, and WebCloudSyncAdapter"
```

---

### Task 4: Scoring Engine & Language Registry (`ToeicScaler`, `IeltsScaler`, `ActiveSpeakingCalculator`, `WpmSpmCpmCalculator`, `LanguageRegistry`, Lazy `ZH` Pinyin)

**Files:**
- Create: `src/core/scoring/ExamScorer.ts`, `src/core/scoring/ToeicScaler.ts`, `src/core/scoring/IeltsScaler.ts`, `src/core/scoring/ActiveSpeakingCalculator.ts`, `src/core/scoring/WpmSpmCpmCalculator.ts`, `src/core/languages/PhoneticsProvider.ts`, `src/core/languages/LanguageRegistry.ts`
- Test: `tests/core/scoring/ExamScorers.test.ts`, `tests/core/scoring/SpeechAnalytics.test.ts`, `tests/core/languages/LanguageRegistry.test.ts`

**Interfaces:**
- Consumes: `EvaluationDimensionScore`, `LanguageCode`, `LanguageProfile`
- Produces:
  - `src/core/scoring/ExamScorer.ts`: `ExamScorer` interface & `ExamScorerRegistry`
  - `src/core/scoring/ToeicScaler.ts`: `scaleToeicScore(dimensions, isPartialPart?)` (`raw 0..35 -> 0..200`, `10`-pt round, Lv `1..8`, `partialSampleWarning` when `maxRawScore <= 9`)
  - `src/core/scoring/IeltsScaler.ts`: `scaleIeltsBand(subScores: [number, number, number, number])` (`SPEC-SCORE-01` §1.1 `0.5` rounding)
  - `src/core/scoring/ActiveSpeakingCalculator.ts`: EMA `noiseFloor` (`init = 0.004`, `alpha = 0.05` on `< 0.05`, clamp `[0.002, 0.04]`, `speechThreshold = Math.max(0.010, noiseFloor * 2.5)`, `300ms` hangover reset on `!isMicGateOpen || isAiPlaying`)
  - `src/core/scoring/WpmSpmCpmCalculator.ts`: `calculateSpeedMetric(language, transcriptText, activeSpeakingSec)` (`< 6s -> null`, `en -> wpm`, `zh/ko -> spm`, `ja -> cpm`)
  - `src/core/languages/PhoneticsProvider.ts` & `src/core/languages/LanguageRegistry.ts`: `EN` & `ZH` built-in profiles, dynamic `import('pinyin-pro')` loaded ONLY when `language === 'zh'` (`TC-23`)

- [ ] **Step 1: Write failing tests (`ExamScorers.test.ts`, `SpeechAnalytics.test.ts`, `LanguageRegistry.test.ts`)**

Assert exact `TC-14`, `TC-18`, `TC-23`, and Review Focus #4:
- `IeltsScaler`: `[7,6,6,6] -> 6.5`, `[7,7,6,6] -> 6.5`, `[6,6,6,5] -> 6.0` (`5.75 -> 6.0`), `[5,5,5,4] -> 5.0` (`4.75 -> 5.0`).
- `ToeicScaler`: `28/35 -> 160` (Level 7), `35/35 -> 200` (Level 8), `0/35 -> 0` (Level 1), partial part `maxRaw = 6` -> flags `partialSampleWarning: true`.
- `ActiveSpeakingCalculator`: Review Focus #4 — initial `0–200ms` loud speech (`rmsEnergy = 0.25` at PTT down) does NOT inflate `noiseFloor` (`<= 0.04`), so `activeSpeakingSec` accurately accumulates; hangover resets to `0` immediately when `isAiPlaying === true` or `isMicGateOpen === false`.
- `WpmSpmCpmCalculator`: `activeSpeakingSec = 4` -> `null`; `en` 25 words in 10s -> `150` WPM; `zh` 30 Hanzi in 10s -> `180` SPM; `ja` 40 Kana+Kanji in 10s -> `240` CPM.
- `LanguageRegistry`: `'en'` returns no external pinyin import; `'zh'` dynamically loads `pinyin-pro` and outputs tone-marked Pinyin (`"nǐ hǎo"` for `"你好"`).

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/scoring tests/core/languages`
Expected: FAIL.

- [ ] **Step 3: Implement scoring & language modules**

Ensure `LanguageRegistry.ts` NEVER has a static top-level `import ... from 'pinyin-pro'` (only `await import('pinyin-pro')` inside the `'zh'` phonetics provider!).

- [ ] **Step 4: Run tests and verify pass**

Run: `npm run typecheck && npm run lint && npx vitest run tests/core/scoring tests/core/languages`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/scoring/ExamScorer.ts src/core/scoring/ToeicScaler.ts src/core/scoring/IeltsScaler.ts src/core/scoring/ActiveSpeakingCalculator.ts src/core/scoring/WpmSpmCpmCalculator.ts src/core/languages/PhoneticsProvider.ts src/core/languages/LanguageRegistry.ts tests/core/scoring/ tests/core/languages/
git commit -m "feat(m1a): add ExamScorerRegistry, speech analytics, and lazy-loaded LanguageRegistry"
```

---

### Task 5: `PromptBuilder`, `ModeStrategy`, `WordLookup` & `MistakeBankManager`

**Files:**
- Create: `src/core/gemini/ModeStrategy.ts`, `src/core/gemini/PromptBuilder.ts`, `src/core/gemini/WordLookup.ts`, `src/core/scoring/MistakeBankManager.ts`
- Test: `tests/core/gemini/ModeStrategy.test.ts`, `tests/core/gemini/PromptBuilder.test.ts`, `tests/core/gemini/WordLookup.test.ts`, `tests/core/scoring/MistakeBankManager.test.ts`

**Interfaces:**
- Consumes: `ScenarioPack`, `ExamPack`, `MistakeEntry`, `EvaluationResult`, `LanguageCode`, `GeminiRestClient`, `LiveSetupOptions`
- Produces:
  - `src/core/gemini/ModeStrategy.ts`: `ModeStrategy` interface + `createModeStrategy(mode: TrainingMode)` returning `{ mode, tpmLimit, allowClientContent, disableAutoVadDefault, buildSetupPatch() }`
  - `src/core/gemini/PromptBuilder.ts`: `compileLiveSystemInstruction(params)` (`TC-21`, `TC-38`, `BR-08`), `buildEvaluatorRequest(params)` (returns prompt + strict `EVALUATOR_RESPONSE_SCHEMA` from `DOC-05` §3.2)
  - `src/core/gemini/WordLookup.ts`: `segmentSentenceWords(language: LanguageCode, text: string): string[]` (uses `Intl.Segmenter('zh', { granularity: 'word' })` for `zh` with whitespace fallback), `lookupWordPhrase(params)` (checks `warmupPhrases` / local phrasebook first in `< 5ms`, falls back to `GeminiRestClient.evaluateJson` with `WordLookupResultSchema`)
  - `src/core/scoring/MistakeBankManager.ts`: `selectTopInjectedMistakes(mistakes, language, limit = 2)`, `mergeEvaluationMistakes(existing, evalResult, language, now)` (increments `occurrences`, updates `resolvedCount` up to `3 -> status = 'resolved'`, sets `updatedAt`)

- [ ] **Step 1: Write failing tests (`ModeStrategy.test.ts`, `PromptBuilder.test.ts`, `WordLookup.test.ts`, `MistakeBankManager.test.ts`)**

Verify `TC-21` (4 open mistakes -> injects strictly top 2 highest `occurrences`), `TC-22` (3x `resolvedMistakeIds` -> `status = 'resolved'`), `TC-31` (`Intl.Segmenter` Chinese word click + local cache hit before REST call), `TC-38` (`Coach` instruction caps at 1–2 fixes and invites retry), `BR-30` (`interpret` `allowClientContent = false`, `tpmLimit = 20_000`), and `BR-08` (pure target audio, Vietnamese text prohibited on AI speech stream).

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/gemini/ModeStrategy.test.ts tests/core/gemini/PromptBuilder.test.ts tests/core/gemini/WordLookup.test.ts tests/core/scoring/MistakeBankManager.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `ModeStrategy.ts`, `PromptBuilder.ts`, `WordLookup.ts`, `MistakeBankManager.ts`**

- [ ] **Step 4: Run tests and verify pass**

Run: `npm run typecheck && npm run lint && npx vitest run tests/core/gemini tests/core/scoring`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/gemini/ModeStrategy.ts src/core/gemini/PromptBuilder.ts src/core/gemini/WordLookup.ts src/core/scoring/MistakeBankManager.ts tests/core/gemini/ModeStrategy.test.ts tests/core/gemini/PromptBuilder.test.ts tests/core/gemini/WordLookup.test.ts tests/core/scoring/MistakeBankManager.test.ts
git commit -m "feat(m1a): add ModeStrategy, PromptBuilder, WordLookup, and MistakeBankManager"
```

---

### Task 6: Starter `public/packs/` Content (`EN+ZH` + `TOEIC Q1–Q11` + `.webp <= 50KB`), `validate-packs` Script & `PlatformAdapters` Factory

**Files:**
- Modify: `package.json` (`"validate:packs": "node scripts/validate-packs.mjs"`)
- Create: `public/packs/manifest.json`, `public/packs/scenarios/en-everyday.json`, `public/packs/scenarios/en-workplace.json`, `public/packs/scenarios/zh-everyday.json`, `public/packs/scenarios/zh-workplace.json`, `public/packs/exams/toeic-speaking-01.json`, `public/packs/images/toeic-q3.webp`, `public/packs/images/toeic-q4.webp`, `scripts/validate-packs.mjs`, `src/adapters/index.ts`
- Test: `tests/adapters/platformAdapters.test.ts`, `tests/packs/starterPacks.test.ts`

**Interfaces:**
- Consumes: `PackManifestSchema`, `ScenarioPackSchema`, `ExamPackSchema`, `WebAudioEngine`, `IndexedDbAdapter`, `WebCryptoKeyVault`, `WebCloudSyncAdapter`, `PlatformAdapters`
- Produces:
  - Validated `public/packs/` starter library: 4 scenario files (2 realistic scenarios per file = 8 scenarios for `EN`/`ZH` `everyday`+`workplace` with `warmupPhrases` 5–8 items, `templates` 2–4, `staticHints >= 3`, `objectiveChecklist` 2–3), 1 complete `toeic-speaking-01.json` (`Q1–Q11`: Q1–2 `45s/45s`, Q3–4 `45s/30s` referencing `toeic-q3.webp`/`toeic-q4.webp`, Q5–7 `3s/15s-30s`, Q8–10 `infoReadingSeconds: 45` + `prepSeconds: 3` + structured `infoCard.rows[]`, Q11 `45s/60s` + Scratchpad)
  - Two clean real `.webp` picture prompt images (`<= 50KB`, `<= 720px` wide)
  - `scripts/validate-packs.mjs`: validates all JSON packs, asset existence, `.webp <= 51_200` B, `.m4a <= 40_960` B, and total starter image size `<= 307_200` B (`300KB`)
  - `src/adapters/index.ts`: `export function createPlatformAdapters(target?: 'web' | 'capacitor' | 'tauri'): PlatformAdapters`

- [ ] **Step 1: Write failing tests (`platformAdapters.test.ts`, `starterPacks.test.ts`)**

Test that `createPlatformAdapters('web')` wires `WebAudioEngine`, `IndexedDbAdapter`, `WebCryptoKeyVault`, `WebCloudSyncAdapter` cleanly; and `starterPacks.test.ts` validates `public/packs/manifest.json` and every JSON scenario/exam + referenced image assets on disk (`Q1..Q11` exact count, `Q3`/`Q4` `45s/30s`, `Q5..Q7` `3s`, `Q8` `infoReadingSeconds: 45`, `.webp <= 51_200` B).

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/adapters/platformAdapters.test.ts tests/packs/starterPacks.test.ts`
Expected: FAIL.

- [ ] **Step 3: Create `public/packs/`, generate `toeic-q3.webp` / `toeic-q4.webp` (`<= 50KB`), create `scripts/validate-packs.mjs` & `src/adapters/index.ts`**

- [ ] **Step 4: Run full `M1-A` Gate verification**

Run:
```bash
npm run validate:packs && npm run typecheck && npx tsc -p tsconfig.functions.json --noEmit && npm run lint && npx prettier --check src functions tests scripts && npx vitest run --coverage && npm run build
```
Assert:
- 100% tests PASS, `src/core/*` and `src/adapters/*` `>= 80%` coverage.
- `dist/assets/index-*.js` `< 184_320` B (`gzip -9`) and does NOT bundle `pinyin-pro` synchronously (`pinyin-pro` exists only as dynamic chunk if referenced by dynamic import, or untouched when entry is `SpikeApp`).
- `dist/worklets/pcm-processor.js` and `dist/_headers` exist standalone.

- [ ] **Step 5: Commit**

```bash
git add package.json public/packs/ scripts/validate-packs.mjs src/adapters/index.ts tests/adapters/platformAdapters.test.ts tests/packs/starterPacks.test.ts
git commit -m "feat(m1a): add EN/ZH/TOEIC starter packs, pack validator, and PlatformAdapters factory"
```
