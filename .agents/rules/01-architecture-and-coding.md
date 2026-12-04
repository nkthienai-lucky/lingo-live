# Architecture & Coding Rules

Governs all source code under `src/`, `public/packs/`, and `functions/`. Full reference: `DOC-04`, `DOC-05`, `SPEC-ERR-01`, `ADR-001`–`005`.

## 1. Strict Dependency Direction
Maintain one-way layering:
```text
src/ui/  ──>  src/state/  ──>  src/core/  ──>  src/adapters/
```
- `src/ui/` and `src/core/` MUST NEVER import browser Web Audio (`AudioContext`, `AudioWorkletNode`), `IndexedDB`, or `@capacitor/*` directly. Always go through `AudioEngineAdapter`, `SecureKeyStorageAdapter`, and `LocalDbAdapter`.
- `TurnWavRecorder`, `TpmGuard`, scoring formulas (`IELTS`, `TOEIC`, `HSKK`, `TOPIK`, `BJT`, `WPM/SPM/CPM`), and `pcmChunksToWavBlob()` live in `src/core/` and are 100% platform-agnostic.

## 2. Error Handling & Logging Discipline
- Every caught or thrown domain error MUST map to a standardized `AppError` with a code from `SPEC-ERR-01` (`LL-AUTH-*`, `LL-NET-*`, `LL-AUD-*`, `LL-LIVE-*`, `LL-EVAL-*`, `LL-DB-*`, `LL-CNT-*`, `LL-SYNC-*`). Never surface raw unmapped `Error.message` strings as the primary error contract.
- Never pass `apiKey`, `SYNC_TOKEN`, `?key=`, `?access_token=`, `Bearer`, raw transcripts, or API response bodies into `safeContext`, `console.*`, or diagnostic logs. Always pass log entries through `scrubSecrets()`.
- Keep optional Cloud Sync (`functions/api/sync.ts` + Cloudflare D1) strictly delta-JSON and local-first (`BR-35`): never route Live Audio through Cloudflare or store WAV blobs in D1.
- Disable `DEBUG` logs in production builds; keep an in-memory circular ring buffer (max 50 events) for `lingo-live-diag-*.json`.

## 3. Bundle, CJK & Security Hygiene
- Keep initial Web JS (`<script src>` + `<link rel="modulepreload">` in `dist/index.html`) strictly **under `180KB gzipped`**.
- Place all `ScenarioPack` and `ExamPack` JSON files in `public/packs/` (fetched on demand, never statically imported into the entry bundle). Exam images in `public/packs/images/*.webp` must be `<= 50KB` per file (`<= 720px` wide).
- Dynamically `import('pinyin-pro')` only when `language === 'zh'`. Use the ~2KB pure-JS Hangul Romanizer for `ko`. NEVER bundle `kuromoji` or CJK webfont files.
- Parse Japanese `{kanji|kana}` strings into React `<ruby>` elements only; **strictly forbid `dangerouslySetInnerHTML`** anywhere in `src/ui/`.
- Validate all imported JSON backups, scenario packs, and Gemini Evaluator responses with `Zod` schemas before persisting or rendering.
