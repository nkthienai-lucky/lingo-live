# LingoLive — Repository Rules & Agent Orientation

This repository builds **LingoLive**, an ultra-lightweight, local-first, BYOK multi-language Speaking trainer (Web/PWA + Capacitor Mobile + optional Tauri Desktop) powered by Gemini Live API.

## 1. Mandatory Orientation (Read First)
Before planning, coding, reviewing, or modifying anything in this repo:
1. Read `docs/PROJECT_STATE.md` (`STATE-01`) to know the active Milestone (`M0`–`M3`), open decisions, and current feature statuses (`FR-01..19`).
2. Follow the 8-stage workflow in `docs/specs/end-to-end-playbook.md` (`SPEC-FLOW-01`).
3. Look up exact requirements, formulas, error codes, and contracts in the authoritative docs below — **never guess from memory**:
   - **Glossary & Traceability**: `docs/00-glossary-and-conventions.md` (`DOC-00`)
   - **Functional Rules (`BR-01..35`, `UC-01..11`)**: `docs/specs/functional-spec.md` (`SPEC-FUNC-01`)
   - **Scoring & Content**: `docs/specs/scoring-and-rubric-spec.md` (`SPEC-SCORE-01`)
   - **UI/UX Tokens & States**: `docs/specs/ui-ux-spec.md` (`SPEC-UX-01`)
   - **WebSocket/REST & Native Interfaces**: `docs/specs/interface-and-protocol-spec.md` (`SPEC-API-01`)
   - **Error Codes (`LL-<DOMAIN>-<NNN>`)**: `docs/specs/error-codes-and-logging-spec.md` (`SPEC-ERR-01`)
   - **QA Matrix (`TC-01..50`)**: `docs/specs/qa-and-test-spec.md` (`SPEC-QA-01`)
   - **PLM, CI/CD & Rollback**: `docs/specs/sdlc-and-cicd-spec.md` (`SPEC-OPS-01`)
   - **Architecture Decisions**: `docs/adr/ADR-001` through `ADR-005`

## 2. Non-Negotiable Engineering Invariants
1. **No Hardcoded Model ID (`BR-01`)**: Always discover models via `GET /v1beta/models?pageSize=1000` (using header `x-goog-api-key`) and allow manual `customModelId` override.
2. **Audio & Self-Playback (`ADR-002`, `BR-07`)**: NEVER run a parallel `MediaRecorder`. Capture Turn WAV 16kHz in Shared Core (`TurnWavRecorder`) ONLY while `isMicGateOpen() && !isPlaying()`. Keep `AudioContext` synchronous in user click handler (`iOS Safari`) and serve `AudioWorklet` as a static `'self'` JS file (no `blob:`/`data:` inline; no `SharedArrayBuffer`).
3. **Protocol & Evaluator Safety (`SPEC-API-01`, `ADR-003`)**:
   - Gate `realtimeInput`/`clientContent` until `setupComplete` arrives.
   - Only overwrite `sessionResumption` handle when `update.resumable && update.newHandle`.
   - Transition `AiSpeaking → Listening` only when `serverTurnComplete && !isPlaying()` (+150ms guard).
   - Send max 3–5 WAV clips capped at `MAX_AUDIO_BASE64_BYTES = 5_500_000` (`<= 6 MB` request), with automatic `429` Text-only Fallback (`LL-EVAL-503`).
4. **Exam Sim & Beginner Rules (`BR-05`, `BR-08`)**: Timed monologue exams lock `automaticActivityDetection.disabled = true` and wait for `ReadingPrompt` (`turnComplete && !isPlaying()`) before starting Prep/Speak timers. Beginner `A0` AI audio must be pure target language (Vietnamese scaffolding stays on UI text).
5. **Ultra-Lightweight Budget (`ADR-001`, `ADR-004`, `BR-10`)**: Keep initial Web JS `< 180KB` gzipped. Lazy-load `pinyin-pro` only for `zh`, fetch `public/packs/*.json` on demand, NEVER bundle `kuromoji` (17MB) or CJK webfonts, and render `{kanji|kana}` via React `<ruby>` (NEVER `dangerouslySetInnerHTML`).
6. **Security, Error Handling & Storage (`SPEC-ERR-01`, `SPEC-OPS-01`)**:
   - Use `x-goog-api-key` header for all REST calls. Never log `apiKey`, `SYNC_TOKEN`, raw WS URLs (`?key=`), transcripts, or API response bodies.
   - Throw/emit standardized `AppError` (`LL-<DOMAIN>-<NNN>`), wrap `IndexedDB` open with `VersionError` fallback (`LL-DB-601`), strip raw keys on default JSON backup export (`BR-22`), keep Cloud Sync (`functions/api/sync.ts` + D1 + `wrangler.toml`/`migrations/`, `FR-19`, `BR-35`, `ADR-005`) optional/local-first without routing audio or storing WAVs, and never force-reload PWA while `SessionState !== 'Idle' && SessionState !== 'Debrief'` (`BR-31`).

## 3. Definition of Done (Every Task / PR)
- All relevant tests (`Vitest`, `Playwright`, link/schema checks) and `< 180KB` gzipped bundle gate pass.
- Any change to behavior, API, schema, or error codes updates the matching `docs/specs/*` and `CHANGELOG.md` (`feat:`/`fix:`/`perf:`).
- `docs/PROJECT_STATE.md` is updated whenever a Milestone, `FR-xx` status, or Open Decision changes.
