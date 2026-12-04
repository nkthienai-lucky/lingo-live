# Đặc tả Hợp đồng Giao thức & Platform Interfaces (API & Protocol Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-API-01` |
| **Phiên bản** | `v1.2` *(Bổ sung WS binary decoding, `interrupted -> turnComplete` guard, exact clip trim math, D1 Sync v1.2 & full Adapter interfaces)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [error-codes-and-logging-spec.md](error-codes-and-logging-spec.md) · [ADR-002](../adr/ADR-002-audio-engine-and-turn-wav.md) · [ADR-005](../adr/ADR-005-optional-cloud-sync-d1.md) |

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
Client thiết lập `ws.binaryType = 'arraybuffer'`, giải mã mọi frame (`string | ArrayBuffer | Blob` qua `TextDecoder` / `Blob.text()` theo thứ tự nhận tuần tự) rồi duyệt tất cả các phần trong mỗi sự kiện JSON:
- `setupComplete`: Mở cổng chuyển `SetupPending → Ready`.
- `serverContent.modelTurn.parts[]`: Với mỗi part có `inlineData.mimeType` bắt đầu bằng `audio/pcm` → giải mã Base64 và đẩy vào `enqueuePlaybackPcm24k()`.
- `serverContent.interimInputTranscription.text` & `serverContent.inputTranscription.text`: Cập nhật lời thoại người dùng (tạm thời → chính thức).
- `serverContent.outputTranscription.text`: Cập nhật lời thoại AI.
- `serverContent.interrupted === true`: Gọi tức thì `flushPlayback()` (`< 50ms` Web / `< 100ms` Native) và bật cờ `ignoreNextTurnCompleteAfterInterrupt = true` (vì server Gemini Live thường gửi tiếp `turnComplete: true` sau `interrupted`).
- `serverContent.turnComplete === true` & `serverContent.interactionStatus` (`'IN_PROGRESS' | 'IDLE'`): Nếu `ignoreNextTurnCompleteAfterInterrupt` đang bật thì tiêu thụ/reset cờ mà không ép đổi state từ `UserSpeaking`; ngược lại gắn `serverTurnComplete = true` và **chỉ** chuyển `AiSpeaking → Listening` (cũng như mở lại cổng ghi Turn WAV nếu Hands-Free) khi `serverTurnComplete && !audioEngine.isPlaying()` (qua `onPlaybackDrained` + guard `150ms` chống vang loa).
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
  - Thuật toán `selectAndTrimEvaluatorClips()`: `1 <= clips.length <= 5` với trần cứng **`MAX_AUDIO_BASE64_BYTES = 5_500_000`** (~128 giây audio), để tổng payload cộng transcript + JSON schema luôn nằm an toàn dưới **`<= 6 MB`**. Nếu một clip đơn lẻ vượt `5_500_000` Base64 bytes (~`4_125_000` bytes WAV thô = `4_124_956` bytes PCM 16kHz), tự động chia làm **3 cửa sổ bằng nhau (đầu / giữa / cuối)** tổng `4_124_956` bytes (căn chẵn 2 bytes theo mẫu Int16) + 44-byte RIFF header (`LL-EVAL-501`) thay vì fail toàn batch. Ở các kỳ thi nhiều phần (`IELTS`, `HSKK`), phân tầng chọn tối thiểu 1 clip mỗi phần.
  - `generationConfig.responseMimeType`: `"application/json"` + `responseSchema` chuẩn theo `DOC-05`.

### 2.3. Hợp đồng Cloud Sync Tùy chọn (`POST /api/sync` — `functions/api/sync.ts` + `wrangler.toml` + `migrations/`)
- **URL**: `POST /api/sync` (cùng origin `/api/sync` trên Web khớp `connect-src 'self'` CSP; hoặc `AppSettings.syncEndpointUrl` trên Capacitor/Tauri với `CORS` allowlist `capacitor://localhost`, `https://localhost`, `tauri://localhost` + `OPTIONS` preflight khi bật `ALLOWED_NATIVE_ORIGINS`), **Timeout**: `10,000ms`. Hàm xử lý thuần `handleSyncRequest(request, env)` được export để Vitest kiểm thử trực tiếp với mock D1.
- **Headers**: `Authorization: Bearer <SYNC_TOKEN>`, `Content-Type: application/json`.
- **Giới hạn Payload & Chống Lạm dụng**: Max HTTP body **`1_048_576` bytes (`413`)**, tối đa **`100` `upserts`/request**, mỗi `payloadJson <= 262_144` bytes (`400`), pull `limit <= 200` bản ghi/lần qua composite cursor `(serverUpdatedAt, entityType, entityId)`.
- **Request Body (`SyncDeltaRequest`)**: `{ cursor: string | null, limit?: number, upserts: SyncEntityEnvelope[] }` (xem schema `DOC-05`).
- **Response (`200 OK`, `SyncDeltaResponse`)**: `{ serverTime: number, changes: SyncEntityEnvelope[], conflicts: [...], appliedCount: number, nextCursor: string | null, hasMore: boolean }`.
- **Xử lý lỗi (`LL-SYNC-801..805`)**: `401` → `LL-SYNC-801`; `503 SYNC_NOT_CONFIGURED` / `500` / Timeout `10s` / Network → `LL-SYNC-802` (`DEGRADED`, giữ 100% Local-First); LWW merge conflicts → `LL-SYNC-803` (`INFO`); sai Sync Passphrase giải mã `encryptedKeyVault` → `LL-SYNC-804`; payload sai định dạng / `400` / `413` → `LL-SYNC-805`.
- **Bảo mật Fail-Closed**: Nếu `!env.SYNC_TOKEN?.trim()` trả `503 SYNC_NOT_CONFIGURED`; xác thực token bằng cách băm `SHA-256` cả hai chuỗi thành `32 bytes` rồi gọi `crypto.subtle.timingSafeEqual`; từ chối `400` mọi `entityType` ngoài allowlist, mọi payload chứa `data:audio/` / nhị phân WAV, chuỗi API key thô `AIza[0-9A-Za-z\-_]{20,}` hoặc `AQ\.[0-9A-Za-z\-_.]{20,}`, hoặc `encryptedKeyVault` sai schema `PBKDF2-AES-GCM`.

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

### 4.1. `SecureKeyStorageAdapter`, `LocalDbAdapter` & `CloudSyncAdapter` (Hợp đồng Core)
```typescript
export interface SecureKeyStorageAdapter {
  saveKey(profile: ApiKeyProfile): Promise<void>; // Web bọc WebCrypto AES-GCM; Native chỉ lưu metadata vào SQLite & raw key vào Keychain/Keystore
  getActiveKey(): Promise<{ profile: ApiKeyProfile; rawApiKey: string } | null>;
  listKeys(): Promise<ApiKeyProfile[]>;
  setActiveKey(id: string): Promise<void>;
  deleteKey(id: string): Promise<void>;
  exportRawKeys(): Promise<Array<ApiKeyProfile & { rawApiKey: string }>>; // Dùng khi Backup/Sync có Passphrase E2EE
  importRawKeys(items: Array<ApiKeyProfile & { rawApiKey: string }>): Promise<void>;
  saveLocalSecret(slot: 'sync_token', plaintext: string): Promise<void>; // Lưu vào `vaultMeta` (Web) / Keychain-Keystore (M3)
  getLocalSecret(slot: 'sync_token'): Promise<string | null>;
  deleteLocalSecret(slot: 'sync_token'): Promise<void>;
}

export interface LocalDbAdapter {
  open(): Promise<{ mode: 'normal' | 'versionless_fallback' }>; // Xử lý pre-upgrade snapshot & VersionError (`LL-DB-601/607`)
  getSettings(): Promise<AppSettings>;
  saveSettings(next: AppSettings): Promise<void>;
  saveSessionWithAudio(session: SessionRecord, wavBlobs: TurnAudioBlob[]): Promise<{ evictedCount: number; freedBytes: number }>;
  listSessions(limit?: number): Promise<SessionRecord[]>;
  getAudioBlob(blobId: string): Promise<TurnAudioBlob | null>;
  enforceAudioFifo(): Promise<{ evictedCount: number; freedBytes: number }>;
  listMistakes(language?: LanguageCode): Promise<MistakeEntry[]>;
  upsertMistakes(entries: MistakeEntry[]): Promise<void>;
  listPhrasebook(language?: LanguageCode): Promise<PhrasebookEntry[]>;
  savePhrase(entry: PhrasebookEntry): Promise<void>;
  listCustomScenarios(): Promise<CustomScenarioRecord[]>;
  saveCustomScenario(record: CustomScenarioRecord): Promise<void>;
  getChangesSince(sinceUpdatedAt: number): Promise<SyncEntityEnvelope[]>;
  applySyncBatch(envelopes: SyncEntityEnvelope[]): Promise<{ appliedCount: number; lwwConflicts: number }>;
}

export interface CloudSyncAdapter {
  syncDelta(options?: { passphrase?: string }): Promise<{ pushed: number; pulled: number; lwwConflicts: number }>;
  testConnection(): Promise<{ ok: boolean; serverTime?: number }>;
  getLastStatus(): { lastSyncedAt: number | null; lastErrorCode?: string };
}
```
*(Ghi chú triển khai `M3`: Mobile Native lưu file `.wav` qua `@capacitor/filesystem` tại `Directory.Data/audio/` và chỉ giữ metadata + `filePath` trong `@capacitor-community/sqlite`.)*

### 4.2. `LingoAudioPlugin` (Capacitor Swift / Kotlin — Đồng bộ 100% với `AudioEngineAdapter`)
```typescript
export interface LingoAudioPlugin {
  requestAudioPermissions(): Promise<{ micGranted: boolean; bluetoothGranted: boolean }>; // Android 12+ xin thêm BLUETOOTH_CONNECT
  configureSession(options: { mode: 'voice_chat' }): Promise<void>;
  getSampleRate(): Promise<{ sampleRate: number }>;
  setPlaybackRate(options: { rate: 0.85 | 1.0 }): Promise<void>;
  startCapture(options: { sampleRate: 16000; chunkMs: 100; enableAec: boolean }): Promise<void>;
  stopCapture(): Promise<void>;
  setMicGate(options: { open: boolean }): Promise<void>;
  enqueuePlaybackPcm24k(options: { base64Pcm: string }): Promise<void>; // Kèm >= 40ms jitter pre-roll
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
