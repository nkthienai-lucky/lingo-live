# Phase 0 / M0 — Foundational Scaffold & Production Core Spike Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P0-M0` |
| **Phiên bản** | `v1.1` *(Chuyển từ throwaway spike sang Foundational Core + tách `Gate M0-Auto` / `Gate M0-Live`)* |
| **Trạng thái** | `Approved — Đã chốt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [PROJECT_STATE.md](../../PROJECT_STATE.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [error-codes-and-logging-spec.md](../../specs/error-codes-and-logging-spec.md) · [07-roadmap-and-risk-register.md](../../07-roadmap-and-risk-register.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

**M0 (2–3 ngày)** là **Foundational Scaffold + Production Core Spike** trên nhánh `feat/m0-foundational-core`: xây dựng bộ khung dự án chính thức (`Vite 6 + React 19 + TS strict + Vitest`) cùng các module lõi bền vững (`AppError`, `DiagnosticsScrubber`, `AudioEngineAdapter`, `TurnWavRecorder`, `WebAudioEngine`, `RestClient`, `LiveWsClient`) để **`M1` kế thừa trực tiếp 100% không viết lại**; chỉ giữ màn hình test tạm `src/spike/SpikeApp.tsx` để kiểm chứng 4 giả định rủi ro cao nhất với API key & thiết bị thật:

### In-Scope (Phải xây dựng & kiểm chứng)
1. **Scaffold Chuẩn M1 & Bảo mật (`SPEC-ERR-01`, `SPEC-OPS-01`)**:
   - Thiết lập `package.json` (`vite@6`, `react@19`, `typescript`, `vitest`, `zod`, `eslint`, `prettier`), `tsconfig.json` (`strict: true`), `vite.config.ts`, `vitest.config.ts`, `public/_headers` (CSP `script-src 'self'`, `media-src 'self' blob:`, `connect-src 'self' https://generativelanguage.googleapis.com wss://generativelanguage.googleapis.com` + `no-cache` cho `index.html`/`sw.js`).
   - Triển khai `AppError` (50 mã `LL-*`), `scrubSecrets()`, và `RingLogger` (50 sự kiện trong RAM).
2. **Model Discovery & REST Evaluator (`BR-01`, `BR-03`, `BR-16`, `BR-17`)**:
   - `GeminiRestClient`: `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` qua header `x-goog-api-key` (cấm `?key=` trên URL), lọc `bidiGenerateContent` & `generateContent`, hỗ trợ `customModelId`.
   - `evaluateAudio()`: đóng gói `selectAndTrimEvaluatorClips()` (`<= 5_500_000` bytes Base64, max 5 clips, trim 3 cửa sổ nếu 1 clip đơn vượt ngưỡng), timeout `30s`, `responseMimeType: "application/json"`, map lỗi `429`/`503`/offline → `LL-EVAL-502/503/506`.
3. **Vòng đời WebSocket `BidiGenerateContent` (`SPEC-API-01`)**:
   - `LiveWsClient` (nhận `WebSocketFactory` để unit test không phụ thuộc browser global): thiết lập `ws.binaryType = 'arraybuffer'`, giải mã khung tin `string | ArrayBuffer | Blob`, gửi `setup` (`responseModalities: ["AUDIO"]`, `contextWindowCompression.slidingWindow`, `sessionResumption`), **chặn gửi audio/clientContent tới khi nhận `setupComplete`**.
   - Xác minh `sessionResumptionUpdate` (`resumable === true && newHandle`), `goAway.timeLeft` (`parseProtoDurationMs()`), `usageMetadata.totalTokenCount` TPM guard, `interrupted: true` kèm guard `interrupted -> turnComplete`, và `allowClientContent` / `IDLE` image guard.
4. **Pipeline Âm thanh Web & Core (`WebAudioEngine` + `TurnWavRecorder` + `AiTurnAudioCache`)**:
   - Khởi tạo & gọi `AudioContext.resume()` **đồng bộ trong click handler** (Safari iOS Autoplay).
   - File tĩnh `public/worklets/pcm-processor.js` (`~7.5kHz` low-pass anti-aliasing + `fractionalPhase` liên tục → `Int16Array(1600)` 16kHz mỗi 100ms).
   - `WebAudioEngine`: hàng đợi phát 24kHz `Set<AudioBufferSourceNode>` hỗ trợ `setPlaybackRate(0.85 | 1.0)` + `getSampleRate()` + flush `< 50ms` khi `interrupted: true`.
   - `TurnWavRecorder` (Core): ghi clip WAV 16kHz (`44-byte` RIFF) chỉ khi `isMicGateOpen() && !isPlaying()`, giới hạn `180s/turn` (`LL-AUD-308`). `AiTurnAudioCache` giữ âm thanh lượt AI gần nhất (`<= 120s` RAM).
5. **Màn hình Test Tạm (`src/spike/SpikeApp.tsx`)**:
   - Nhập key thật AI Studio tạm trên RAM để test `GET /models`, nối/ngắt/barge-in WS Live, phát lại turn WAV qua `<audio>`, gọi REST Evaluator JSON và xem Diagnostic JSON đã scrub.

### Out-of-Scope (Đẩy sang M1+)
- Chưa làm IndexedDB 8 stores, WebCrypto Key Vault, Cloudflare D1 Sync (`functions/api/sync.ts`), Tailwind UI 5 màn hình, `ScenarioPack`/`ExamPack`, `Mistake Bank`, hay CJK phonetics. Các module lõi dưới `src/core/` và `src/adapters/web/` **được giữ lại trực tiếp cho `M1`**; chỉ xóa `src/spike/SpikeApp.tsx` khi `M1` thay bằng UI chính thức.

---

## 2. Cấu trúc Thư mục Nền tảng M0 (Giữ tiếp cho M1)

```text
lingo-live/
├── index.html
├── package.json
├── tsconfig.json
├── vite.config.ts
├── vitest.config.ts
├── eslint.config.js
├── .prettierrc
├── public/
│   ├── _headers                           # CSP & Cache-Control chuẩn SPEC-OPS-01
│   └── worklets/
│       └── pcm-processor.js               # Static 'self' AudioWorklet (~7.5kHz LPF + fractionalPhase)
├── src/
│   ├── main.tsx
│   ├── adapters/web/
│   │   └── WebAudioEngine.ts              # Thực thi AudioEngineAdapter (Safari iOS sync resume + Set queue)
│   ├── core/
│   │   ├── audio/
│   │   │   ├── AudioEngineAdapter.ts
│   │   │   ├── AiTurnAudioCache.ts
│   │   │   ├── TurnWavRecorder.ts
│   │   │   ├── resamplerMath.ts
│   │   │   └── wavEncoder.ts
│   │   ├── errors/
│   │   │   └── AppError.ts
│   │   ├── gemini/
│   │   │   ├── LiveWsClient.ts
│   │   │   ├── RestClient.ts
│   │   │   └── protoDuration.ts
│   │   └── storage/
│   │       └── DiagnosticsScrubber.ts
│   └── spike/
│       └── SpikeApp.tsx                   # Temporary verification harness (bị thay bởi src/ui/ ở M1)
└── tests/                                 # Vitest unit/contract tests (>= 80% coverage trên src/core/*)
```
- **Quy tắc phụ thuộc bắt buộc**: `src/spike/` → `src/core/` → `src/adapters/`; `src/core/` tuyệt đối không import `AudioContext`, `window`, hay `document` trực tiếp.

---

## 3. Tiêu chí Nghiệm thu (`Gate M0` Split: Auto CI + Live Device)

### `Gate M0-Auto` (Headless CI — Không cần API key thật)
- [ ] `npm run typecheck`, `npm run lint`, và `npx vitest run --coverage` pass 100%, đạt **coverage `>= 80%` trên `src/core/*`**.
- [ ] Unit/contract tests với mock WS & `fetch` xác minh: `TC-01` (header `x-goog-api-key`), `TC-05` (`setupComplete` gate + `slidingWindow`), `TC-07` (`resumable === true && newHandle` + `parseProtoDurationMs`), `TC-11` (`interrupted -> turnComplete` guard & `< 50ms` flush), `TC-13`/`TC-14` (`44.1kHz`/`48kHz` resampler + WAV 44-byte + không thu lúc AI nói + `180s` cap `LL-AUD-308`), `TC-17` (`selectAndTrimEvaluatorClips`), binary WS `ArrayBuffer`/`Blob` decoding, và `scrubSecrets()`.
- [ ] `npm run build` thành công: `dist/worklets/pcm-processor.js` và `dist/_headers` tồn tại dạng file tĩnh độc lập (không bị inline `data:`/`blob:`) và initial JS bundle **`< 180KB gzipped`**.

### `Gate M0-Live` (Human Real-Key & Real-Device Sign-Off)
- [ ] Xác nhận `liveModelId` và `evaluatorModelId` hoạt động thật trên API key AI Studio của user (ghi vào `docs/PROJECT_STATE.md`).
- [ ] Nói & nghe 2 chiều ổn định trên **Chrome Desktop** (tai nghe & loa ngoài) và **Safari iOS** (iPhone qua HTTPS), không bị Autoplay block hay lỗi CSP worklet.
- [ ] Nghe lại clip WAV 16kHz vừa nói sạch tiếng AI (`0%` echo), nhận JSON hợp lệ từ REST Evaluator, ghi latency thực tế và cập nhật `M0 = COMPLETED` trong `docs/PROJECT_STATE.md`.

---

## 4. Bàn giao sang Phase 1 (`M1`)
Sau khi pass `Gate M0-Auto` (và `Gate M0-Live` khi test key thật), giữ nguyên toàn bộ `src/core/` và `src/adapters/web/WebAudioEngine.ts`, mở rộng thêm Vault, IndexedDB 8 stores, D1 Sync, `src/ui/` và `public/packs/` theo plan của `SPEC-P1-M1`.
