# Audio Engine & Gemini Protocol Rules

Governs WebSocket, REST, Web Audio (`AudioWorklet`), and Capacitor native audio bridges. Full reference: `DOC-04`, `SPEC-API-01`, `ADR-002`, `ADR-003`.

## 1. Gemini Live WebSocket (`v1beta` `BidiGenerateContent`)
- **Auth Endpoints**: Use `BidiGenerateContent?key=...` for personal BYOK and `BidiGenerateContentConstrained?access_token=...` for future Ephemeral Token mode.
- **Setup & Gate**: Send `setup` immediately on `ws.onopen`, wait for `setupComplete` (`SetupPending → Ready`) before sending any `realtimeInput` or `clientContent`.
- **Required Setup Fields**: Always enable `contextWindowCompression: { slidingWindow: {} }` and `sessionResumption` (`{}` for fresh sessions; `{ handle }` only when resuming). Never send `proactivity: { proactiveAudio: false }`.
- **Resumption & Binary Frame Guard**: Set `ws.binaryType = 'arraybuffer'` and decode `string | ArrayBuffer | Blob`. Update `sessionResumption` ONLY when `resumable === true && newHandle` is non-empty. Parse `goAway.timeLeft` via `parseProtoDurationMs()`.
- **Turn Drain & Barge-In Guard**: On `interrupted === true`, call `flushPlayback()` (`< 50ms`) and set `ignoreNextTurnCompleteAfterInterrupt` so a delayed `turnComplete` does not kick `UserSpeaking` back to `Listening`. Otherwise transition `AiSpeaking → Listening` only when `serverTurnComplete && !audioEngine.isPlaying()` (`+150ms`).
- **Static Images & Exam Locks**: Send TOEIC/HSKK images once via `clientContent` only when `interactionStatus === 'IDLE'` (after `setupComplete` or `turnComplete && !isPlaying()`) — NEVER via `realtimeInput.video`. Timed monologue Exam Sim modes lock `automaticActivityDetection.disabled = true` and wait for `ReadingPrompt` (`turnComplete && !isPlaying()`) before starting Prep/Speak timers.

## 2. REST API & Hybrid Multimodal Evaluator
- Send ALL REST `fetch` requests (`GET /v1beta/models?pageSize=1000`, `POST :generateContent`) with HTTP header `x-goog-api-key` — NEVER `?key=` in the URL query string.
- Evaluator audio selection MUST enforce `1 <= clips.length <= 5` and `MAX_AUDIO_BASE64_BYTES = 5_500_000` (`~125s` WAV 16kHz), trimming a single oversized clip rather than failing the batch.
- On `429` / `503` / `Timeout 30s` / offline / schema failure, degrade gracefully to Text-only Fallback (`LL-EVAL-502` / `LL-EVAL-503` / `LL-EVAL-506`) and preserve WAV blobs for later audio re-evaluation.

## 3. Web Audio (`AudioWorklet`) & Safari iOS Rules
- Initialize and call `AudioContext.resume()` **synchronously inside the Start button click handler** before awaiting WebSocket open. Listen to `ctx.onstatechange`, `document.visibilitychange`, and `track.onended`.
- Serve `AudioWorklet` as a static `'self'` script (`/worklets/pcm-processor.js` under `public/worklets/` so Vite never inlines it) so `script-src 'self'` CSP never blocks it. Do NOT use `SharedArrayBuffer`.
- Resample dynamically from `ctx.sampleRate` (`<=16k`, `44.1k`, `48k`, `96k`) to `16kHz` using a `~7.5kHz` low-pass anti-aliasing filter + continuous `fractionalPhase`, clamp `[-1, 1]`, and transfer `Int16Array(1600)` every `100ms`.
- Track playback nodes in `Set<AudioBufferSourceNode>` with `source.onended` cleanup and `try/catch` inside `flushPlayback()` (`< 50ms` Web / `< 100ms` Native).
- Never run a parallel `MediaRecorder`. Reset `Active Speaking` hangover (`300ms`) to `0` whenever `!isMicGateOpen() || isPlaying()`.
