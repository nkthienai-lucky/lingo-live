# Đặc tả Hợp đồng Giao thức & Platform Interfaces (API & Protocol Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-API-01` |
| **Phiên bản** | `v1.1` *(Đã vá sau Kiểm toán Kiến trúc & Giao thức `AUDIT-01`)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [ADR-002](../adr/ADR-002-audio-engine-and-turn-wav.md) |

---

## 1. Hợp đồng WebSocket Gemini Live (`v1beta` `BidiGenerateContent`)

### 1.1. Endpoint Kết nối theo Cơ chế Xác thực
- **BYOK (API Key cá nhân)**:
  ```text
  wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={API_KEY}
  ```
- **Tương lai mở rộng SaaS (Ephemeral Token qua Cloudflare Worker)**:
  ```text
  wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token={EPHEMERAL_TOKEN}
  ```
*(Lưu ý bảo mật: Mọi log/diagnostic handler trên client **bắt buộc** scrub chuỗi `([?&](?:key|access_token)=)[^&\s"']+` trước khi lưu hoặc hiển thị.)*

### 1.2. Tin nhắn Client → Server (Outbound Wire Contracts)

#### (a) `setup` (Bắt buộc là gói tin đầu tiên ngay sau `ws.onopen`)
Client phải chờ server trả về `setupComplete` (trạng thái `SetupPending → Ready`) trước khi gửi bất kỳ `realtimeInput` hay `clientContent` nào.

```json
{
  "setup": {
    "model": "models/<liveModelId>",
    "generationConfig": {
      "responseModalities": ["AUDIO"],
      "speechConfig": {
        "voiceConfig": {
          "prebuiltVoiceConfig": { "voiceName": "<from AppSettings.voiceByLanguage>" }
        }
      }
    },
    "systemInstruction": {
      "parts": [{ "text": "<Compiled System Prompt>" }]
    },
    "inputAudioTranscription": {
      "languageCodes": ["<targetBcp47_or_omit_for_A0>"]
    },
    "outputAudioTranscription": {},
    "realtimeInputConfig": {
      "automaticActivityDetection": {
        "disabled": false,
        "silenceDurationMs": 1200
      }
    },
    "contextWindowCompression": {
      "slidingWindow": {}
    },
    "sessionResumption": {}
  }
}
```
- **Quy tắc `sessionResumption`**: Khi khởi tạo phiên mới, gửi `{}` (hoặc omit `handle`). Chỉ gửi `{ "handle": "<savedHandle>" }` khi thực sự đang nối lại từ handle hợp lệ.
- **Quy tắc `proactivity`**: Không gửi `proactivity: { proactiveAudio: false }` (API từ chối lỗi trên `gemini-3.8-live`).
- **Chế độ `Live Interpret` (`M3`)**: Thêm `translationConfig: { "targetLanguageCode": "<bcp47>", "echoTargetLanguage": true }` vào `generationConfig` và **không** gọi `sendClientContent` trong phiên dịch.

#### (b) `realtimeInput` — Gửi Audio 16kHz & Điều khiển VAD / PTT
- **Gửi khung âm thanh (mỗi 100ms = 3,200 bytes PCM 16kHz Int16 LE)**:
  `{ "realtimeInput": { "audio": { "mimeType": "audio/pcm;rate=16000", "data": "<base64_pcm_16k>" } } }`
- **Tạm dừng mic ở chế độ Hands-Free (Hybrid VAD)**:
  `{ "realtimeInput": { "audioStreamEnd": true } }`
- **Bắt đầu & Kết thúc lượt ở Push-to-Talk / Exam Sim / Shadowing (`disabled: true`)**:
  `{ "realtimeInput": { "activityStart": {} } }` và `{ "realtimeInput": { "activityEnd": {} } }`
> **Cấm**: Không dùng key `media` (deprecated) và không gửi ảnh đề thi qua `realtimeInput.video`.

#### (c) `clientContent` — Gửi Ảnh Đề thi Tĩnh & Lệnh Nhắc
- **Ràng buộc thứ tự**: Ảnh đề thi (`TOEIC Q3–Q4`, `HSKK`) chỉ được gửi **khi phiên đang ở trạng thái rảnh (`SetupPending` đã qua `setupComplete` hoặc sau `turnComplete && !isPlaying()`)**, không gửi giữa lúc AI đang phát âm để tránh ngắt lượt đọc hướng dẫn.

```json
{
  "clientContent": {
    "turns": [
      {
        "role": "user",
        "parts": [
          { "inlineData": { "mimeType": "image/webp", "data": "<base64_image>" } },
          { "text": "Here is the picture prompt for Question 3." }
        ]
      }
    ],
    "turnComplete": false
  }
}
```

### 1.3. Tin nhắn Server → Client (Inbound Wire Contracts)
Client duyệt tất cả các phần trong mỗi sự kiện JSON:
- `setupComplete`: Mở cổng chuyển `SetupPending → Ready`.
- `serverContent.modelTurn.parts[]`: Với mỗi part có `inlineData.mimeType` bắt đầu bằng `audio/pcm` → giải mã Base64 và đẩy vào `enqueuePlaybackPcm24k()`.
- `serverContent.interimInputTranscription.text` & `serverContent.inputTranscription.text`: Cập nhật lời thoại người dùng (tạm thời → chính thức).
- `serverContent.outputTranscription.text`: Cập nhật lời thoại AI.
- `serverContent.interrupted === true`: Gọi tức thì `flushPlayback()` (`< 50ms` Web / `< 100ms` Native).
- `serverContent.turnComplete === true` & `serverContent.interactionStatus` (`'IN_PROGRESS' | 'IDLE'`): Gắn cờ `serverTurnComplete = true`. **Chỉ** chuyển UI sang `Listening` (và mở lại cổng ghi Turn WAV nếu Hands-Free) khi `serverTurnComplete && !audioEngine.isPlaying()` (qua `onPlaybackDrained` + guard `150ms` chống vang loa).
- `sessionResumptionUpdate`: **Chỉ cập nhật** khi `update.resumable === true && update.newHandle` (không ghi đè bằng chuỗi rỗng khi `resumable === false`).
- `goAway`: Parse `timeLeft` từ chuỗi Protobuf Duration (vd `"60s"` → `60_000ms` bằng `parseProtoDurationMs()`) và chủ động mở kết nối mới với `sessionResumption.handle` trước khi hết hạn.
- `usageMetadata.totalTokenCount`: Đồng bộ lại bộ đếm `TPM Guard` theo số liệu thực từ server thay vì chỉ ước lượng.

---

## 2. Hợp đồng REST API (`v1beta` — Bắt buộc dùng Header `x-goog-api-key`)

> **Bảo mật URL**: Toàn bộ REST `fetch()` **cấm** truyền `?key=` trên URL query string; bắt buộc dùng HTTP header `x-goog-api-key: ${apiKey}` để không lộ key vào log trình duyệt/proxy.

### 2.1. Khám phá Model (`GET /v1beta/models`)
- **URL**: `https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` (duyệt tiếp `nextPageToken` nếu còn), **Timeout**: `8,000ms`.
- **Quy tắc lọc**:
  - `bidiGenerateContent` ∈ `supportedGenerationMethods` → **Live / Translate Models**.
  - `generateContent` ∈ `supportedGenerationMethods` kết hợp ưu tiên họ `gemini-*-flash` / `gemini-*-pro` (có hỗ trợ audio input) → **Evaluator / Helper Models**.

### 2.2. Đánh giá Đa phương thức & Helper (`POST /v1beta/models/{evaluatorModelId}:generateContent`)
- **URL**: `https://generativelanguage.googleapis.com/v1beta/models/{evaluatorModelId}:generateContent`, **Timeout**: `30,000ms`.
- **Ngân sách Payload Toán học Chính xác**:
  - WAV 16kHz 16-bit mono = `32,000 bytes/s` → Base64 (+33.33%) = **`~42,667 bytes/s` (~2.56 MB/phút)**.
  - Thuật toán chọn clip: `1 <= clips.length <= 5` với trần cứng **`MAX_AUDIO_BASE64_BYTES = 5_500_000`** (~128 giây audio), để tổng payload cộng transcript + JSON schema luôn nằm an toàn dưới **`<= 6 MB`**. Nếu một clip đơn lẻ vượt `5.5 MB` (vd bài nói kéo dài > 130s), tự động cắt giữ cửa sổ đầu/giữa/cuối trong ngân sách `5.5 MB` thay vì fail toàn batch.
  - `generationConfig.responseMimeType`: `"application/json"` + `responseSchema` chuẩn theo `DOC-05`.

### 2.3. Hợp đồng Cloud Sync Tùy chọn (`POST /api/sync` — Cloudflare Pages Function + D1)
- **URL**: `POST /api/sync` (same-origin, khớp sẵn `connect-src 'self'` CSP), **Timeout**: `10,000ms`.
- **Headers**: `Authorization: Bearer <SYNC_TOKEN>`, `Content-Type: application/json`.
- **Request Body (`SyncDeltaRequest`)**: `{ sinceUpdatedAt: number, upserts: SyncEntityEnvelope[] }` (xem chi tiết schema tại `DOC-05`).
- **Response (`200 OK`, `SyncDeltaResponse`)**: `{ serverTime: number, changes: SyncEntityEnvelope[], appliedCount: number }`.
- **Xử lý lỗi**: `401 Unauthorized` → `LL-SYNC-801` (dừng auto-sync, yêu cầu nhập lại token); `500/Network/Timeout` → `LL-SYNC-802` (`DEGRADED`, tiếp tục Local-First không mất dữ liệu).
- **Bảo mật**: Server xác thực `Authorization` bằng `crypto.subtle.timingSafeEqual` (so sánh hằng thời gian trên HMAC/digest) và từ chối mọi payload chứa trường nhị phân audio.

---

## 3. Ma trận Xử lý Lỗi Mạng & Giao thức (Error Handling Matrix)

| Mã lỗi / WS Close | Ý nghĩa | Hành động tự động của Hệ thống | Thông báo / Nút cho User |
| :--- | :--- | :--- | :--- |
| **WS `1000`** | Đóng phiên chủ động bình thường | Giải phóng `AudioEngine`, chuyển `Evaluating` nếu có lượt nói. | — |
| **WS `1006` / Mất mạng** | Đứt kết nối đột ngột | Thử reconnect tối đa `3 lần` (`500ms → 1500ms → 3000ms`) kèm `sessionResumption.handle` hợp lệ. | Badge *"Đang nối lại kết nối..."*; hết 3 lần → giữ transcript/WAV chuyển Debrief. |
| **WS `1008` / HTTP `401/403`** | API key sai, hết hạn hoặc chưa bật quyền | Dừng reconnect ngay; đánh dấu `lastError` cho key hiện tại. | *"Key không hợp lệ hoặc bị từ chối"* + nút **[Đổi Key dự phòng]**. |
| **WS/HTTP `404` / `400`** | Model ID không tồn tại hoặc không hỗ trợ audio | Không retry mù quáng với cùng model. | *"Model `<id>` không khả dụng trên key này"* + mở chọn model. |
| **HTTP `429` / `RESOURCE_EXHAUSTED`** | Chạm giới hạn RPM/RPD/TPM | Live: giữ transcript/WAV. Evaluator: **chuyển Text-only Fallback Debrief**. | *"Chạm giới hạn Free Tier — chấm tạm bằng transcript"* + **[Đổi Key / Chấm lại Audio]**. |
| **HTTP `503` / Timeout `30s`** | Quá tải tạm thời hoặc mạng chậm | Retry 1 lần sau `1.5s`; nếu vẫn lỗi → Text-only Fallback. | Tương tự `429`. |

---

## 4. Hợp đồng Platform Adapters & Native Capacitor Plugin (`LingoAudioPlugin`)

### 4.1. `SecureKeyStorageAdapter` & `LocalDbAdapter` (Tóm tắt Interface Core)
- `SecureKeyStorageAdapter`: `saveKey(profile)`, `getActiveKey()`, `listKeys()`, `setActiveKey(id)`, `deleteKey(id)` — trên Web dùng `WebCrypto` AES-GCM (key bọc trong IndexedDB + tùy chọn passphrase/PIN); trên Mobile Native dùng **iOS Keychain / Android Keystore** (không bao giờ lưu raw `apiKey` vào `IndexedDB`).
- `LocalDbAdapter`: CRUD bất đồng bộ cho `settings`, `sessions`, `audioBlobs` (kèm giao dịch FIFO `50MB / 15 phiên`), `mistakes`, `phrasebook`, `customScenarios` — Web dùng `IndexedDB` (`idb`), Native Mobile `M3` dùng `@capacitor-community/sqlite`.

### 4.2. `LingoAudioPlugin` (Capacitor Swift / Kotlin — Đồng bộ 100% với `AudioEngineAdapter`)
```typescript
export interface LingoAudioPlugin {
  requestMicPermission(): Promise<{ granted: boolean }>;
  configureSession(options: { mode: 'voice_chat' }): Promise<void>;
  startCapture(options: { sampleRate: 16000; chunkMs: 100; enableAec: boolean }): Promise<void>;
  stopCapture(): Promise<void>;
  setMicGate(options: { open: boolean }): Promise<void>;
  enqueuePlaybackPcm24k(options: { base64Pcm: string }): Promise<void>;
  flushPlayback(): Promise<void>;
  dispose(): Promise<void>;

  addListener(
    eventName: 'onPcmChunk',
    cb: (data: { pcm16kBase64: string; rmsEnergy: number }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onPlaybackStateChanged',
    cb: (data: { isPlaying: boolean }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onAudioRouteChanged',
    cb: (data: { route: 'speaker' | 'earpiece' | 'bluetooth' | 'wired' }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onAudioInterruption',
    cb: (data: { type: 'began' | 'ended'; reason: 'phone_call' | 'system' }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onAudioError',
    cb: (data: { code: string; message: string }) => void
  ): Promise<PluginListenerHandle>;
}
```
- **Turn WAV ở Shared Core**: Cả Web lẫn Native đẩy luồng chunk `16kHz, 16-bit LE mono` về module `TurnWavRecorder` ở tầng Core để đóng gói WAV 16kHz thống nhất; `NativeCapacitorAudioEngine` đồng bộ biến `isPlaying` cục bộ thông qua sự kiện `onPlaybackStateChanged`.
