# Phase 2 (`M2`) Execution Plan — Full 4 Languages, Beginner `A0→A1`, Full Exam Suite, BYO Content & Shadowing

## Goal
Extend the hardened Phase 1 (`M1`, live at `https://lingo-live-ea1.pages.dev`) vertical slice across its clean Extension Points into a complete **4-language (`EN`, `ZH`, `JA`, `KO`) + custom language profiles**, **`Beginner A0→A1` (Quick Placement + Guided Scaffolding)**, **Full Exam Suite (`TOEIC`, `IELTS P1–P3`, `HSKK Basic/Inter/Adv .m4a`, `TOPIK 6 câu`, `BJT 0–800`)**, **BYO Content (`<untrusted_user_content>`)**, and **Shadowing Drill (`A/B Replay`)** platform while preserving initial entry JS `< 180 KiB gzip-9` (`< 184,320 B`), strict CSP (`script-src 'self'`), and `>= 80%` core/adapter test coverage.

## Spec & Invariants
- **Primary Spec**: `docs/superpowers/specs/2026-12-04-phase-2-m2-4lang-beginner-exams-design.md` (`SPEC-P2-M2`, `APPROVED`).
- **Supporting Specs**: `DOC-02`, `DOC-05`, `SPEC-SCORE-01`, `SPEC-UX-01`, `SPEC-ERR-01`, `SPEC-QA-01` (`TC-01..TC-42`).
- **One-way dependencies**: `src/ui/` → `src/state/` → `src/core/` → `src/adapters/`. Never import `AudioContext`, `idb`, `src/adapters/web/*`, static `pinyin-pro`, or static `/packs/*.json` into `src/ui/` or `src/core/`.
- **XSS & Content Safety**: Zero `dangerouslySetInnerHTML` in `<ruby>` parser (`JaRubyParser.ts` + `RubyText.tsx`). Zero `kuromoji`. All BYO text cleaned of control chars, `<= 4,000` UTF-16 chars (`LL-CNT-704`), wrapped in `<untrusted_user_content>`.
- **iOS-Safe HSKK Audio**: Use `.m4a` (AAC-LC, `16kHz` mono, `<= 40KB/clip`), NEVER `.ogg`/`.opus`. Lock `setMicGate(false)` during static audio playback and Shadowing `ModelPlaying` / `AbComparing`.
- **Bundle Budget**: Lazy-load all heavy M2 views (`QuickPlacementModal`, `ShadowingStage`, `ByoContentModal`, `CustomLanguageModal`, `GuidedTemplatesBar`) via `React.lazy()`. Initial entry JS gzip-9 MUST remain `< 184,320 B`.

## Workflow (SDD)
1. Commit this plan on `main` and create isolated worktree `.worktrees/m2-4lang-beginner-exams` on `feat/m2-4lang-beginner-exams` with ledger `.superpowers/sdd/2026-12-06-phase-2-m2/progress.md`.
2. Execute Tasks 1–6 sequentially with `phase-implementer` → `phase-reviewer` (fix Critical/Important findings and re-review before advancing).
3. Run Final Whole-Branch Review (`Model: "pro"`), fix any findings, re-verify until `APPROVED` (`0` Critical / `0` Important), delete SDD scratch ledger, `--no-ff` merge into `main`, remove worktree/branch, verify full `Gate M2` directly on `main`, `git push origin main`, and watch GitHub Actions `CI + deploy-web` succeed.

---

## Ordered Tasks

### Task 1: Japanese (`JA`) Ruby AST, Korean (`KO`) Romanizer (`~2KB`), Custom Language Profiles & JA Prompt Enforcement (`FR-08`, `TC-24`, `TC-25`)
- **Create / Edit**:
  - `src/core/languages/JaRubyParser.ts`: XSS-safe parser turning `{kanji|kana}` tokens into AST segments `{ type: 'text', text: string } | { type: 'ruby', base: string, rt: string }`. Unbalanced `{` or `|` syntax falls back cleanly to raw text segments accompanied by a non-throwing warning (`LL-CNT-705`), keeping HTML tags/attributes as plain escaped text strings.
  - `src/core/languages/KoRomanizer.ts`: pure TS Hangul Jamo decomposition + Revised Romanization (`~2KB` minified), supporting:
    - `연음` (liaison across vowel-initial syllables)
    - `비음화` (nasalization: e.g. `감사합니다` → `gam-sa-ham-ni-da`, `한국말` → `han-gung-mal`)
    - `유음화` (liquid assimilation: `ㄴ+ㄹ` / `ㄹ+ㄴ` → `l-l`, e.g. `신라` → `sil-la`, `연락` → `yeol-lak`)
    - `거센소리되기` (aspiration with `ㅎ`: e.g. `좋다` → `jo-ta`, `축하` → `chu-ka`)
  - `src/core/languages/PhoneticsProvider.ts`: implement `JaRubyPhoneticsProvider` (`mode = 'ruby_ast'`, uses `Intl.Segmenter('ja', { granularity: 'word' })` + `JaRubyParser`) and `KoRomanizerProvider` (`mode = 'hangul_rr'`, uses `romanizeKorean` + `Intl.Segmenter('ko')` / whitespace fallback).
  - `src/core/languages/LanguageRegistry.ts`: add `BUILTIN_JA_PROFILE` (`cpm`, `ruby_ast`, JLPT N5–N1 + BJT bands, `['beginner', 'everyday', 'workplace', 'exam', 'byo']`) and `BUILTIN_KO_PROFILE` (`spm`, `hangul_rr`, TOPIK 1–6 bands, `['beginner', 'everyday', 'workplace', 'exam', 'byo']`); add `'beginner'` and `'byo'` tracks to `BUILTIN_EN_PROFILE` and `BUILTIN_ZH_PROFILE`; add `registerCustomProfileJson(rawJson: string)` validated via `LanguageProfileSchema` (`LL-CNT-702`), plus `listCustomProfiles()` helper.
  - `src/core/gemini/PromptBuilder.ts` & `src/core/gemini/WordLookup.ts`: when `language === 'ja'`, enforce `{kanji|kana}` notation across Evaluator `audioPronunciationNotesVi`/`upgradeLadder`/`extractedMistakes` notes & `WordLookup`.
- **Tests**: `tests/core/languages/JaRubyParser.test.ts` (`TC-24` XSS payload `{会議|かいぎ}<img src=x onerror=alert(1)>` + malformed `{broken` `LL-CNT-705`), `tests/core/languages/KoRomanizer.test.ts` (20-sentence golden fixture `TC-25`), `tests/core/languages/LanguageRegistry.test.ts`, `tests/core/gemini/PromptBuilder.test.ts`, `tests/core/gemini/WordLookup.test.ts`.

### Task 2: Exam Scorers (`HSKK`/`TOPIK`/`BJT`), Stratified 5.5 MB Clip Budget (`BR-16`), BYO Generator (`FR-13`, `TC-32`, `TC-39`) & Quick Placement Core (`FR-11`, `TC-37`)
- **Create / Edit**:
  - `src/core/scoring/HskkScaler.ts`: implements `ExamScorer` for `'hskk_basic' | 'hskk_inter' | 'hskk_adv'` (`0.35*tone + 0.25*fluency + 0.25*grammar + 0.15*task`, `0–100`, pass `>= 60` -> CEFR mapping).
  - `src/core/scoring/TopikScaler.ts`: implements `ExamScorer` for `'topik_speaking'` (`0–200` -> Level 1–6: `1–40`, `41–70`, `71–110`, `111–140`, `141–170`, `171–200`), enforcing minimum `-15%` honorifics deduction when formal context reports inappropriate `반말`.
  - `src/core/scoring/BjtScaler.ts`: implements `ExamScorer` for `'bjt'` (`0–800` -> `J5 (0–199)`, `J4 (200–319)`, `J3 (320–419)`, `J2 (420–529)`, `J1 (530–599)`, `J1+ (600–800)`).
  - `src/core/scoring/ExamScorer.ts`: pre-register `HskkExamScorer` (all 3 levels), `TopikExamScorer`, and `BjtExamScorer` inside `ExamScorerRegistry`.
  - `src/core/gemini/RestClient.ts`: upgrade `selectAndTrimEvaluatorClips()` so multi-part stratified exams (`longestByPart.size > 1`, e.g., IELTS Parts 1–3 or HSKK Parts 1–3) compute an equitable per-part Base64 budget ceiling (e.g., capping IELTS Part 2 ~`3.2MB` / ~`75s` via 3-window trim so Part 1 and Part 3 leader clips are never starved out of the `5,500,000` byte total budget `BR-16`).
  - `src/state/sessionHelpers.ts`: extend `buildFallbackDimensions()` to return proper criterion keys/maxScores for `ielts_speaking`, `hskk_*`, `topik_speaking`, and `bjt` (plus M2 exam label formatting).
  - `src/core/gemini/ByoGenerator.ts`: strip ASCII/Unicode control chars (`[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]`), reject UTF-16 `length > 4000` (`LL-CNT-704`), wrap user text inside `<untrusted_user_content>...</untrusted_user_content>` with strict anti-injection system instructions, parse REST response via `ScenarioPackSchema` (`LL-EVAL-502`), and provide `synthesizeLocalFallbackByoScenario()` when `429` (`LL-NET-205`), `LL-EVAL-502`, or offline occurs (`TC-32`, `TC-39`).
  - `src/core/scoring/PlacementEvaluator.ts`: pure helper for Quick Placement (`20s/30s/45s/60s`): `evaluatePlacementResponse()` locally short-circuits to `'A0'` with `0` REST calls if Steps 1–2 skipped or `activeSpeakingSec < 2` (`LL-AUD-307`, `BR-15`, `TC-37`), else parses REST `PlacementOutcome` (`A0 | A1 | A2 | B1+`).
- **Tests**: unit tests for `HskkScaler`, `TopikScaler`, `BjtScaler`, IELTS Part 2 `120s` + Part 1/3 stratified budget test in `RestClient.test.ts`, `ByoGenerator.test.ts` (`TC-32`, `TC-39`), and `PlacementEvaluator.test.ts` (`TC-37`).

### Task 3: Full M2 Starter Packs (`public/packs/**`), iOS-safe `.m4a` HSKK Audio Clips (`<= 40KB`) & Extended Pack Validator
- **Create / Edit**:
  - Generate clean iOS/Safari-compatible `.m4a` (AAC-LC `16kHz` mono, `<= 40KB` each) static test/reference clips using `/usr/bin/ffmpeg`: `public/packs/audio/hskk-basic-q1.m4a`, `public/packs/audio/hskk-inter-q1.m4a`, `public/packs/audio/hskk-adv-q1.m4a`.
  - Generate `public/packs/images/hskk-picture-01.webp` (`<= 50KB`).
  - Add scenario packs (each `>= 2` scenarios matching `DOC-02` & `SPEC-SCORE-01` §3: `warmupPhrases` 5–8, `templates` 2–4, `staticHints` >= 3, `objectiveChecklist` 2–3, valid JA `{kanji|kana}` syntax):
    - `public/packs/scenarios/en-beginner.json` (incl. Sound Bootcamp + A0 templates)
    - `public/packs/scenarios/zh-beginner.json` (incl. Tone Bootcamp)
    - `public/packs/scenarios/ja-beginner.json`, `ja-everyday.json`, `ja-workplace.json` (incl. JLPT topic levels + Keigo)
    - `public/packs/scenarios/ko-beginner.json`, `ko-everyday.json`, `ko-workplace.json` (incl. Honorifics 높임말)
  - Add 6 full exam packs:
    - `public/packs/exams/ielts-speaking-01.json` (Parts 1–3: `flexible_ptt` for P1/P3, `locked_timer` + `cueCardBullets` + `60s` prep + `hasScratchpad: true` + `120s` speak for P2)
    - `public/packs/exams/hskk-basic-01.json`, `hskk-inter-01.json`, `hskk-adv-01.json` (referencing `audioAssetPath` `.m4a` with `promptSource: 'static_audio'` for listen-repeat + `hskk-picture-01.webp`)
    - `public/packs/exams/topik-speaking-01.json` (Q1–Q6 full official timings)
    - `public/packs/exams/bjt-01.json` (4 business Japanese tasks with `{kanji|kana}`)
  - Update `public/packs/manifest.json` indexing all 12 scenario packs & 7 exam packs.
  - Upgrade `scripts/validate-packs.mjs`: enforce `.webp <= 50KB` (starter total `<= 300KB`), `.m4a <= 40KB` (forbidding `.ogg`/`.opus` audio extensions anywhere in packs), validate `{kanji|kana}` via `JaRubyParser` logic on JA packs, and validate manifest counts. Update `tests/packs/starterPacks.test.ts`.

### Task 4: Runtime State Extensions (`StaticAudio`, `Shadowing`, `QuickPlacement`, `IELTS/HSKK/TOPIK/BJT`, `BYO` & Custom Languages)
- **Edit**:
  - `src/core/audio/AudioEngineAdapter.ts` & `src/adapters/web/WebAudioEngine.ts`: add `playStaticAudioUrl(url: string, opts?: { rate?: 0.85 | 1.0 }): Promise<void>` (loading & decoding `.m4a` via `fetch` + `ctx.decodeAudioData()`, connecting to `AudioBufferSourceNode` in `activeSources`, respecting `playbackRate`, firing `onPlaybackDrained` when ended so `isPlaying()` returns `true` and `setMicGate(false)` locks microphone cleanly for HSKK iOS/Desktop `TC-29`!). Update test mocks cleanly.
  - `src/core/audio/AiTurnAudioCache.ts`: allow configurable max bytes (default `MAX_CACHE_BYTES`, supporting `10_485_760` `10MB` for `shadowing`) + `getTurnChunks(turnId)` / `storeTurnChunks(turnId, chunks)` for multi-turn Shadowing A/B replay while discarding incomplete chunks cleanly on `interrupted` (`TC-35`).
  - `src/state/{appStore,sessionTypes,sessionStore,examRunner,liveEventHandler,evaluationRunner,sessionStateOps}.ts`:
    - **Custom Language Profiles**: `appStore` loads persisted custom `LanguageProfile[]` cleanly (or saves alongside `settings`/`customScenarios`) and registers into active `LanguageRegistry`.
    - **BYO Content (`FR-13`)**: `appStore.createByoScenario(rawText, options)` runs `ByoGenerator`, saves `CustomScenarioRecord` via `localDb.saveCustomScenario()`, selects it as active BYO scenario (`TC-32`, `TC-39`).
    - **IELTS / HSKK / TOPIK / BJT Exam Runners (`TC-29`)**:
      - Support `turnControlMode === 'flexible_ptt'` (IELTS P1/P3: `completeFlexibleExamTurn()` `[Xong câu trả lời]` + PTT without resetting WS `automaticActivityDetection`).
      - Support `promptSource === 'static_audio'` (HSKK: calls `adapters.audio.playStaticAudioUrl(q.audioAssetPath)` while keeping `setMicGate(false)` until `onPlaybackDrained`, then runs prep/speak).
    - **Shadowing Mode (`TC-35`)**: add `'ShadowingModel' | 'ShadowingUser' | 'ShadowingCompare'` sub-states (or `shadowingState` on `sessionStore`): locks Auto-VAD, sends `<read_aloud>` prompt via `sendClientContent`, captures AI sample PCM into `AiTurnAudioCache`, enforces `setMicGate(false)` during model playback & A/B replay, records user PTT WAV (`TurnWavRecorder` with `targetPromptText`), and exposes `playShadowingAbComparison(turnIndex)` playing Model (`rate: slowModeRate`) followed sequentially by User WAV!
    - **Quick Placement (`TC-37`)**: state/actions (`startPlacement()`, `submitPlacementTurn()`, `skipPlacement()`, `finishPlacement()`) running 4 rungs (`20s/30s/45s/60s`), calling `evaluatePlacementResponse()`, assigning recommended `A0..B1+` & updating `appStore` target band without hitting REST when `activeSpeakingSec < 2` (`LL-AUD-307`) or skipped (`[Bỏ qua]`).
    - **CJK Phonetics (`BR-10`, `FR-08`)**: replace `language === 'zh'` checks in `sessionStateOps.ts` with `LanguageRegistry.getPhoneticsProvider(language)` so `zh`, `ko`, and `ja` all resolve phonetics/ruby cleanly.
- **Tests**: comprehensive tests in `tests/core/audio/AiTurnAudioCache.test.ts`, `tests/adapters/web/WebAudioEngine.test.ts`, `tests/state/appStore.test.ts`, `tests/state/sessionStore.test.ts`.

### Task 5: Lazy-Loaded M2 UI (`RubyText`, `ByoContentModal`, `ShadowingStage`, `QuickPlacementModal`, `GuidedTemplatesBar`, `CustomLanguageModal` & 4-Lang/Exam UI)
- **Create / Edit**:
  - `src/ui/components/RubyText.tsx`: renders `parseJaRuby(text)` segments using pure React `<ruby>{seg.base}<rt className="text-[0.7em]">{seg.rt}</rt></ruby>` (meets `>= 0.6875em`, ZERO `dangerouslySetInnerHTML`, escaped text, `TC-24`). Wired into `TranscriptPane.tsx`, `WarmupCard.tsx`, `WordLookupModal.tsx`, `HintRescueSheet.tsx`, `DebriefScoreCard.tsx`, `ExamControlHeader.tsx` whenever `language === 'ja'`.
  - Lazy-loaded via `React.lazy()` so initial entry JS stays `< 180 KiB`:
    - `src/ui/components/ByoContentModal.tsx`: textarea + live UTF-16 char counter (`0 / 4,000`), blocks `> 4,000` (`LL-CNT-704`), creates `ScenarioPack` via `appStore.createByoScenario()`, handles `429` local fallback cleanly (`TC-32`, `TC-39`).
    - `src/ui/components/ShadowingStage.tsx`: `ModelPlaying → UserShadowing (PTT) → AbComparing` UI with A/B replay controls, slow speed `0.85x/1.0x`, sentence list & `<RubyText>` / Korean RR / ZH Pinyin (`TC-35`).
    - `src/ui/components/QuickPlacementModal.tsx`: 3-min 4-rung (`20s/30s/45s/60s`) UI + `[Bỏ qua]` CTA awarding `A0` (`TC-37`).
    - `src/ui/components/CustomLanguageModal.tsx`: paste/upload custom `LanguageProfile` JSON, validates via Zod, registers via `appStore` (`FR-08`).
    - `src/ui/components/GuidedTemplatesBar.tsx`: Vietnamese `hintVi` + target `pattern` scaffolding bar during Stage for `beginner` / `A0→A1` (`TC-30`).
  - Update `QuickSetupBar.tsx`, `ExamControlHeader.tsx` (render `cueCardBullets[]`, static audio `.m4a` playback badge, `[Xong câu trả lời]` button for `flexible_ptt`, IELTS/HSKK/TOPIK/BJT exam selector), `StageScreen.tsx`, `DebriefScoreCard.tsx` (support IELTS, HSKK 0–100, TOPIK Level 1–6, BJT J5–J1+), `LibraryScreen.tsx` (custom scenarios management + custom language trigger), and `src/locales/vi.json` (plus updated `tokens.css` `[lang="ja"]`, `[lang="ko"]` rules if needed).
- **Tests**: `tests/ui/M2Features.test.tsx`.

### Task 6: Playwright E2E (`TC-24..39`), Final `pro` Review, Merge, Full `Gate M2`, Push & Live Deploy
- **Create / Edit**:
  - `tests/e2e/m2-full-flows.spec.ts`: Playwright E2E verifying:
    1. `JA` `<ruby>` XSS-safe Furigana rendering + `CPM` unit (`TC-24`), `KO` Hangul Romanization + `SPM` (`TC-25`).
    2. `Beginner A0→A1` Quick Placement `[Bỏ qua]`/`< 2s` assigning `A0` with 0 REST calls (`TC-37`) + `GuidedTemplatesBar` & `BR-08` A0 mode (`TC-30`).
    3. `IELTS P1–P3` (`cueCardBullets`, `60s` Prep Scratchpad, `flexible_ptt` `[Xong câu trả lời]`), `HSKK` `.m4a` playback gating mic, `TOPIK` 6-question flow, `BJT` (`TC-29`).
    4. `BYO Content`: `4,001`-char block (`LL-CNT-704`), happy-path ScenarioPack creation, and `429` local fallback entry (`TC-32`, `TC-39`).
    5. `Shadowing Drill`: `ModelPlaying -> UserShadowing -> AbComparing` (`TC-35`).
    6. Custom `LanguageProfile` JSON registration (`FR-08`).
  - Update `docs/PROJECT_STATE.md` (`M2 = COMPLETED`, `FR-08..11, 13, 15 = DONE`, `SPEC-P3-M3` ready, `v0.3.0-m2`), `README.md`, `CHANGELOG.md`, `package.json` (`0.3.0`).
- **Final Review, Merge & Live Verify**:
  - Run Final Whole-Branch Review (`Model: "pro"`), fix any findings, re-review until `APPROVED` (`0` Critical / `0` Important).
  - Delete SDD scratch ledger, `--no-ff` merge `feat/m2-4lang-beginner-exams` into `main`, remove worktree/branch.
  - Run complete `Gate M2` directly on `main`: `npm ci`, `npm audit --omit=dev --audit-level=high`, `npm run validate:docs`, `npm run validate:packs`, `npm run typecheck`, `npm run typecheck:functions`, `npm run lint`, `npm run format:check`, `npx vitest run --coverage --maxWorkers=2`, `npm run build`, `npm run check:bundle` (`< 184,320 B` gzip-9), `LD_LIBRARY_PATH=/snap/gnome-core26/40/usr/lib/x86_64-linux-gnu npx playwright test --project=chromium` (both `m1` + `m2` E2E specs!).
  - `git push origin main` and watch live GitHub Actions `CI` + `deploy-web` (`Cloudflare Pages` + `D1` + `Chromium & WebKit E2E` + `Lighthouse median >= 0.90`) pass 100%!
