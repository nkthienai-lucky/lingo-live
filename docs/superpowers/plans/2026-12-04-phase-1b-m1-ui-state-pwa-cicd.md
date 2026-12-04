# Phase 1B (`M1-B`) Execution Plan — Session State Machine, 5-Screen Minimalist UI, PWA & CI/CD

## Goal
Complete the Phase 1 (`M1`) Web/PWA vertical slice on top of the merged `M0` + `M1-A` core (`main` at `9ee74c5`), delivering the full **Setup → Warm-up → Live Speaking / TOEIC Exam Sim → Hybrid Multimodal Debrief & Self-Playback → Library / Vault / Cloud Sync** user experience, safe PWA update (`BR-31`), Playwright E2E suite, and GitHub Actions CI/CD (`ci.yml` + `deploy-web.yml`).

## Workflow & Isolation Rules (SDD)
1. First, on `/home/ad1/Code/lingo-live` (`main`), write this complete plan to `docs/superpowers/plans/2026-12-04-phase-1b-m1-ui-state-pwa-cicd.md` and commit it (`docs(plan): add Phase 1B UI, state, PWA, and CI/CD plan`).
2. Create an isolated git worktree at `/home/ad1/Code/lingo-live/.worktrees/m1b-ui-state-pwa-cicd` on branch `feat/m1b-ui-state-pwa-cicd` and initialize an SDD ledger at `.worktrees/m1b-ui-state-pwa-cicd/.superpowers/sdd/2026-12-04-phase-1b-m1-ui-state-pwa-cicd/progress.md`.
3. Execute Tasks 1–7 inside `.worktrees/m1b-ui-state-pwa-cicd` using Subagent-Driven Development (`m0-implementer` + `m0-task-reviewer`; fresh subagent per task, review every task against spec & code quality, fix all Critical/Important issues before advancing).
4. After Task 7, run a final whole-branch review (`Model: "pro"`), fix any findings, re-verify until 0 Critical/Important, record any rulings in `progress.md`, capture all `Ruling:` lines verbatim, delete `.superpowers/sdd/...`, `--no-ff` merge `feat/m1b-ui-state-pwa-cicd` into `main`, remove worktree and feature branch, run the full `Gate M1` verification suite directly on `main`, and `git push origin main`.

## Architectural Invariants & Pitfalls
- **One-way dependencies (`SPEC-P1-M1` §2)**: `src/ui/` → `src/state/` → `src/core/` → `src/adapters/`. Never import `AudioContext`, `idb`, or `src/adapters/web/*` inside `src/ui/` or `src/core/`. Only `src/App.tsx` / `src/main.tsx` calls `createPlatformAdapters()` and injects `PlatformAdapters` into `appStore`.
- **Bundle size `< 180KB` gzip-9 (`184,320 B`)**:
  - Never statically import `pinyin-pro` (stays dynamic inside `LazyZhPinyinProvider`).
  - Never statically import `public/packs/**/*.json` (always `fetch('/packs/...')` via `PackLoader`).
  - Import icons from `lucide-react` by exact named export only (never `import *`).
  - Use `React.lazy()` + `Suspense` for `DebriefScreen` and `LibraryScreen` so the initial entry JS stays well below `150KB` gzip-9.
- **Strict CSP (`public/_headers`)**:
  - `script-src 'self'; worker-src 'self'` — zero inline `<script>` in `index.html`.
  - Configure `VitePWA` with `injectRegister: 'script'` and `registerType: 'prompt'` (generates `/registerSW.js`, matching `public/_headers`), disabled when `VITE_TARGET === 'capacitor' || VITE_TARGET === 'tauri'`.
  - Keep `public/worklets/pcm-processor.js` and `public/_headers` copied verbatim into `dist/`.
- **Dual TypeScript check**: Always run BOTH `npm run typecheck` AND `npx tsc -p tsconfig.functions.json --noEmit`. Add `src/vite-env.d.ts` with `/// <reference types="vite/client" />` and `/// <reference types="vite-plugin-pwa/client" />` so `virtual:pwa-register` compiles cleanly.
- **Vitest 80% coverage gate**: `vitest.config.ts` enforces `>= 80%` statements/branches/functions/lines across `src/core/**/*.ts` and `src/adapters/**/*.ts`. Any new file in `src/core/` (e.g., `src/core/packs/PackLoader.ts`) must have comprehensive unit tests covering all branches.
- **Security**: Never embed real API keys (`AIza...` or `AQ.<...>`) anywhere. Use only `AIzaSyTEST_MOCK_KEY_*` in test fixtures.
- **Keep `SpikeApp.tsx` intact** (unimported by `src/main.tsx`) so existing `tests/spike/SpikeApp.test.tsx` continues passing with zero bundle impact.

---

## Ordered Tasks

### Task 1: M1-A Deferred Polish, i18n (`src/locales/vi.json`), Tailwind v4 WCAG AA Tokens & PWA Config
- **Files to edit / create**:
  - `src/core/scoring/MistakeBankManager.ts`: cap `target.resolvedCount = Math.min(RESOLVE_CONFIRMATION_THRESHOLD, target.resolvedCount + 1)` when resolving mistakes.
  - `src/core/gemini/WordLookup.ts`: when `normalizedKey.length === 0` (punctuation/whitespace-only input), throw `createAppError('LL-EVAL-502', { safeContext: { reason: 'empty_lookup_phrase' } })` immediately without hitting REST.
  - `src/adapters/web/IndexedDbAdapter.ts`: ensure `setActiveApiKeyRecord` updates `updatedAt = Date.now()` on modified records so active-key switches advance key vault timestamps cleanly.
  - `src/locales/vi.json` & `src/locales/index.ts`: complete Vietnamese UI string dictionary (`t(key, vars?)`) covering all 5 screens, 15 M1 components, keyboard shortcut hints, exam phase cues, A11y announcements, and error notices.
  - `src/ui/styles/tokens.css`: `@import "tailwindcss";` plus WCAG AA CSS custom properties from `SPEC-UX-01` §1–§3 (`--bg-canvas`, `--bg-surface`, `--bg-elevated`, `--text-primary`, `--text-secondary`, `--state-recording`, `--state-ai-speaking`, `--state-waiting`, `--state-success`, `--border-subtle`), dark default + light media query / `[data-theme="light"]`, CJK system font stacks (`[lang="zh"]` with `line-height: 1.85`), `.tabular-nums`, and mobile safe-area helpers.
  - `src/vite-env.d.ts`: Vite client + `vite-plugin-pwa/client` triple-slash references + `VITE_TARGET` / `VITE_APP_COMMIT_SHA` typing.
  - `public/icons/icon-192.png` & `public/icons/icon-512.png`: crisp minimalist LingoLive brand icons generated via Python/Pillow or zlib PNG (`<= 10KB` each).
  - `index.html`: add `<link rel="icon" ...>`, `<meta name="theme-color" content="#0B0F17" />`, `<meta name="apple-mobile-web-app-capable" content="yes" />` (zero inline scripts).
  - `vite.config.ts`: add `@tailwindcss/vite` and `VitePWA` (`injectRegister: 'script'`, `registerType: 'prompt'`, disabled when `process.env.VITE_TARGET === 'capacitor' || process.env.VITE_TARGET === 'tauri'`, manifest with `name: 'LingoLive'`, `short_name: 'LingoLive'`, `display: 'standalone'`, `theme_color: '#0B0F17'`, `background_color: '#0B0F17'`, icons `192x192` & `512x512`, `workbox.globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}']`, `workbox.navigateFallback: '/index.html'`, `workbox.navigateFallbackDenylist: [/^\/api\//, /^\/worklets\//]`).
  - Tests: update `tests/core/scoring/MistakeBankManager.test.ts`, `tests/core/gemini/WordLookup.test.ts`, `tests/adapters/web/IndexedDbAdapter.test.ts`, and add `tests/locales/i18n.test.ts`.
- **Verify**: `npm run typecheck && npx tsc -p tsconfig.functions.json --noEmit && npm run lint && npx vitest run --coverage && npm run build` and verify `dist/manifest.webmanifest`, `dist/sw.js`, `dist/registerSW.js`, `dist/worklets/pcm-processor.js`, `dist/_headers`.

### Task 2: Pack Loader & App/Vault/Sync/Library Store (`src/core/packs/PackLoader.ts`, `src/state/appStore.ts`)
- **Files to create**:
  - `src/core/packs/PackLoader.ts`: lazy `fetch()` loader with in-memory cache and Zod validation (`PackManifestSchema`, `ScenarioPackSchema`, `ExamPackSchema`) for `loadManifest()`, `loadScenarioPackFile(path)`, `loadExamPack(path)`, `loadImageAsBase64(path)` (for TOEIC Q3–Q4 `inlineData`). Injectable `fetchFn` for tests.
  - `src/state/appStore.ts`: Zustand store managing:
    - `adapters: PlatformAdapters | null`, `dbMode: 'normal' | 'versionless_fallback'`, `isSecureContext: boolean`, `activeScreen: 'home' | 'warmup' | 'stage' | 'debrief' | 'library'`, `theme: 'dark' | 'light'`.
    - Persisted domain state: `settings: AppSettings`, `apiKeys: ApiKeyProfile[]`, `activeKeyId: string | null`, `mistakes: MistakeEntry[]`, `phrasebook: PhrasebookEntry[]`, `sessions: SessionRecord[]`.
    - Pack state: `manifest: PackManifest | null`, `scenariosByKey: Record<string, ScenarioPack[]>`, `examPacksById: Record<string, ExamPack>`, `selectedScenarioId: string | null`, `selectedExamId: string`, `examPartFilter: string` (`'all'` or partId), `selectedMode: 'roleplay' | 'coach' | 'exam_sim'`.
    - PWA state: `pwaUpdateAvailable: boolean`, `pwaApplyUpdate: (() => Promise<void>) | null`, `setPwaUpdateReady(applyFn)` (`BR-31`).
    - Sync state: `syncTokenConfigured: boolean`, `syncBusy: boolean`, `syncLastResult`, `lastAppError: LingoAppError | null`.
    - Actions: `bootstrap(adapters, options?)`, `setActiveScreen`, `updateSettings`, `selectSetupAxis` (enforcing valid combos, lazy-loading scenarios/exams), `addAndTestApiKey(label, rawKey, customLiveModelId?)` (`TC-01..03`), `switchActiveKey(id)` (`TC-04`), `deleteApiKey(id)`, `pinPhrase(entry)` (`TC-31`), `deletePhrase(id)`, `deleteMistake(id)`, `recordCompletedSession(session, updatedMistakes)`, `exportBackup(opts)` & `importBackup(rawJson, passphrase?)` (`TC-34`), `exportDiagnostics(events)` (`TC-40`), `saveSyncToken` / `clearSyncToken` / `testCloudSync` / `runCloudSync(passphrase?)` (`TC-41..42`).
  - Tests: `tests/core/packs/PackLoader.test.ts` (>= 85% coverage) and `tests/state/appStore.test.ts`.
- **Verify**: `npm run typecheck && npm run lint && npx vitest run --coverage`.

### Task 3: Session State Machine & Live Orchestrator (`src/state/sessionStore.ts`)
- **Files to create**:
  - `src/state/sessionStore.ts`: Zustand store implementing the complete `DOC-03` §3 state machine and `SPEC-P1-M1` orchestration:
    - States: `SessionState = 'Idle' | 'Warmup' | 'Connecting' | 'SetupPending' | 'Ready' | 'Reconnecting' | 'Evaluating' | 'Debrief' | 'ErrorFallback'`.
    - Sub-states: `ReadySubState = 'Listening' | 'ReadingPrompt' | 'ExamPrep' | 'UserSpeaking' | 'WaitingAI' | 'AiSpeaking' | 'SilenceNudge'`.
    - Holds `turns: TurnRecord[]`, `interimUserText: string`, `aiDraftText: string`, `rmsEnergy: number`, `activeSpeakingSec: number`, `tpmTokens: number`, `tpmLimit: number`, `tpmWarning: boolean`, `isMicPaused: boolean`, `isPttPressed: boolean`, `slowModeRate: 0.85 | 1.0`, `transcriptLevel: 0 | 1 | 2 | 3`, `resumptionHandle: string | null`, `diagnosticEvents` (ring buffer capped at 50 sanitized transitions), `activeSessionRecord: SessionRecord | null`, `pendingTurnClips: TurnAudioInput[]` (kept for `429` retry), `examState` (`questionIndex`, `questions`, `phase: 'reading' | 'info' | 'prep' | 'speak'`, `remainingSec`, `scratchpadByQNum`, `announcementText`), `error: LingoAppError | null`, `canReplayAiTurn: boolean`.
    - Key behaviors:
      - `startSession(params)`: validates `!isSecureContext` (`LL-AUD-305`, `TC-12`), validates active API key (`LL-AUTH-101`), calls `audio.initOnUserGesture()` **synchronously before first `await`** (iOS Safari rule), fetches active key, selects top-2 open mistakes (`MistakeBankManager`), compiles `systemInstruction` (`PromptBuilder`), builds `ModeStrategy`, opens `LiveWsClient` (injectable WS factory & REST client for testing/Playwright mock).
      - `setupComplete` gate (`TC-05`) & `10s` `SetupPending` timeout (`LL-LIVE-401`).
      - Mic modes: Hands-Free (`audioStreamEnd: true` on pause, `TC-10`), Push-to-Talk (`disableAutoVad: true`, `activityStart`/`activityEnd` on down/up or A11y Tap-to-Toggle, `TC-09`).
      - Echo-clean `TurnWavRecorder` + `ActiveSpeakingCalculator` (`TC-14`) + `AiTurnAudioCache` (`<= 120s`, `replayLastAiTurn()`, `TC-15`).
      - Barge-in (`interrupted: true` → flush playback `< 50ms`, set `ignoreInterruptedTurn` guard) + `turnComplete && !audio.isPlaying()` + `150ms` drain timer (`TC-11`).
      - `SilenceNudge` timer (`4500ms` in `WaitingAI` → `SilenceNudge`) + `sendSilenceNudge()` (`TC-08`).
      - `requestSlowRepeat()` (`clientContent`, `TC-16`) & `toggleSlowMode()` (`0.85x / 1.0x`).
      - `goAway` & unexpected WS close → `Reconnecting` with `resumptionHandle` (max 2 retries; preserving turns & WAV clips; never overwriting handle with empty string when `resumable: false`, `TC-07`).
      - Full TOEIC Exam Sim runner (`Q1–Q11`, Full or Per-Part, `TC-26..28`): `disableAutoVad: true`, `ReadingPrompt` sends question prompt (+ base64 WebP `inlineData` for Q3–Q4 when `IDLE`), waits for `turnComplete && !isPlaying()`, runs `infoReadingSeconds` (`45s` for Q8–Q10) → `ExamPrep` (mic locked, `Scratchpad` editable if `hasScratchpad`) → WebAudio short beep + `activityStart` → `UserSpeaking` (`Scratchpad` `readOnly`, timer countdown) → `activityEnd` → advances to next question or `endSession()`. Announces only at `30s`, `10s`, `0s` (`SPEC-UX-01` §5).
      - `endSession()` & `retryAudioEvaluation()`:
        - 0 valid user turns → transitions directly to `Debrief` with `emptySession: true` (`LL-EVAL-505`, 0 REST calls, `TC-20`).
        - Calls `selectAndTrimEvaluatorClips()` (`<= 5.5MB` Base64, `TC-17`) + `buildEvaluatorRequest()` + `restClient.evaluateJson()` + `ExamScorer` (TOEIC `0–200`) + `WpmSpmCpmCalculator`.
        - On `429`/`503`/timeout/offline → builds deterministic `text_fallback` evaluation (`evaluationMode: 'text_fallback'`), retains `pendingTurnClips` & saved WAV blobs so `retryAudioEvaluation()` works after key switch/cooldown (`TC-19`).
        - Runs `mergeEvaluationMistakes()`, saves `SessionRecord` + `TurnAudioBlob[]` via `localDb.saveSessionWithAudio()` (FIFO cleanup `TC-33`), updates `appStore`, and loads ZH Pinyin lazily via `LanguageRegistry` (`TC-23`).
  - Tests: `tests/state/sessionStore.test.ts` thoroughly covering all transitions, Exam Sim timers/images/scratchpad, barge-in, 4.5s nudge, 429 fallback + retry, 0-turn guard, `goAway` reconnect, and diagnostic ring-buffer redaction.
- **Verify**: `npm run typecheck && npm run lint && npx vitest run --coverage`.

### Task 4: Screens 1 & 2 (`HomeScreen`, `WarmupCard`) + Modals (`KeyVaultModal`, `PwaUpdateBanner`, `CloudSyncSettingsPanel`)
- **Files to create**:
  - `src/ui/components/QuickSetupBar.tsx`: 4-axis selector (`EN`/`ZH`, `everyday`/`workplace`/`exam`, band options from `LanguageRegistry`, `roleplay`/`coach`/`exam_sim`, TOEIC Full vs Per-Part filter), `!isSecureContext` HTTPS warning (`TC-12`), headphone echo tip, Mistake Bank review banner (top 2 open mistakes), primary CTAs (*Bắt đầu ngay*, *Warm-up 30s*).
  - `src/ui/components/WarmupCard.tsx`: 5–8 warmup phrases with phonetics, `meaningVi`, `example`, `speechSynthesis` listen button, 1-tap *Ghim Phrasebook*, *Vào nói luôn* / *Bỏ qua*.
  - `src/ui/components/KeyVaultModal.tsx`: key list, active indicator, 1-tap switch (`TC-04`), delete, add new key with masked input + live `discoverModels()` check (`TC-01..02`), Live/Eval model selectors + manual `customModelId` override (`TC-03`).
  - `src/ui/components/PwaUpdateBanner.tsx`: renders **only** when `pwaUpdateAvailable && (sessionState === 'Idle' || sessionState === 'Debrief')` (`BR-31`, `TC-36`), with manual reload button.
  - `src/ui/components/CloudSyncSettingsPanel.tsx`: Local-First / Cloud Sync toggle, `SYNC_TOKEN` input (masked, saved to `vaultMeta`), custom endpoint URL, optional E2EE Key Vault checkbox + passphrase input, *Kiểm tra kết nối*, *Đồng bộ ngay*, last synced timestamp, `LL-SYNC-801`/`802` badges (`TC-41..42`).
  - `src/ui/screens/HomeScreen.tsx` & `src/ui/screens/WarmupScreen.tsx`.
  - Tests: `tests/ui/HomeAndVault.test.tsx`.
- **Verify**: `npm run typecheck && npm run lint && npx vitest run`.

### Task 5: Screen 3 (`StageScreen`) & Interactive Speaking / Exam Sim Components
- **Files to create**:
  - `src/ui/hooks/useStageShortcuts.ts`: binds `Space` (hold/release PTT or pause/resume Hands-Free), `H` (Hint), `R` (Slow Repeat), `T` (cycle transcript level `0→1→2→3`), `Esc` (close modal or end session / open `ConfirmEndExamModal`), strictly suppressed while focus is in `INPUT`, `TEXTAREA`, or `[contenteditable]` (except `Esc` for modals).
  - `src/ui/components/WaveformStage.tsx`: minimal accessible visualizer driven by `rmsEnergy` / `AiSpeaking` / `Reconnecting` / `ErrorFallback` (with reconnect button).
  - `src/ui/components/MicPttControl.tsx`: `>= 64×64px` touch target in mobile bottom thumb zone, PTT press-hold & A11y Tap-to-Toggle (`TC-09`), Hands-Free pause/resume (`TC-10`), `navigator.vibrate?.(15)`, hard-disabled during `ReadingPrompt`/`ExamPrep`, `NotAllowedError`/`NotFoundError` recovery guidance.
  - `src/ui/components/TranscriptPane.tsx`: 4-level display (`0..3`, `TC-31`), live interim text, clickable tokens (`segmentSentenceWords`), lazy ZH Pinyin (`lang="zh"` styling), 0-token **Nghe lại câu AI** button (`TC-15`).
  - `src/ui/components/ExamControlHeader.tsx`: TOEIC Q1–Q11 progress, `tabular-nums` Prep/Info/Speak timers (`aria-live="off"` on ticks + dedicated `aria-live="assertive"` milestone announcer for `30s`/`10s`/`0s`), Q3–Q4 WebP image viewer, Q8–Q10 HTML Info Card table (`TC-28`), *Bỏ qua chuẩn bị* & *Nộp sớm*.
  - `src/ui/components/Scratchpad.tsx`: editable during Prep (`hasScratchpad`), switches to `readOnly` during `UserSpeaking` (`TC-27`).
  - `src/ui/components/TpmGuardMeter.tsx`: `tabular-nums`, amber warning at `>= 75%` (`TC-06`).
  - `src/ui/components/SilenceNudgeBanner.tsx`: `> 4.5s` non-blocking banner + **[Nhắc AI trả lời]** (`TC-08`).
  - `src/ui/components/HintRescueSheet.tsx`: instant `< 50ms` `staticHints[]` & `templates[]` (`TC-15`), Slow Mode `0.85x/1.0x` toggle + Slow Repeat (`R`) button (`TC-16`).
  - `src/ui/components/WordLookupModal.tsx`: local-first + REST lookup modal + 1-tap *Ghim Phrasebook* (`TC-31`).
  - `src/ui/components/ConfirmEndExamModal.tsx`: confirms ending an incomplete TOEIC exam.
  - `src/ui/screens/StageScreen.tsx`: responsive Desktop 2-column split + Mobile 25% bottom thumb controls with `env(safe-area-inset-bottom)`.
  - Tests: `tests/ui/StageScreen.test.tsx`.
- **Verify**: `npm run typecheck && npm run lint && npx vitest run`.

### Task 6: Screens 4 & 5 (`DebriefScreen`, `LibraryScreen`) + Root `App.tsx` & `main.tsx`
- **Files to create / edit**:
  - `src/ui/components/DebriefScoreCard.tsx`: Overall Band / TOEIC `0–200` + level, 4 criteria / 5 TOEIC tasks, Active Speaking Time, WPM/SPM, WAV turn self-playback (`URL.createObjectURL` with cleanup on unmount), Band Upgrade Ladder, Mistake Bank extraction/resolution summary, empty-session card (`TC-20`), `429` text-fallback banner with **[Chấm lại bằng Audio]** (`TC-19`).
  - `src/ui/screens/DebriefScreen.tsx`.
  - `src/ui/components/MistakeBankPanel.tsx`: language & status filters (`open`/`resolved`), occurrences + `resolvedCount/3` badge, delete with confirmation.
  - `src/ui/components/PhrasebookPanel.tsx`: language filter, phonetics & Vietnamese meaning, delete with confirmation.
  - `src/ui/screens/LibraryScreen.tsx`: tabs for *Sổ lỗi sai*, *Sổ tay cụm câu*, *Lịch sử buổi học* (opens past Debrief), and *Cài đặt & Dữ liệu* (Mic mode, VAD silence, A11y Tap-to-Toggle PTT, Slow Mode default, Key Vault button, `CloudSyncSettingsPanel`, Backup JSON Export/Import `TC-34`, Export Diagnostics JSON `TC-40`, app version).
  - `src/App.tsx`: top navigation shell (`Home`, `Library`, `Key Vault` trigger), `PwaUpdateBanner` (`BR-31`), lazy-loaded `DebriefScreen` & `LibraryScreen` via `React.lazy()` + `Suspense`, error toast/banner, initializes `createPlatformAdapters()` (supporting `window.__LINGO_TEST_ADAPTERS__` test hook for WebKit/Playwright E2E without bloating production).
  - `src/main.tsx`: imports `./ui/styles/tokens.css`, mounts `<App />`, registers PWA SW via `registerSW({ onNeedRefresh })` ONLY when `import.meta.env.VITE_TARGET !== 'capacitor' && import.meta.env.VITE_TARGET !== 'tauri'` (wiring `onNeedRefresh` into `appStore.setPwaUpdateReady` — never calling `updateSW(true)` automatically).
  - Tests: `tests/ui/DebriefAndLibrary.test.tsx`.
- **Verify**: `npm run typecheck && npx tsc -p tsconfig.functions.json --noEmit && npm run lint && npx vitest run --coverage && npm run build`, and verify initial JS `< 184,320 B` gzip-9 + zero `pinyin-pro` in entry JS.

### Task 7: Playwright E2E Suite, GitHub Actions (`ci.yml` + `deploy-web.yml` + `.gitleaks.toml`) & Docs Sync
- **Files to create / edit**:
  - Install `@playwright/test` (`npm install -D @playwright/test`) — check the cached Chromium version in `/home/ad1/.cache/ms-playwright` so Playwright launches seamlessly without unnecessary re-downloads (or set `executablePath` fallback only if needed, keeping standard CI config clean).
  - `playwright.config.ts`: `webServer` running `npm run preview -- --port 4173 --strictPort`, `chromium` project (`--use-fake-ui-for-media-stream`, `--use-fake-device-for-media-stream`), `webkit` project (for CI).
  - `tests/e2e/m1-core-flows.spec.ts`: Playwright E2E covering Mock WS + Mock REST flows across:
    1. Key Vault add/validate/error/switch/custom model (`TC-01..04`).
    2. Live Roleplay/Coach session: `setupComplete` gate, TPM warning `>= 75%`, `goAway` reconnect, `4.5s` `SilenceNudge`, PTT & Hands-Free `audioStreamEnd`, Barge-in, Hint `< 50ms`, Slow Mode (`R`), Transcript 4 levels + Phrasebook pin (`TC-05..11, TC-15..16, TC-31, TC-38`).
    3. Non-HTTPS (`window.isSecureContext = false`) early mic block (`TC-12`).
    4. Lazy `pinyin-pro` chunk verification: zero `pinyin-pro` network request in `EN`, loads only when switching to `ZH` (`TC-23`).
    5. TOEIC Exam Sim Q3 static image + Q8 HTML info table + Prep lock / Scratchpad `readOnly` (`TC-26..28`).
    6. Empty-session Debrief (`TC-20`), `429` text-fallback + Retry Audio (`TC-19`), Backup JSON omit-key export (`TC-34`), Diagnostic JSON redaction (`TC-40`).
    7. `BR-31` Safe PWA Update: trigger simulated SW update while in `Ready/UserSpeaking` → assert no reload and banner hidden → end session to `Debrief` → assert `PwaUpdateBanner` appears (`TC-36`).
    8. Cloud Sync settings panel + mocked `POST /api/sync` success & `401`/offline degrade (`TC-41..42`).
  - `scripts/check-bundle.mjs`: automated check asserting `dist/worklets/pcm-processor.js`, `dist/_headers`, `dist/manifest.webmanifest`, `dist/sw.js`, `dist/registerSW.js`, total initial JS `< 184,320 B` (`gzip -9`), and zero `pinyin-pro` in entry assets.
  - `package.json`: add `"typecheck:functions"`, `"format:check"`, `"check:bundle"`, `"test:e2e"`.
  - `.gitleaks.toml`: allowlist only `AIzaSyTEST_MOCK_KEY_` fixtures.
  - `.github/workflows/ci.yml`: full `SPEC-OPS-01` §3 Workflow 1 (pack validation, eslint, prettier, dual typecheck, vitest `--coverage`, build + `check:bundle`, Playwright Chromium E2E, `npm audit --omit=dev --audit-level=high`, gitleaks).
  - `.github/workflows/deploy-web.yml`: `SPEC-OPS-01` §3 Workflow 2 (`workflow_call` + `push` on `main` / `workflow_dispatch`, blocks fork PRs, runs D1 migrations when `D1_DATABASE_ID` is configured, deploys to Cloudflare Pages when secrets exist, checks `manifest.webmanifest` + icons).
  - `docs/PROJECT_STATE.md` & `CHANGELOG.md`: update `M1` to `GATE_REVIEW` (noting automated `Gate M1` PASS; real-device Safari iOS HTTPS Preview check pending Cloudflare Pages deploy), update completed `FR-01..09, 12, 14, 19` statuses to `IN_QA` / `DONE` per M1 scope, and add M1-B entries to `CHANGELOG.md`.
- **Verify**:
  - `npm ci`
  - `npm run validate:packs`
  - `npm run typecheck && npm run typecheck:functions`
  - `npm run lint && npm run format:check`
  - `npx vitest run --coverage` (`>= 80%` all metrics, 0 failures)
  - `npm run build && npm run check:bundle` (`< 184,320 B` gzip-9, 0 `pinyin-pro` in entry JS, standalone `pcm-processor.js` & `_headers` & PWA files present)
  - `npx playwright test --project=chromium` (100% PASS)
  - Verify `git status` clean, push `origin/main`.

---

## Re-plan if:
- Installing `@playwright/test` causes version mismatch with `/home/ad1/.cache/ms-playwright/chromium-1255` and browser download fails or is blocked by network.
- Total initial JS gzip-9 exceeds `170 KB` even with `React.lazy()` on `DebriefScreen` & `LibraryScreen` (requires auditing chunk graph and splitting `zod` or secondary UI).
- `vite-plugin-pwa` conflicts with `public/_headers` CSP (`script-src 'self'`) or injects an inline `<script>` into `dist/index.html`.
- Any test in Vitest or Playwright fails due to an unexpected breaking mismatch in `M1-A` core contracts (`src/core/*` or `src/adapters/*`) requiring architectural changes beyond the scoped polish items in Task 1.
