# Phase 0 / M0 — Foundational Scaffold & Production Core Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build LingoLive's foundational Vite 6 + React 19 + TypeScript strict scaffold and production-grade audio/Gemini core (`AppError`, `DiagnosticsScrubber`, `AudioEngineAdapter`, `wavEncoder`, `TurnWavRecorder`, `AiTurnAudioCache`, static `/worklets/pcm-processor.js`, `WebAudioEngine`, `protoDuration`, `GeminiRestClient`, `LiveWsClient`) plus a temporary `SpikeApp` verification harness passing `Gate M0-Auto`.

**Architecture:** Strict one-way layering `src/spike/ -> src/core/ -> src/adapters/web/`, keeping `src/core/` completely free of browser globals (`window`, `document`, `AudioContext`, `WebSocket`) by injecting `WebSocketFactory` and implementing `AudioEngineAdapter` in `src/adapters/web/WebAudioEngine.ts`. All M0 core modules and static `public/` files (`_headers`, `worklets/pcm-processor.js`) carry straight forward into M1; only `src/spike/SpikeApp.tsx` is temporary.

**Tech Stack:** Node 22, TypeScript 5 (`strict: true`), Vite 6, React 19, Vitest (`@vitest/coverage-v8`, `jsdom`, `@testing-library/react`), Zod, ESLint 9, Prettier.

**Spec:** [2026-12-04-phase-0-m0-technical-spike-design.md](../specs/2026-12-04-phase-0-m0-technical-spike-design.md) (`SPEC-P0-M0` `v1.1`), bound by [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) (`SPEC-API-01` `v1.2`) and [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) (`SPEC-ERR-01` `v1.2`).

## Global Constraints

- Node `>= 22`, TypeScript `strict: true`, Vite 6 + React 19 + Vitest + Zod.
- Strict unidirectional dependency layering: `src/spike/` -> `src/core/` -> `src/adapters/`; `src/core/` MUST NEVER import DOM/WebAudio globals (`AudioContext`, `window`, `document`, `WebSocket` global directly).
- Static `'self'` AudioWorklet at `public/worklets/pcm-processor.js` (NEVER `Blob URL`, NEVER `unsafe-inline`, NEVER `MediaRecorder` parallel to `AudioWorklet`, NEVER `SharedArrayBuffer`).
- `public/_headers` MUST enforce `SPEC-OPS-01` CSP (`default-src 'self'; script-src 'self'; worker-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`) and `Cache-Control: no-cache, no-store, must-revalidate` on `/index.html`, `/sw.js`, `/registerSW.js`, `/manifest.webmanifest`.
- All REST Gemini calls MUST send API key via `x-goog-api-key` header (NEVER `?key=` in URL); all domain errors MUST use `AppError` with canonical `LL-*` codes from `SPEC-ERR-01`; `scrubSecrets()` MUST redact `?key=`, `access_token=`, `Bearer ...`, `AIza...`.
- Live WS `setup` MUST include `contextWindowCompression: { slidingWindow: {} }`, `sessionResumption`, `inputAudioTranscription`, `outputAudioTranscription: {}`, MUST NEVER send `proactivity: { proactiveAudio: false }`, MUST gate `realtimeInput`/`clientContent` until `setupComplete`, MUST set `ws.binaryType = 'arraybuffer'` and decode `string | ArrayBuffer | Blob`, MUST update `resumptionHandle` ONLY when `resumable === true && newHandle`, and MUST guard `interrupted -> turnComplete`.
- Initial Web JS bundle (`<script src>` + `<link rel="modulepreload">` in `dist/index.html`) `< 180KB` gzipped; Vitest coverage `>= 80%` on `src/core/*`.

## Review Focus

1. Binary `Blob` / `ArrayBuffer` inbound WebSocket frames in real browsers (pinned in Task 5 `tests/core/gemini/LiveWsClient.test.ts`).
2. `interrupted: true` followed by delayed `turnComplete: true` during user barge-in (pinned in Task 5 `tests/core/gemini/LiveWsClient.test.ts`).
3. Non-integer sample rate resampling (`44.1kHz -> 16kHz`) causing fractional phase drift or high-frequency aliasing noise across chunk boundaries (pinned in Task 3 `tests/core/audio/resamplerMath.test.ts`).
4. Single user turn exceeding `180s` (`LL-AUD-308`) or AI echo leaking into `TurnWavRecorder` while `isPlaying === true` (pinned in Task 2 `tests/core/audio/TurnWavRecorder.test.ts`).
5. API key / `Bearer` token leaking via thrown error URLs or nested `safeContext` objects into diagnostic logs (pinned in Task 1 `tests/core/storage/DiagnosticsScrubber.test.ts`).

---

### Task 1: Project Scaffold, Tooling, CSP `_headers`, `AppError` & `DiagnosticsScrubber`

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.prettierrc`, `index.html`, `public/_headers`
- Create: `src/core/errors/AppError.ts`, `src/core/storage/DiagnosticsScrubber.ts`
- Test: `tests/core/errors/AppError.test.ts`, `tests/core/storage/DiagnosticsScrubber.test.ts`

**Interfaces:**
- Consumes: None (foundation module).
- Produces:
  - `src/core/errors/AppError.ts`:
    - `export type ErrorSeverity = 'FATAL' | 'RECOVERABLE' | 'DEGRADED' | 'INFO'`
    - `export type RecoveryAction = 'SWITCH_KEY' | 'SELECT_MODEL' | 'RETRY' | 'CONFIGURE_SYNC' | 'OPEN_HTTPS' | 'REQUEST_MIC' | 'RELOAD_PWA' | 'EXPORT_BACKUP' | 'NONE'`
    - `export type LingoErrorCode` (union of all 50 canonical `LL-*` codes in `SPEC-ERR-01`: `LL-AUTH-101..105`, `LL-NET-201..207`, `LL-AUD-301..308`, `LL-LIVE-401..406`, `LL-EVAL-501..506`, `LL-DB-601..607`, `LL-CNT-701..706`, `LL-SYNC-801..805`)
    - `export class LingoAppError extends Error` implementing `AppError` (`code`, `severity`, `retryable`, `messageKey?`, `userMessageVi`, `recoveryAction`, `httpStatus?`, `wsCloseCode?`, `safeContext?`)
    - `export function createAppError(code: LingoErrorCode, overrides?: Partial<Omit<AppError, 'code'>>): LingoAppError`
  - `src/core/storage/DiagnosticsScrubber.ts`:
    - `export interface DiagnosticEvent { timestamp: number; fromState?: string; toState?: string; httpStatus?: number; wsCloseCode?: number; errorCode?: LingoErrorCode; estimatedTpm?: number; detail?: string }`
    - `export function scrubSecrets(input: string): string`
    - `export function scrubObject<T>(value: T): T`
    - `export class RingLogger` (`maxEvents = 50`, `push(level: 'INFO' | 'WARN' | 'ERROR', event: Omit<DiagnosticEvent, 'timestamp'>): void`, `getEvents(): DiagnosticEvent[]`, `exportDiagnosticBundle(meta: { appVersion: string; platform: string; userAgent: string; sampleRate: number | null; isSecureContext: boolean }): string`)

- [ ] **Step 1: Write scaffold config files (`package.json`, `tsconfig.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `.prettierrc`, `index.html`, `public/_headers`) and install dependencies**

Use `vite@^6.0.0`, `react@^19.0.0`, `react-dom@^19.0.0`, `zod@^3.24.0`, and devDeps `@types/react`, `@types/react-dom`, `@vitejs/plugin-react`, `typescript@^5.7.0`, `vitest@^3.0.0`, `@vitest/coverage-v8@^3.0.0`, `jsdom`, `@testing-library/react`, `@testing-library/jest-dom`, `eslint@^9.18.0`, `@eslint/js`, `typescript-eslint`, `prettier`.
Add npm scripts: `dev`, `build`, `preview`, `typecheck` (`tsc --noEmit`), `lint` (`eslint src tests`), `test` (`vitest run`), `test:coverage` (`vitest run --coverage`).
Configure `vitest.config.ts` with `environment: 'jsdom'`, coverage provider `v8`, and thresholds `{ statements: 80, branches: 80, functions: 80, lines: 80 }` on `src/core/**`.
Run `npm install`.

- [ ] **Step 2: Write the failing tests for `AppError` and `DiagnosticsScrubber`**

In `tests/core/errors/AppError.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { createAppError, LingoAppError, ERROR_CATALOG } from '../../../src/core/errors/AppError';

describe('AppError', () => {
  it('registers all 50 canonical LL-* error codes from SPEC-ERR-01', () => {
    expect(Object.keys(ERROR_CATALOG)).toHaveLength(50);
    expect(ERROR_CATALOG['LL-SYNC-805'].severity).toBe('RECOVERABLE');
    expect(ERROR_CATALOG['LL-AUD-308'].retryable).toBe(false);
    expect(ERROR_CATALOG['LL-SYNC-801'].recoveryAction).toBe('CONFIGURE_SYNC');
  });

  it('creates LingoAppError with defaults and safe overrides', () => {
    const err = createAppError('LL-NET-205', { httpStatus: 429 });
    expect(err).toBeInstanceOf(LingoAppError);
    expect(err.code).toBe('LL-NET-205');
    expect(err.httpStatus).toBe(429);
    expect(err.retryable).toBe(true);
  });
});
```
In `tests/core/storage/DiagnosticsScrubber.test.ts` (including Review Focus #5 nested object & URL leakage):
```typescript
import { describe, it, expect } from 'vitest';
import { scrubSecrets, scrubObject, RingLogger } from '../../../src/core/storage/DiagnosticsScrubber';

describe('DiagnosticsScrubber', () => {
  it('redacts ?key=, access_token=, Bearer tokens, and AIza keys', () => {
    const raw = 'wss://host/ws?key=AIzaSyTEST12345678901234567890&foo=1 access_token=tok_abc Bearer abc.def.ghi AIzaSySECONDKEY12345678901234';
    const scrubbed = scrubSecrets(raw);
    expect(scrubbed).not.toContain('AIzaSy');
    expect(scrubbed).not.toContain('tok_abc');
    expect(scrubbed).not.toContain('abc.def.ghi');
    expect(scrubbed).toContain('[REDACTED]');
  });

  it('strips sensitive fields and nested secrets inside scrubObject and RingLogger', () => {
    const dirty = {
      url: 'https://generativelanguage.googleapis.com/v1beta?key=AIzaSySECRETKEY123456789012',
      apiKey: 'secret',
      SYNC_TOKEN: 'sync_secret',
      transcript: 'private speech',
      nested: { auth: 'Bearer my-jwt-token-xyz' },
    };
    const cleaned = scrubObject(dirty);
    expect(cleaned.apiKey).toBe('[REDACTED]');
    expect(cleaned.SYNC_TOKEN).toBe('[REDACTED]');
    expect(cleaned.transcript).toBe('[REDACTED]');
    expect(cleaned.nested.auth).toBe('Bearer [REDACTED_TOKEN]');
    expect(cleaned.url).not.toContain('AIzaSy');

    const logger = new RingLogger(50);
    for (let i = 0; i < 60; i++) {
      logger.push('INFO', { detail: `ev-${i} key=AIzaSyLEAKED123456789012345678` });
    }
    const bundle = logger.exportDiagnosticBundle({
      appVersion: '0.1.0',
      platform: 'Web',
      userAgent: 'Vitest',
      sampleRate: 48000,
      isSecureContext: true,
    });
    expect(JSON.parse(bundle).events).toHaveLength(50);
    expect(bundle).not.toContain('AIzaSyLEAKED');
  });
});
```

- [ ] **Step 3: Run tests to verify failure**

Run: `npx vitest run tests/core/errors tests/core/storage`
Expected: FAIL with missing module errors for `AppError` and `DiagnosticsScrubber`.

- [ ] **Step 4: Implement `src/core/errors/AppError.ts` and `src/core/storage/DiagnosticsScrubber.ts`**

Implement `ERROR_CATALOG` containing all 50 `LL-*` codes matching `SPEC-ERR-01` §3.1–3.8 exactly, plus `LingoAppError` and `createAppError()`.
Implement `scrubSecrets()`, recursive `scrubObject()` (redacting keys matching `apiKey`, `syncToken`, `SYNC_TOKEN`, `passphrase`, `transcript`, `audioBlobs`, `authorization`, `responseBody` + running `scrubSecrets()` on all string leaves), and `RingLogger` (circular buffer capped at 50 events, omitting debug in prod, self-verifying scrubbed JSON output).

- [ ] **Step 5: Run verification suite (`typecheck`, `lint`, `vitest`) and commit**

Run: `npm run typecheck && npm run lint && npx vitest run tests/core/errors tests/core/storage`
Expected: Exit code 0, all tests PASS.
```bash
git add package.json package-lock.json tsconfig.json vite.config.ts vitest.config.ts eslint.config.js .prettierrc index.html public/_headers src/core/errors/AppError.ts src/core/storage/DiagnosticsScrubber.ts tests/core/errors/AppError.test.ts tests/core/storage/DiagnosticsScrubber.test.ts
git commit -m "chore(m0): scaffold project, CSP headers, AppError catalog, and DiagnosticsScrubber"
```

---

### Task 2: `AudioEngineAdapter`, `wavEncoder`, `TurnWavRecorder` & `AiTurnAudioCache`

**Files:**
- Create: `src/core/audio/AudioEngineAdapter.ts`, `src/core/audio/wavEncoder.ts`, `src/core/audio/TurnWavRecorder.ts`, `src/core/audio/AiTurnAudioCache.ts`
- Test: `tests/core/audio/wavEncoder.test.ts`, `tests/core/audio/TurnWavRecorder.test.ts`, `tests/core/audio/AiTurnAudioCache.test.ts`

**Interfaces:**
- Consumes: `LingoAppError`, `createAppError` from `src/core/errors/AppError.ts`
- Produces:
  - `src/core/audio/AudioEngineAdapter.ts`: exact `AudioCaptureChunk` (`{ pcm16kBase64: string; pcm16k?: Int16Array; rmsEnergy: number }`) & `AudioEngineAdapter` interface from `DOC-04` v1.2 (including `setPlaybackRate(rate: 0.85 | 1.0): void`, `getSampleRate(): number`, `onError(cb: (err: LingoAppError) => void): () => void`)
  - `src/core/audio/wavEncoder.ts`:
    - `export function encodePcm16kToWav(pcm: Int16Array, sampleRate?: number): Uint8Array` (44-byte RIFF header, mono 16-bit LE PCM)
    - `export function pcm16ToWavBlob(pcm: Int16Array, sampleRate?: number): Blob`
    - `export function pcm16ToBase64(pcm: Int16Array): string`
    - `export function base64ToPcm16(base64: string): Int16Array`
  - `src/core/audio/TurnWavRecorder.ts`:
    - `export interface CompletedTurnWav { turnId: string; pcm: Int16Array; wavBytes: Uint8Array; blob: Blob; durationSec: number; truncatedByCap: boolean }`
    - `export class TurnWavRecorder` (`MAX_TURN_SECONDS = 180`, `startTurn(turnId: string): void`, `pushChunk(chunk: AudioCaptureChunk, opts: { isMicGateOpen: boolean; isAiPlaying: boolean }): { activeSamplesAdded: number; capError?: LingoAppError }`, `finishTurn(): CompletedTurnWav | null`, `discardTurn(): void`)
  - `src/core/audio/AiTurnAudioCache.ts`:
    - `export class AiTurnAudioCache` (`MAX_CACHE_SECONDS = 120`, `beginTurn(turnId: string): void`, `appendBase64Pcm24k(base64: string): void`, `discardCurrentTurn(): void`, `getLastCompletedTurnChunks(): string[] | null`, `clear(): void`)

- [ ] **Step 1: Write failing tests for `wavEncoder`, `TurnWavRecorder`, and `AiTurnAudioCache`**

Include Review Focus #4 tests in `tests/core/audio/TurnWavRecorder.test.ts`:
- `wavEncoder.test.ts`: asserts 44-byte RIFF/`WAVE`/`fmt `/`data` header fields (`16000` sample rate, `32000` byte rate, `1` channel, `16` bits per sample), byte-exact `pcm16ToBase64` <-> `base64ToPcm16` roundtrip.
- `TurnWavRecorder.test.ts`: asserts chunks pushed when `isAiPlaying: true` OR `isMicGateOpen: false` are ignored (`0` echo); asserts pushing > `180 * 16000` samples emits `LL-AUD-308` (`truncatedByCap = true`) and stops growing RAM; asserts valid completed turn returns `Blob` with `type: 'audio/wav'` and exact `wavBytes.byteLength === 44 + pcm.length * 2`.
- `AiTurnAudioCache.test.ts`: asserts keeping only last completed AI turn, ignoring chunks past `120s` (`24000 * 120 * 2` bytes), and `discardCurrentTurn()` prevents interrupted turn from overwriting the previous clean turn.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/audio`
Expected: FAIL because modules do not exist yet.

- [ ] **Step 3: Implement `AudioEngineAdapter.ts`, `wavEncoder.ts`, `TurnWavRecorder.ts`, and `AiTurnAudioCache.ts`**

Ensure zero browser DOM globals in these files (pure TypeScript + standard `Blob`/`Uint8Array`/`Int16Array`/`btoa`/`atob` helpers safe in Node & browser).

- [ ] **Step 4: Run tests and verify pass**

Run: `npx vitest run tests/core/audio && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/audio/AudioEngineAdapter.ts src/core/audio/wavEncoder.ts src/core/audio/TurnWavRecorder.ts src/core/audio/AiTurnAudioCache.ts tests/core/audio/
git commit -m "feat(m0): add AudioEngineAdapter, TurnWavRecorder, wavEncoder, and AiTurnAudioCache"
```

---

### Task 3: Anti-Aliasing Resampler, Static `public/worklets/pcm-processor.js` & `WebAudioEngine`

**Files:**
- Create: `src/core/audio/resamplerMath.ts`, `public/worklets/pcm-processor.js`, `src/adapters/web/WebAudioEngine.ts`
- Test: `tests/core/audio/resamplerMath.test.ts`, `tests/adapters/web/WebAudioEngine.test.ts`

**Interfaces:**
- Consumes: `AudioEngineAdapter`, `AudioCaptureChunk`, `base64ToPcm16`, `pcm16ToBase64`, `createAppError`, `LingoAppError`
- Produces:
  - `src/core/audio/resamplerMath.ts`:
    - `export class LowPassResampler` (`constructor(inputSampleRate: number, outputSampleRate?: number, frameSize?: number)`, `process(input: Float32Array): Int16Array[]`, `computeRms(frame: Int16Array): number`, `reset(): void`) — implements Biquad low-pass filter (`fc = 7500` Hz when `inputSampleRate > 16000`) + continuous `fractionalPhase` linear interpolation, clamped to `[-1, 1]`, emitting fixed `Int16Array(1600)` frames (`100ms` at 16kHz)
  - `public/worklets/pcm-processor.js`: static standalone `'self'` `AudioWorkletProcessor` implementing matching biquad LPF (`fc = 7500`) + continuous `fractionalPhase` + transferable `ArrayBuffer` (`1600` Int16 samples + `rmsEnergy`) and listening for `{ type: 'SET_MIC_GATE', open: boolean }`
  - `src/adapters/web/WebAudioEngine.ts`: `export class WebAudioEngine implements AudioEngineAdapter`

- [ ] **Step 1: Write failing tests for `LowPassResampler` and `WebAudioEngine`**

In `tests/core/audio/resamplerMath.test.ts` (including Review Focus #3):
- Feed consecutive 128-sample Float32 quanta of a 440Hz sine wave at `44100` Hz and `48000` Hz: assert exact continuous frame emission count matches `(totalInput * 16000) / inputRate` within 1 frame (zero drift across 128-sample quantum boundaries), decoded 16kHz fundamental matches 440Hz, and a `14000` Hz tone at `48000` Hz is attenuated strongly (`> 18dB` attenuation) relative to a `1000` Hz tone (anti-aliasing verification).
- Assert values `> 1.0` or `< -1.0` clamp safely to `[-32768, 32767]`.

In `tests/adapters/web/WebAudioEngine.test.ts`:
- Mock `AudioContext`, `AudioWorkletNode`, `navigator.mediaDevices.getUserMedia` (`window.isSecureContext`):
  - Assert `initOnUserGesture()` calls `ctx.resume()` synchronously and fails with `LL-AUD-301` when `isSecureContext === false`.
  - Assert `audioWorklet.addModule('/worklets/pcm-processor.js')` uses static path (never `blob:`/`data:`).
  - Assert `enqueuePlaybackPcm24k()` tracks `AudioBufferSourceNode` in a `Set`, applies `playbackRate.value = 0.85` when `setPlaybackRate(0.85)` was called, fires `onPlaybackDrained` only when active set empties, and `flushPlayback()` stops & disconnects all active nodes and drains in `< 50ms`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/audio/resamplerMath.test.ts tests/adapters/web/WebAudioEngine.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `resamplerMath.ts`, `public/worklets/pcm-processor.js`, and `WebAudioEngine.ts`**

Keep `public/worklets/pcm-processor.js` pure ES module JS (compatible with `AudioWorkletGlobalScope`, zero imports so Vite never bundles or rewrites it) with the exact same biquad LPF (`~7.5kHz`) + `fractionalPhase` coefficients tested in `LowPassResampler`.

- [ ] **Step 4: Run tests and verify pass**

Run: `npx vitest run tests/core/audio/resamplerMath.test.ts tests/adapters/web/WebAudioEngine.test.ts && npm run lint`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/audio/resamplerMath.ts public/worklets/pcm-processor.js src/adapters/web/WebAudioEngine.ts tests/core/audio/resamplerMath.test.ts tests/adapters/web/WebAudioEngine.test.ts
git commit -m "feat(m0): add anti-aliasing resampler, static AudioWorklet, and WebAudioEngine"
```

---

### Task 4: `protoDuration`, `selectAndTrimEvaluatorClips` & `GeminiRestClient`

**Files:**
- Create: `src/core/gemini/protoDuration.ts`, `src/core/gemini/RestClient.ts`
- Test: `tests/core/gemini/protoDuration.test.ts`, `tests/core/gemini/RestClient.test.ts`

**Interfaces:**
- Consumes: `createAppError`, `LingoAppError`, `encodePcm16kToWav`
- Produces:
  - `src/core/gemini/protoDuration.ts`:
    - `export function parseProtoDurationMs(duration: string | undefined): number` (handles `"60s"`, `"12.5s"`, `"0.250s"`, returns `0` on invalid/empty)
  - `src/core/gemini/RestClient.ts`:
    - `export const MAX_AUDIO_BASE64_BYTES = 5_500_000`
    - `export const MAX_SINGLE_CLIP_RAW_WAV_BYTES = 4_125_000`
    - `export interface DiscoveredModels { liveModels: string[]; evalModels: string[]; translateModels: string[]; recommendedLiveModel: string | null; recommendedEvalModel: string | null }`
    - `export interface TurnAudioInput { turnId: string; pcm16k: Int16Array; partId?: string }`
    - `export interface SelectedAudioClip { turnId: string; wavBase64: string; wasTrimmed: boolean }`
    - `export function selectAndTrimEvaluatorClips(turns: TurnAudioInput[]): { clips: SelectedAudioClip[]; warningCode?: 'LL-EVAL-501' }`
    - `export class GeminiRestClient` (`constructor(fetchFn?: typeof fetch)`, `discoverModels(apiKey: string, opts?: { customLiveModelId?: string }): Promise<DiscoveredModels>`, `evaluateJson<T>(params: { apiKey: string; modelId: string; promptText: string; responseSchema: Record<string, unknown>; clips?: SelectedAudioClip[]; timeoutMs?: number }): Promise<T>`)

- [ ] **Step 1: Write failing tests for `protoDuration`, `selectAndTrimEvaluatorClips`, and `GeminiRestClient`**

- `protoDuration.test.ts`: parses `"60s" -> 60000`, `"45.5s" -> 45500`, `"0.125s" -> 125`, invalid -> `0`.
- `RestClient.test.ts`:
  - `TC-01`: `discoverModels()` sends `x-goog-api-key` header and NEVER includes `?key=` in URL; paginates `nextPageToken`; filters `bidiGenerateContent` and `generateContent`.
  - `401/403` -> rejects with `LingoAppError('LL-AUTH-102')`; `429` -> rejects with `LingoAppError('LL-EVAL-503')`; `503` (after 1 retry) or `AbortError`/timeout or offline -> rejects with `LingoAppError('LL-EVAL-506')`; invalid JSON -> `LL-EVAL-502`.
  - `TC-17`: 10 clips (~4 min total) -> picks max 5 longest clips with total Base64 `<= 5_500_000`; 1 huge 140s clip (`> 5_500_000` Base64 bytes) -> splits into 3 equal start/mid/end windows totaling `4_124_956` PCM bytes + 44-byte RIFF header, sets `wasTrimmed: true` and returns `warningCode: 'LL-EVAL-501'`.

- [ ] **Step 2: Run tests to verify failure**

Run: `npx vitest run tests/core/gemini/protoDuration.test.ts tests/core/gemini/RestClient.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `protoDuration.ts` and `RestClient.ts`**

Encode Base64 in safe chunked blocks (avoid stack overflow with `String.fromCharCode(...large)` on 4MB buffers!). Ensure URL never embeds `apiKey` in `fetch()`.

- [ ] **Step 4: Run tests and verify pass**

Run: `npx vitest run tests/core/gemini/protoDuration.test.ts tests/core/gemini/RestClient.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/gemini/protoDuration.ts src/core/gemini/RestClient.ts tests/core/gemini/protoDuration.test.ts tests/core/gemini/RestClient.test.ts
git commit -m "feat(m0): add protoDuration, clip byte-budget selector, and GeminiRestClient"
```

---

### Task 5: `LiveWsClient` (`BidiGenerateContent` Protocol, Binary Decoding, Resumption & Barge-In Guard)

**Files:**
- Create: `src/core/gemini/LiveWsClient.ts`
- Test: `tests/core/gemini/LiveWsClient.test.ts`

**Interfaces:**
- Consumes: `createAppError`, `LingoAppError`, `parseProtoDurationMs`
- Produces:
  - `src/core/gemini/LiveWsClient.ts`:
    - `export interface LiveWsLike { binaryType: string; readyState: number; send(data: string): void; close(code?: number, reason?: string): void; onopen: ((ev: unknown) => void) | null; onmessage: ((ev: { data: string | ArrayBuffer | Blob }) => void) | null; onclose: ((ev: { code: number; reason?: string }) => void) | null; onerror: ((ev: unknown) => void) | null }`
    - `export type WebSocketFactory = (url: string) => LiveWsLike`
    - `export interface LiveSetupOptions { apiKey: string; modelId: string; systemInstruction: string; voiceName?: string; inputLanguageCodes?: string[]; disableAutoVad?: boolean; vadSilenceMs?: 800 | 1200 | 2500; resumptionHandle?: string; tpmLimit?: number; allowClientContent?: boolean; ephemeralToken?: string }`
    - `export type LiveClientEvent = { type: 'setup_complete' } | { type: 'audio_24k'; base64Pcm: string } | { type: 'interim_input_transcript'; text: string } | { type: 'input_transcript'; text: string } | { type: 'output_transcript'; text: string } | { type: 'interrupted' } | { type: 'turn_complete'; interactionStatus?: 'IN_PROGRESS' | 'IDLE' } | { type: 'resumption_update'; handle: string } | { type: 'go_away'; timeLeftMs: number } | { type: 'usage_update'; totalTokens: number; tpmWarning: boolean } | { type: 'closed'; code: number; reason?: string } | { type: 'error'; error: LingoAppError }`
    - `export class LiveWsClient` (`connect(opts: LiveSetupOptions): void`, `sendPcm16k(base64Pcm: string): boolean`, `sendAudioStreamEnd(): boolean`, `sendActivityStart(): boolean`, `sendActivityEnd(): boolean`, `sendClientContent(turns: Array<{ role: 'user'; parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> }>, turnComplete?: boolean, isSessionIdle?: boolean): boolean`, `disconnect(): void`, `getResumptionHandle(): string | null`, `isSetupComplete(): boolean`, `onEvent(cb: (ev: LiveClientEvent) => void): () => void`)

- [ ] **Step 1: Write failing tests for `LiveWsClient`**

In `tests/core/gemini/LiveWsClient.test.ts` (including Review Focus #1 binary frames and Review Focus #2 `interrupted -> turnComplete`):
- Mock `WebSocketFactory`:
  - `TC-05`: on `open`, sends `setup` JSON containing `contextWindowCompression: { slidingWindow: {} }`, `sessionResumption: {}`, and NEVER `proactivity`; blocks `sendPcm16k()` / `sendClientContent()` until `setupComplete` arrives; triggers `LL-LIVE-401` if `setupComplete` does not arrive within `10,000ms` (using `vi.useFakeTimers()`).
  - Binary frames (Review Focus #1): sets `ws.binaryType = 'arraybuffer'`; correctly decodes UTF-8 JSON delivered as `ArrayBuffer` AND as `Blob` in serialized order without losing events.
  - `TC-07`: `{ sessionResumptionUpdate: { resumable: true, newHandle: 'h-1' } }` stores `'h-1'`; subsequent `{ sessionResumptionUpdate: { resumable: false, newHandle: '' } }` keeps `'h-1'` intact; `{ goAway: { timeLeft: '45s' } }` emits `{ type: 'go_away', timeLeftMs: 45000 }`.
  - Barge-in guard (Review Focus #2): server sends `{ serverContent: { interrupted: true } }` followed by delayed `{ serverContent: { turnComplete: true } }` -> `interrupted` event emits, delayed `turnComplete` is swallowed cleanly (`turn_complete` NOT emitted for the interrupted turn), while the next normal turn's `turnComplete: true` emits `{ type: 'turn_complete' }`.
  - `TC-06`: `usageMetadata.totalTokenCount = 49000` (with `tpmLimit = 65000`) emits `{ type: 'usage_update', totalTokens: 49000, tpmWarning: true }`.
  - `BR-20` & `BR-30`: `sendClientContent()` returns `false` when `isSessionIdle === false` or `allowClientContent === false`.
  - WS close codes `1008` -> `LL-AUTH-102`, `1007` -> `LL-NET-204`, `1006` -> `LL-NET-202`.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/core/gemini/LiveWsClient.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement `src/core/gemini/LiveWsClient.ts`**

Make sure inbound `Blob` decoding chains through an internal promise queue so two consecutive `Blob` frames never overtake each other out-of-order.

- [ ] **Step 4: Run test and verify pass**

Run: `npx vitest run tests/core/gemini/LiveWsClient.test.ts && npm run typecheck`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/core/gemini/LiveWsClient.ts tests/core/gemini/LiveWsClient.test.ts
git commit -m "feat(m0): implement LiveWsClient with binary frame decoding, resumption, and barge-in guard"
```

---

### Task 6: Temporary `SpikeApp` Harness, Full `Gate M0-Auto` Verification & State Sync

**Files:**
- Create: `src/main.tsx`, `src/spike/SpikeApp.tsx`
- Modify: `docs/PROJECT_STATE.md` (`M0 = GATE_REVIEW`, record `Gate M0-Auto = PASSED`)
- Test: `tests/spike/SpikeApp.test.tsx`

**Interfaces:**
- Consumes: `GeminiRestClient`, `LiveWsClient`, `WebAudioEngine`, `TurnWavRecorder`, `AiTurnAudioCache`, `RingLogger`, `createAppError`
- Produces: Minimal dark-mode verification component `SpikeApp` rendering API key input (RAM only), `Discover Models` button + model dropdown/`customModelId`, `Connect & Speak (Sync AudioContext)` / `Disconnect`, `PTT Hold` / `Interrupt`, latest user Turn WAV `<audio>` playback + AI RAM replay, `Test Evaluator JSON`, and redacted diagnostic JSON preview.

- [ ] **Step 1: Write failing test for `SpikeApp` UI flow**

In `tests/spike/SpikeApp.test.tsx`:
- Render `<SpikeApp />`, verify HTTPS/secure-context indicator, enter a test key + click Discover Models (mocked `fetch`), assert URL had NO `?key=` and discovered Live/Eval models render in selectors, verify Diagnostic Preview never renders the raw test key.

- [ ] **Step 2: Run test to verify failure**

Run: `npx vitest run tests/spike/SpikeApp.test.tsx`
Expected: FAIL.

- [ ] **Step 3: Implement `src/spike/SpikeApp.tsx` and `src/main.tsx`, and update `docs/PROJECT_STATE.md`**

In `src/spike/SpikeApp.tsx`, keep CSS minimal (inline style objects or lightweight CSS, no heavy libs, CSP-safe), wire `WebAudioEngine.initOnUserGesture()` synchronously inside the Start button `onClick`, wire `TurnWavRecorder` with `{ isMicGateOpen, isAiPlaying }`, wire `AiTurnAudioCache` + `ignoreNextTurnCompleteAfterInterrupt` via `LiveWsClient`, and expose diagnostic bundle download with `RingLogger.exportDiagnosticBundle()`.
Update `docs/PROJECT_STATE.md` to mark `M0 = GATE_REVIEW` (with note: `Gate M0-Auto = PASSED`, awaiting human `Gate M0-Live` with real key/device).

- [ ] **Step 4: Run full `Gate M0-Auto` verification**

Run:
```bash
npm run typecheck && npm run lint && npx vitest run --coverage && npm run build
```
And verify static assets + bundle size (`< 180KB` gzipped):
- Check `dist/worklets/pcm-processor.js` and `dist/_headers` exist.
- Measure total `gzip -9` bytes of all `<script src>` + `<link rel="modulepreload">` assets referenced in `dist/index.html` and assert `< 184320` bytes (`180KB`).

- [ ] **Step 5: Commit**

```bash
git add src/main.tsx src/spike/SpikeApp.tsx tests/spike/SpikeApp.test.tsx docs/PROJECT_STATE.md
git commit -m "feat(m0): add SpikeApp harness, pass Gate M0-Auto, and update PROJECT_STATE"
```
