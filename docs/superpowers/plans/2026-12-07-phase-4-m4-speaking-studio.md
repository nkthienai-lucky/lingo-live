# Phase 4 / M4 — Speaking Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Phase 4 (`SPEC-P4-M4` v1.1) turning LingoLive into a pure Speaking Studio: 2,400 built-in level-indexed situations (`A0..C1` × `1..100` across `EN/ZH/JA/KO`), Twist + AI infinite expansion (`#101+`), 14 static exam packs + AI exam generator, Speaking-First Home with daily goal & streak, 3 deep speaking modes (`reflex`, `pronunciation`, `retell`), `Retry Drill` from Debrief/MistakeBank, Partner Controls, Stage live checklist, and a pure-SVG Speaking Progress Chart.

**Architecture:** Track `M4-A` (Tasks 1–4) lands lazy-fetched catalog JSONs, exam expansions, sync-safe persistence (`customScenarios` + bounded `AppSettings.customExams`), `BackupCrypto` + D1 monotonic union parity, AI Forge REST generators (`Gemini 4` primary + fallback), and the Speaking-First Home UI. Track `M4-B` (Tasks 5–6) adds `reflex`, `pronunciation`, and `retell` live VAD/PTT runners, `Retry Drill` bypassing top-2 truncation (`BR-19`), partner controls, and lazy Stage/Library UI, followed by whole-branch review and CI/Deploy (Task 7).

**Tech Stack:** TypeScript (strict), React 19 + `React.lazy`, Zustand, Zod, Vite + Workbox, Capacitor 7 / Tauri v2, Cloudflare Pages Functions (D1), Vitest, Playwright (Chromium & WebKit).

**Spec:** [2026-12-07-phase-4-m4-speaking-studio-design.md](../specs/2026-12-07-phase-4-m4-speaking-studio-design.md)

## Global Constraints
- Web entry JS (`dist/assets/index-*.js` with `VITE_TARGET=web`) MUST remain strictly `< 184,320 B` (`180 KiB` gzip-9), with `0 B` catalog JSON in entry JS.
- Every new M4 UI component (`CatalogBrowser`, `HomeSpeakingHub`, `AiExamGeneratorModal`, `SpeakingPartnerBar`, `ReflexStageBar`, `PronunciationDrillPanel`, `RetellPhaseBar`, `ObjectiveChecklistPanel`, `SpeakingProgressChart`) MUST be `React.lazy()`.
- Every new M4 AI generator or runtime mode runner MUST be dynamically `import()`ed inside actions (`appStore` / `sessionStore`), keeping entry bundles slim.
- Follow the mandatory **Gemini 4 Primary + Older Fallback** policy (`RestClient.ts`); never invoke `gemini-4-argon` by default.
- Error code `LL-CNT-705` is taken (`furigana_parse_fallback`); M4 AI JSON schema mismatch MUST use **`LL-CNT-707`** (`AppError.ts`, `vi.json`, `error-codes-and-logging-spec.md`).
- Android `arm64-v8a` APK MUST remain `< 12 MB`.
- Preserve all M1–M3 `HomeScreen` / `QuickSetupBar` headings, `home-stat-*` testids, and 5-tab `LibraryScreen` invariants so existing E2E & unit tests keep passing.

## Review Focus
1. **Hands-Free Deadlock in `retell` & `pronunciation`**: In `hands_free` user settings, `shouldMicGateBeOpen` & `handleCaptureChunk` must enforce explicit turn/phase gating (`activityStart`/`activityEnd`) and disable Silence Nudge so Gemini never hangs waiting for VAD or cuts off mid-retell.
2. **Silent Data Loss Across Backup / D1 Sync**: `BackupCrypto` must preserve & deep-clone all new M4 `AppSettings`, `SessionRecord`, `EvaluationResult`, and `catalogMeta` fields; `settingsSync` + `IndexedDbAdapter` + `CapacitorSqliteAdapter` must union-merge `completedSituationIds`; `CloudSyncAdapter` must chunk by `< 750 KB` bytes as well as count; Warmup cache MUST NOT live in synced `AppSettings`.
3. **Retry Drill Top-2 Override**: `sessionStore.ts` and `PromptBuilder.ts` must respect `params.targetMistakeIds` without re-sorting/truncating to top-2, allowing `DebriefScoreCard` & `MistakeBankPanel` drills to increment `resolvedCount` per `BR-19`.
4. **CEFR `'A1'` Band Filtering & Catalog/Exam Resolution**: Adding `'A1'` requires adding `'A1'` to `BEGINNER_BANDS` (`LanguageRegistry.ts`) so `clampLanguageAxis` does not snap `'A1'` back to `'A0'`; unified resolvers must distinguish BYO vs `#101+` AI Catalog (`catalogMeta`) and include `settings.customExams`.
5. **`pronunciation` Multi-Clip Audio Cap & Nullable Eval Fields**: Allow up to `8` latest attempt clips when `mode === 'pronunciation'` (still strictly `< 5.5 MB` Base64); keep `pronunciationSentenceResults` & `retellKeyPointsCovered` optional (not in `required`) and `.nullish().transform(...)` in Zod.

---

### Task 1: Core Types, Schemas, `LL-CNT-707`, CEFR Mapping, Storage/Sync Integrity & Streak Core
**Files:**
- Modify: `src/core/errors/AppError.ts`, `src/locales/vi.json`, `docs/specs/error-codes-and-logging-spec.md`, `tests/core/errors/AppError.test.ts`
- Modify: `src/core/storage/types.ts`, `src/core/storage/schemas.ts`
- Modify: `src/core/languages/LanguageRegistry.ts`, `src/core/packs/PackLoader.ts`
- Modify: `src/core/storage/BackupCrypto.ts`, `src/core/storage/settingsSync.ts`, `src/adapters/web/IndexedDbAdapter.ts`, `src/adapters/capacitor/CapacitorSqliteAdapter.ts`, `src/adapters/web/CloudSyncAdapter.ts`, `functions/api/sync.ts`
- Create: `src/core/packs/CatalogCompiler.ts`, `src/core/scoring/SpeakingStreakCalculator.ts`
- Test: `tests/core/packs/CatalogCompiler.test.ts`, `tests/core/scoring/SpeakingStreakCalculator.test.ts`, `tests/core/storage/BackupCrypto.test.ts`, `tests/core/languages/LanguageRegistry.test.ts`

**Interfaces:**
- Produces: `CefrLevel`, `SpeakingDomainId`, `CatalogSituation`, `CustomExamPack`, `CorrectionIntensity`, `AiPaceStyle`, `PersonaMood`, `ReflexMetrics`, `PronunciationSentenceResult`, `PronunciationMetrics`, `RetellKeyPointsCovered`, `RetellPassage` in `types.ts`; schemas in `schemas.ts`; `deriveTrackFromCatalog`, `mapCefrToTargetBand` in `LanguageRegistry.ts`; `compileCatalogSituationToScenario`, `buildStaticLevelHints`, `dedupeCatalogTitles` in `CatalogCompiler.ts`; `computeSpeakingDailySummary`, `computeSpeakingStreak`, `computeDailyMinutesHistory` in `SpeakingStreakCalculator.ts`; `PackLoader.loadCatalogPack`; `mergeCompletedSituationIds` in `settingsSync.ts`.

- [ ] **Step 1**: Write failing tests for `LL-CNT-707` (`AppError.test.ts`), `'A1'` in `BEGINNER_BANDS` & `deriveTrackFromCatalog`/`mapCefrToTargetBand` (`LanguageRegistry.test.ts`), `compileCatalogSituationToScenario` (`CatalogCompiler.test.ts`), streak `>= 60s` rule (`SpeakingStreakCalculator.test.ts`), M4 `BackupCrypto` preservation & deep-clone (`BackupCrypto.test.ts`), and `mergeCompletedSituationIds` / `CloudSyncAdapter` byte chunking / `functions/api/sync.ts` `FORBIDDEN_RECORD_KEYS`.
- [ ] **Step 2**: Implement `LL-CNT-707`, update `types.ts`, `schemas.ts` (`CatalogSituationSchema`, `StudyPathLessonSchema` + `situationId`, `ScenarioPackSchema` + `catalogMeta`, `PackManifestSchema` + `catalogs`, `AppSettingsSchema` M4 fields with bounded `customExams.max(8)` & `completedSituationIds.max(5000)`, `SessionRecordSchema` / `EvaluationResultSchema` optional M4 fields, `'reflex' | 'pronunciation' | 'retell'` in `TrainingModeSchema`), `LanguageRegistry.ts`, `PackLoader.ts`, `CatalogCompiler.ts`, `SpeakingStreakCalculator.ts`, `BackupCrypto.ts`, `settingsSync.ts`, `IndexedDbAdapter.ts`, `CapacitorSqliteAdapter.ts`, `CloudSyncAdapter.ts`, `functions/api/sync.ts`.
- [ ] **Step 3**: Run `npm run lint && npm run typecheck && npm run typecheck:functions && npm run test && npm run validate:docs` and verify all pass.
- [ ] **Step 4**: Commit `feat(m4-core): add M4 schemas, catalog compiler, streak calculator, sync/backup parity, and LL-CNT-707`.

---

### Task 2: Generate 2,400 Curated Situations (`public/packs/catalog/`), 14 Exam Packs, 15 Unique StudyPath Lessons/Lang & Strict `validate-packs`
**Files:**
- Create: `scripts/generate-catalog-packs.mjs`, `public/packs/catalog/{en,zh,ja,ko}-catalog.json`
- Create: `public/packs/exams/{toeic-speaking-02,ielts-speaking-02,hskk-basic-02,hskk-inter-02,hskk-adv-02,topik-speaking-02,bjt-02}.json`
- Modify: `public/packs/manifest.json`, `public/packs/study-paths/{en,zh,ja,ko}.json`, `vite.config.ts` (`maxEntries: 128`)
- Modify: `src/core/storage/packValidation.ts`, `scripts/validate-packs.mjs`
- Modify/Test: `tests/packs/starterPacks.test.ts` (update hardcoded 7-exam / question-count expectations cleanly and add catalog/15-unique-study-path assertions)

**Interfaces:**
- Produces: 4 valid `*-catalog.json` files (`600` items each, `100` per level `A0..C1` `num: 1..100`, all `12` domains covered, unique `id`/`titleVi`, Vietnamese `titleVi`/`userRole`/`goalVi`/`twists[3]`, English `setting`/`aiRole`, 3 target-language `starterSentences`, `< 350 KB` per file), `14` valid exam packs, `60` unique study path lessons (`15`/language referencing distinct `scenarioId`/`situationId`/`examId`).

- [ ] **Step 1**: Write `tests/packs/starterPacks.test.ts` assertions + extend `packValidation.ts` / `scripts/validate-packs.mjs` rules for catalog packs, unindexed catalog files, 14 exams, and 15 distinct study-path targets per language; verify validation fails before packs are generated.
- [ ] **Step 2**: Write `scripts/generate-catalog-packs.mjs` producing rich, domain-authentic, non-repetitive Vietnamese + target-language situations for all 4 languages × 6 levels × 100 items, run it to emit `public/packs/catalog/{en,zh,ja,ko}-catalog.json`.
- [ ] **Step 3**: Author 7 complete secondary exam packs (`*-02.json` reusing existing `.webp`/`.m4a` assets safely within media budgets), update `manifest.json` (`catalogs` + 7 exams) & `study-paths/*.json` (15 distinct lessons/language), bump `vite.config.ts` `maxEntries: 128`.
- [ ] **Step 4**: Run `npm run validate:packs && npm run lint && npm run test` and verify 100% pass.
- [ ] **Step 5**: Commit `feat(m4-packs): add 2,400 catalog situations, 14 exam packs, 60 distinct study-path lessons, and strict validation`.

---

### Task 3: AI Forge Generators (`CatalogAiGenerator.ts`) & `appStore` Catalog / Exam / Streak Integration
**Files:**
- Create: `src/core/gemini/CatalogAiGenerator.ts` (`hydrateSituationWarmup`, `expandCatalogSituations`, `generateAiExamPack`)
- Modify: `src/state/appStore.ts`, `src/state/sessionHelpers.ts` (unified scenario & exam resolvers distinguishing BYO vs `#101+` `catalogMeta` and merging `manifest.exams` + `settings.customExams`)
- Test: `tests/core/gemini/CatalogAiGenerator.test.ts`, `tests/state/m4AppStore.test.ts`

**Interfaces:**
- Consumes: `GeminiRestClient`, `CatalogCompiler`, `CatalogSituationSchema`, `ExamPackSchema`, `LL-CNT-707`, `deriveTrackFromCatalog`
- Produces: `CatalogAiGenerator.ts` (dynamically imported in `appStore.ts`), `appStore` actions: `loadCatalogForLanguage`, `saveAiCatalogSituations`, `generateAiCatalogBatch`, `hydrateSituationWarmup`, `saveCustomExamPack`, `deleteCustomExamPack`, `generateCustomExam`, `markSituationCompleted`, `toggleFavoriteSituation`, `setDailySpeakingGoal`, unified scenario/exam resolvers.

- [ ] **Step 1**: Write unit/contract tests (`CatalogAiGenerator.test.ts`, `m4AppStore.test.ts`) covering `+10` dedupe against existing `titleVi`, `LL-CNT-707` on invalid AI JSON, `Gemini 4` model priority, `hydrateSituationWarmup` local cache (strictly outside `AppSettings`) + `429`/offline static fallback, `customExams` FIFO max `8`, `BYO` vs `catalogMeta` separation, and `completedSituationIds`/`dailySpeakingGoalMinutes`.
- [ ] **Step 2**: Implement `CatalogAiGenerator.ts` and integrate dynamically `import()`ed actions + unified scenario/exam resolvers into `appStore.ts` & `sessionHelpers.ts`.
- [ ] **Step 3**: Run `npm run lint && npm run typecheck && npm run test` and verify pass.
- [ ] **Step 4**: Commit `feat(m4-store): add AI catalog/exam/warmup generators and store integration`.

---

### Task 4: Speaking-First `HomeScreen`, Lazy `CatalogBrowser`, `HomeSpeakingHub`, `AiExamGeneratorModal` & `M4-A` E2E
**Files:**
- Create: `src/ui/components/m4/HomeSpeakingHub.tsx`, `src/ui/components/m4/CatalogBrowser.tsx`, `src/ui/components/m4/AiExamGeneratorModal.tsx`
- Modify: `src/ui/screens/HomeScreen.tsx`, `src/ui/components/QuickSetupBar.tsx`, `src/ui/components/WarmupCard.tsx`, `src/ui/screens/LibraryScreen.tsx` (exclude `pack.catalogMeta` from `activeByoScenarios`), `src/ui/components/m3/StudyPathPanel.tsx` (support `situationId`), `src/locales/vi.json`
- Create/Test: `tests/e2e/m4-catalog-speaking.spec.ts`, `tests/ui/M4CatalogHome.test.tsx`

**Critical Guardrails:**
- `HomeSpeakingHub`, `CatalogBrowser`, `AiExamGeneratorModal` MUST be `React.lazy()` in `HomeScreen` / `QuickSetupBar`.
- Preserve `<h1>Chọn cấu hình luyện nói</h1>`, `home-stat-*`, `Tổng quan luyện tập`, and all `QuickSetupBar` `data-testid`s & labels at `/` so ALL existing M1–M3 unit and E2E tests pass unchanged.

- [ ] **Step 1**: Write `tests/ui/M4CatalogHome.test.tsx` + `tests/e2e/m4-catalog-speaking.spec.ts` covering `A0..C1` level tabs (`0/100`), 12 domain filter chips, 20/page pagination, Random Twist cycle, Favorite star, 0ms *"Nói ngay"* launch into `StageScreen`, Warmup hydration/fallback, `+10 tình huống AI`, `AI Sinh Đề Mới`, and Streak/Daily Goal rendering.
- [ ] **Step 2**: Implement `HomeSpeakingHub.tsx`, `CatalogBrowser.tsx`, `AiExamGeneratorModal.tsx` and wire cleanly with `React.lazy()` into `HomeScreen.tsx`, `QuickSetupBar.tsx`, `WarmupCard.tsx`, `StudyPathPanel.tsx`, and `LibraryScreen.tsx`.
- [ ] **Step 3**: Run `npm run lint && npm run typecheck && npm run test && VITE_TARGET=web npm run build && VITE_TARGET=web npm run check:bundle && npm run test:e2e`. Verify entry JS stays `< 184,320 B` gzip-9 (`0 B` catalog JSON) and ALL E2E pass!
- [ ] **Step 4**: Commit `feat(m4-ui): add Speaking-First Home, lazy 2400+ CatalogBrowser, and AI Exam Generator`.

---

### Task 5: Core `reflex`, `pronunciation`, `retell` Modes, Partner Controls & `Retry Drill` Runners (`M4-B` Core)
**Files:**
- Modify: `src/core/gemini/ModeStrategy.ts`, `src/core/gemini/PromptBuilder.ts`, `src/core/gemini/RestClient.ts` (`MAX_EVAL_CLIPS = 8` for `pronunciation`), `src/core/scoring/MistakeBankManager.ts` (export `makeMistakeKey`, `findMistakeByExtractedPattern`), `docs/specs/interface-and-protocol-spec.md`
- Create: `src/state/runners/reflexRunner.ts`, `src/state/runners/pronunciationRunner.ts`, `src/state/runners/retellRunner.ts`
- Modify: `src/state/sessionTypes.ts`, `src/state/sessionStateOps.ts`, `src/state/liveEventHandler.ts`, `src/state/sessionStore.ts`, `src/state/evaluationRunner.ts`, `src/ui/hooks/useStageShortcuts.ts`, `src/ui/utils/languageHelpers.ts`
- Test: `tests/core/gemini/M4ModesAndPrompts.test.ts`, `tests/state/m4Runners.test.ts`

**Critical Guardrails:**
- Dynamically `import()` `reflexRunner`, `pronunciationRunner`, `retellRunner` in `sessionStore.ts` / `liveEventHandler.ts` (keep synchronous `initOnUserGesture()` before any `await`).
- Enforce PTT + `sendActivityStart`/`sendActivityEnd` + silence-nudge lock for `pronunciation` and `retell` (`disableAutoVad: true`) even when `settings.micMode === 'hands_free'`.
- Respect `params.targetMistakeIds` without top-2 truncation in BOTH `sessionStore.ts` and `PromptBuilder.ts`; use `BR-19` (`applyResolvedMistakes` -> `resolvedCount += 1`).
- Keep `retellKeyPointsCovered` and `pronunciationSentenceResults` optional in `EVALUATOR_RESPONSE_SCHEMA.properties` (never `required`).
- Auto-mark `completedSituationIds` on session finish when `situationId` is present and `activeSpeakingSec >= 30`.

- [ ] **Step 1**: Write failing tests for `ModeStrategy`, `PromptBuilder` (partner controls, 3 new modes, `targetMistakeIds` bypass, `EVALUATOR_RESPONSE_SCHEMA.required` unchanged), `RestClient` 8-clip `pronunciation` cap, `shouldMicGateBeOpen` / `hands_free` `retell` & `pronunciation` gating, `reflexRunner`, `pronunciationRunner`, `retellRunner`, `Retry Drill` `BR-19`, and `completedSituationIds` (`>= 30s`).
- [ ] **Step 2**: Implement `ModeStrategy`, `PromptBuilder`, `RestClient`, `MistakeBankManager`, runners, `sessionStateOps`, `liveEventHandler`, `sessionStore`, `evaluationRunner`, `useStageShortcuts`, `languageHelpers`, and `interface-and-protocol-spec.md`.
- [ ] **Step 3**: Run `npm run lint && npm run typecheck && npm run test` and verify pass.
- [ ] **Step 4**: Commit `feat(m4-modes): add reflex, pronunciation, retell runners, partner controls, and Retry Drill engine`.

---

### Task 6: Lazy `M4-B` Stage / Debrief / Progress UI & `M4-B` E2E
**Files:**
- Create: `src/ui/components/m4/SpeakingPartnerBar.tsx`, `src/ui/components/m4/ReflexStageBar.tsx`, `src/ui/components/m4/PronunciationDrillPanel.tsx`, `src/ui/components/m4/RetellPhaseBar.tsx`, `src/ui/components/m4/ObjectiveChecklistPanel.tsx`, `src/ui/components/m4/SpeakingProgressChart.tsx`
- Modify: `src/ui/components/QuickSetupBar.tsx`, `src/ui/screens/StageScreen.tsx`, `src/ui/components/MicPttControl.tsx`, `src/ui/components/DebriefScoreCard.tsx`, `src/ui/components/MistakeBankPanel.tsx`, `src/ui/screens/LibraryScreen.tsx`, `src/locales/vi.json`
- Create/Test: `tests/ui/M4SpeakingModes.test.tsx`, `tests/e2e/m4-speaking-modes.spec.ts`

- [ ] **Step 1**: Write unit/UI & E2E tests covering `SpeakingPartnerBar`, `ReflexStageBar` (`8s/12s/20s` countdown), `PronunciationDrillPanel` (hear model `0.85x`/`1.0x`, PTT, retry/next), `RetellPhaseBar` (Phase 1 -> Phase 2 -> Phase 3), `ObjectiveChecklistPanel`, `Retry Drill` CTA from `DebriefScoreCard` & `MistakeBankPanel`, and `SpeakingProgressChart` inside `LibraryScreen`'s existing 5 tabs (`progress`).
- [ ] **Step 2**: Implement all 6 lazy `src/ui/components/m4/*` components and wire cleanly via `React.lazy()`.
- [ ] **Step 3**: Run `npm run lint && npm run format:check && npm run typecheck && npm run test && VITE_TARGET=web npm run build && VITE_TARGET=web npm run check:bundle && npm run test:e2e`. Verify Web entry JS `< 184,320 B` gzip-9 and 0 failures!
- [ ] **Step 4**: Commit `feat(m4-modes-ui): add lazy Stage/Debrief controls, Retry Drill buttons, and SpeakingProgressChart`.

---

### Task 7: Whole-Branch `pro` Review, Full Cross-Platform Build Gates, Docs Sync & Live Deploy
- [ ] **Step 1**: Dispatch `m4-reviewer` (`pro`, Role: `Phase 4 Whole-Branch Spec & Code Reviewer`) across the entire `M4` diff; fix every Critical/High finding.
- [ ] **Step 2**: Run full verification locally: `npm run validate:docs && npm run validate:packs && npm run lint && npm run format:check && npm run typecheck && npm run typecheck:functions && npm run test && VITE_TARGET=web npm run build && VITE_TARGET=web npm run check:bundle && VITE_TARGET=capacitor npm run build && VITE_TARGET=capacitor npm run check:bundle && npm run build:tauri && VITE_TARGET=tauri npm run check:bundle && npm run test:e2e`.
- [ ] **Step 3**: Update `docs/PROJECT_STATE.md` and `docs/specs/qa-and-test-spec.md` (`TC-51..TC-58`, `M4` status, `FR-20`, `FR-21`), run `npm run validate:docs`, commit and push `origin main`.
- [ ] **Step 4**: Watch GitHub Actions `CI` (Chromium + WebKit E2E + Cloudflare Pages deploy) and trigger `release-mobile.yml` (`version=0.4.0-mobile.1`) confirming Android `arm64-v8a` APK `< 12 MB`.
