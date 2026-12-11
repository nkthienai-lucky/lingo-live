# Đặc tả Hợp đồng Giao thức & Platform Interfaces (API & Protocol Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-API-01` |
| **Phiên bản** | `v1.6` *(UX-1.5: §2.3 hai trường tùy chọn mới đi qua backup/sync — `AppSettings.speakingJourneyByLanguage`, `SessionRecord.xpAwarded` — và luật gộp mốc hành trình; **không đổi giao thức WebSocket/REST/`/api/sync`**, không migration; trước đó `v1.5` — UX-2 lượt B + UX-3: `turnIndex?` trong phản hồi Evaluator, `AudioEngineAdapter.getOutputLevel?()`, `LingoAudioPlugin.openAppSettings()`, `CloudSyncAdapter.resetLocalState?()`, `GlobalHotkeyAdapter.onUnavailable`, tài nguyên `public/audio/exam-beep.wav`, deep link & Back (Capacitor `@capacitor/app`), trường tùy chọn `reconnectPausedSec`/`imageAltVi`/`dismissedAt`/`mastery`; **không đổi giao thức WebSocket/REST/`/api/sync`**; trước đó `v1.4` — UX-2 lượt A: `LocalDbAdapter.eraseAllData?()` (tùy chọn), `AbortSignal` cho `generateContent` của Evaluator (hủy chấm → bản nhanh từ chữ); **không đổi giao thức WebSocket/REST/`/api/sync`**; trước đó `v1.3` UX-1: trường tùy chọn mới của backup/sync (`AppSettings` ×12, `EvaluationResult.isLocalPlaceholder`); trước đó `v1.2`: WS binary decoding, `interrupted -> turnComplete` guard, exact clip trim math, D1 Sync v1.2 & full Adapter interfaces)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-11` |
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
- **Quy tắc `proactivity`**: Không gửi `proactivity: { proactiveAudio: false }` (API từ chối lỗi trên `gemini-3.8-live` / Live series).
- **Chế độ `Live Interpret` (`M3`, `FR-17`)**: Dùng `translateModelId` (`gemini-4-live-translate` primary, fallback `gemini-3.5-live-translate-preview`), thêm `translationConfig: { "targetLanguageCode": "<bcp47>", "echoTargetLanguage": true }` (`'to_target'` dùng `profile.bcp47` ↔ `'to_vi'` dùng `'vi-VN'`), **omit `inputAudioTranscription.languageCodes`** để ASR nhận song ngữ, cấu hình `contextWindowCompression` dưới `15K` (`triggerTokens: '14000'`, `slidingWindow.targetTokens: '10000'`), dùng `resetTransportCleanly()` (WS mới **không** gửi `sessionResumption.handle` và không tính vào `MAX_RECONNECT_ATTEMPTS`) khi đổi chiều hoặc auto-rollover `< 18.5K` (`>= 18_200`), và **không** gọi `sendClientContent`.

#### (b) `realtimeInput` — Gửi Audio 16kHz & Điều khiển VAD / PTT
- **Gửi khung âm thanh (mỗi 100ms = 3,200 bytes PCM 16kHz Int16 LE)**:
  `{ "realtimeInput": { "audio": { "mimeType": "audio/pcm;rate=16000", "data": "<base64_pcm_16k>" } } }`
- **Tạm dừng mic ở chế độ Hands-Free (Hybrid VAD)**:
  `{ "realtimeInput": { "audioStreamEnd": true } }`
- **Bắt đầu & Kết thúc lượt ở Push-to-Talk / Exam Sim / Shadowing / Pronunciation / Retell (`disabled: true`)**:
  `{ "realtimeInput": { "activityStart": {} } }` và `{ "realtimeInput": { "activityEnd": {} } }` (`pronunciation` và `retell` luôn khóa `disableAutoVad: true` và ép `activityStart`/`activityEnd` ngay cả khi cài đặt người dùng là `hands_free`).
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
- **Quy tắc lọc & ưu tiên Gemini 4 Primary + Older Fallback**:
  - `bidiGenerateContent` ∈ `supportedGenerationMethods` → **Live Models** (ưu tiên `gemini-4-live` / `gemini-4*` rồi fallback `3.8 > 3.5 > 2.5`) và **Translate Models** (`/translate/i`, ưu tiên `gemini-4-live-translate` rồi fallback `3.5`).
  - `generateContent` ∈ `supportedGenerationMethods` (loại `^genie-|-embedding\b|-decision\b`, hạ hạng `gemini-4-argon` đã deprecated) → **Evaluator / Helper Models** (ưu tiên `gemini-4-hydrogen` / `gemini-4-*` rồi fallback `gemini-3.6-flash` → `gemini-3.5-flash` → `gemini-2.5-flash`, kết hợp runtime fallback khi `404`/`429`/`503`).

### 2.2. Đánh giá Đa phương thức & Helper (`POST /v1beta/models/{evaluatorModelId}:generateContent`)
- **URL**: `https://generativelanguage.googleapis.com/v1beta/models/{evaluatorModelId}:generateContent`, **Timeout**: `30,000ms`.
- **Ngân sách Payload Toán học Chính xác**:
  - WAV 16kHz 16-bit mono = `32,000 bytes/s` → Base64 (+33.33%) = **`~42,667 bytes/s` (~2.56 MB/phút)**.
  - Thuật toán `selectAndTrimEvaluatorClips()`: mặc định `1 <= clips.length <= 5` (riêng chế độ `pronunciation` mở trần lên **`MAX_EVAL_CLIPS = 8`** clip, ưu tiên giữ bản thu mới nhất của từng câu mục tiêu qua `partId: "sentence-<i>"`), với trần cứng **`MAX_AUDIO_BASE64_BYTES = 5_500_000`** (~128 giây audio), để tổng payload cộng transcript + JSON schema luôn nằm an toàn dưới **`<= 6 MB`**. Nếu một clip đơn lẻ vượt `5_500_000` Base64 bytes (~`4_125_000` bytes WAV thô = `4_124_956` bytes PCM 16kHz), tự động chia làm **3 cửa sổ bằng nhau (đầu / giữa / cuối)** tổng `4_124_956` bytes (căn chẵn 2 bytes theo mẫu Int16) + 44-byte RIFF header (`LL-EVAL-501`) thay vì fail toàn batch. Ở các kỳ thi nhiều phần (`IELTS`, `HSKK`), phân tầng chọn tối thiểu 1 clip mỗi phần.
  - `generationConfig.responseMimeType`: `"application/json"` + `responseSchema` chuẩn theo `DOC-05`.
- **`turnIndex` tùy chọn (UX-3)**: `EVALUATOR_RESPONSE_SCHEMA` thêm `turnIndex: { type: 'INTEGER' }` vào item của `upgradeLadder[]` và `extractedMistakes[]`, **không** thuộc `required`; prompt thêm *Turn Index Rule* (dùng số `[n]` của dòng USER chứa câu trích, bỏ trống nếu không chắc). Client parse bằng `.nullish().catch(undefined)` nên giá trị sai bị bỏ; thiếu/không khớp → Debrief ẩn A/B (`SPEC-SCORE-01` §2.8). Tương thích ngược: bản ghi cũ không có trường.
- **Hủy bởi người dùng (UX-2 lượt A)**: client truyền `AbortSignal` xuống lời gọi `generateContent` của Evaluator. Hủy → `LL-EVAL-506` với `reason: 'aborted'` (hành động của người dùng, không phải lỗi hiển thị), **không** retry `503` và **không** rơi sang model-fallback; Debrief chấm bằng transcript (`text_fallback`) và giữ WAV (`BR-17`). Chỉ là phía client: không đổi URL, header, payload hay phản hồi.

### 2.3. Hợp đồng Cloud Sync Tùy chọn (`POST /api/sync` — `functions/api/sync.ts` + `wrangler.toml` + `migrations/`)
- **URL**: `POST /api/sync` (cùng origin `/api/sync` trên Web khớp `connect-src 'self'` CSP; hoặc `AppSettings.syncEndpointUrl` trên Capacitor/Tauri với `DEFAULT_NATIVE_ORIGINS` = `capacitor://localhost`, `https://localhost`, `tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost` được bật **mặc định** cùng `OPTIONS` preflight, trừ khi `ALLOWED_NATIVE_ORIGINS` đặt `'false'`/`'0'`), **Timeout**: `10,000ms`. Hàm xử lý thuần `handleSyncRequest(request, env)` được export để Vitest kiểm thử trực tiếp với mock D1.
- **Headers**: `Authorization: Bearer <SYNC_TOKEN>`, `Content-Type: application/json`.
- **Giới hạn Payload & Chống Lạm dụng**: Max HTTP body **`1_048_576` bytes (`413`)**, tối đa **`100` `upserts`/request**, mỗi `payloadJson <= 262_144` bytes (`400`), pull `limit <= 200` bản ghi/lần qua composite cursor `(serverUpdatedAt, entityType, entityId)`.
- **Request Body (`SyncDeltaRequest`)**: `{ cursor: string | null, limit?: number, upserts: SyncEntityEnvelope[] }` (xem schema `DOC-05`).
- **Trường tùy chọn mới của UX-1 (backup & sync)**: `AppSettings` có thêm 12 trường tùy chọn (`singleKeyShortcuts`, `transcriptFontScale`, `hapticsEnabled`, `motionPreference`, `drillTimeExtension`, `srAnnouncements`, `confirmEndSession`, `examStrictnessDefault`, `correctionLevel`, `celebrationsEnabled`, `weeklyGoalMinutes`, `onboarding`) và `EvaluationResult.isLocalPlaceholder?: true` (`DOC-05`). Các trường nằm trong schema Zod nên đi qua Backup/Import và Sync (giá trị `null` từ D1 → `undefined`). **Không đổi** `BackupExportPayload.schemaVersion` (=`1`) hay `DB_VERSION`; bản app cũ bỏ qua trường lạ khi parse, bản ghi cũ thiếu trường được đọc qua mặc định `resolveUxSettings()`.
- **Trường tùy chọn mới của `WP-3.9` (backup & sync)**: `AppSettings.uiLanguage?: 'vi' | 'en'` (ngôn ngữ giao diện, thiếu = `vi`). Parse bằng `z.string().nullish()` rồi chỉ giữ `vi`/`en` (giá trị lạ từ bản mới hơn → `undefined`, không làm hỏng bản ghi); nằm trong allow-list của `BackupCrypto` và đi cùng `settings` LWW như `theme`. **Không đổi** `schemaVersion`, `DB_VERSION`, giao thức `/api/sync` hay `functions/api/sync.ts` (settings đồng bộ nguyên bản ghi qua schema Zod, không có whitelist theo trường). Thiết bị nhận sẽ đổi ngôn ngữ giao diện theo bản ghi (`App` đối chiếu `settings.uiLanguage` với locale đang bật).
- **Trường tùy chọn mới của UX-2 lượt B & UX-3 (backup & sync)**: `SessionRecord.reconnectPausedSec?` (int `>= 0`), `ExamQuestionItem.imageAltVi?` (`1–240` ký tự, trong `ExamPack`), `MistakeEntry.dismissedAt?: number | null`, `PhrasebookEntry.mastery?: 'new' | 'practicing' | 'usable'`, `EvaluationResult.upgradeLadder[].turnIndex?`/`extractedMistakes[].turnIndex?`. Đều có trong schema Zod (Zod lược bỏ khóa lạ nên **phải** khai báo), đi qua Backup/Import và Sync; không đổi `schemaVersion` (`1`) hay version IndexedDB; bản app cũ bỏ qua trường lạ.
- **Trường tùy chọn mới của UX-1.5 (backup & sync, `BR-38`)**: `AppSettings.speakingJourneyByLanguage?: Partial<Record<LanguageCode, { cefr: CefrLevel; anchoredAt: number; source: 'placement' | 'checkpoint' | 'self' }>>` (mốc hành trình theo ngôn ngữ) và `SessionRecord.xpAwarded?: { speaking: number; completion: number; mistakes: number; rulesVersion: number }` (XP đã trao, `SPEC-SCORE-01` §2.7). Zod: `safeRecord(JourneyAnchorSchema).nullish()` (khóa prototype bị từ chối; `anchoredAt` hữu hạn `>= 0`) và `SessionXpAwardSchema.nullish()` (3 số không âm, `rulesVersion` nguyên không âm); `null` từ D1 → không có. **Không migration**, không đổi `schemaVersion`/`DB_VERSION`; `functions/api/sync.ts` lưu payload nguyên vẹn, không lọc trường mới.
  - **Luật gộp mốc** (`mergeJourneyAnchors(local, incoming)` trong `settingsSync.ts`, gọi ở **cả hai** hàm gộp `mergeMonotonicSettingsFields` và `mergeLocalSyncFields`, nên mọi đường gộp của `IndexedDbAdapter`/`CapacitorSqliteAdapter` — khôi phục backup, áp bản ghi từ xa, hòa, bản đến cũ hơn — đều đi qua): theo từng ngôn ngữ; map hoặc mục bị thiếu ở một phía **không bao giờ xóa** phía kia; mốc xác minh (`checkpoint`/`placement`) luôn thắng `self`; giữa hai mốc xác minh CEFR cao hơn thắng (không hạ cấp), cùng mức thì `checkpoint` > `placement`, cùng nguồn cùng mức giữ `anchoredAt` sớm hơn; giữa hai `self` cùng mức giữ `anchoredAt` sớm hơn, khác mức thì mốc mới hơn thắng (trùng thời điểm: mức cao hơn); mục sai dạng và khóa `FORBIDDEN_RECORD_KEYS` bị bỏ; trả bản sao mới. Phép gộp giao hoán và lũy đẳng; chỉ kết hợp khi không có hai mốc `self` cùng mức. Mốc vừa gộp từ máy khác chỉ được đẩy lại ở lần ghi settings cục bộ kế tiếp (`updatedAt` không tăng — như `studyPathProgress`).
  - **Backup** (`BackupCrypto.sanitizeSettingsForBackup`): chép mốc từng ngôn ngữ qua `setSafeOwnProperty` (chỉ `cefr`/`anchoredAt`/`source`, bỏ khóa prototype, không chia sẻ tham chiếu); bản xuất phiên chép riêng `xpAwarded`. Backup cũ nhập vào không tự sinh mốc; client cũ sau rollback chỉ mất mốc `self` (tính lại được).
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
  saveLocalSecret(slot: 'sync_token', plaintext: string): Promise<void>; // Lưu vào `vaultMeta` (Web) / Keychain-Keystore-Keyring (M3)
  getLocalSecret(slot: 'sync_token'): Promise<string | null>;
  deleteLocalSecret(slot: 'sync_token'): Promise<void>;
  getVaultRevision?(): Promise<number>; // Theo dõi thay đổi kho key cho E2EE D1 Sync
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
  importBackupSnapshot?(snapshot: {
    settings: AppSettings;
    sessions: SessionRecord[];
    mistakes: MistakeEntry[];
    phrasebook: PhrasebookEntry[];
    customScenarios: CustomScenarioRecord[];
  }): Promise<void>;
  eraseAllData?(): Promise<void>; // UX-2.A: "Xóa toàn bộ dữ liệu trên máy này" (xem ghi chú bên dưới). Tùy chọn để mock cũ vẫn biên dịch
}

export interface CloudSyncAdapter {
  syncDelta(options?: {
    passphrase?: string; // Sync Passphrase của người dùng (chỉ RAM, BR-35); thiếu => gói key đang chờ được báo qua vaultPendingPassphrase
    useSessionCookie?: boolean;
    includeApiKeys?: boolean; // tương thích cũ: bật đẩy gói key kể cả khi settings.syncIncludeApiKeys = false
    pushApiKeys?: boolean; // ghi đè quyết định đẩy gói key (false = chỉ ĐỌC gói, dùng khi nâng cấp gói cũ)
    forceVaultPush?: boolean; // mã hóa lại + đẩy gói key kể cả khi key không đổi (passphrase mới/nâng cấp); updatedAt = max(revision, now) để thắng LWW
  }): Promise<{
    pushed: number;
    pulled: number;
    lwwConflicts: number;
    vaultPendingPassphrase?: boolean;
  }>;
  /** Tắt đồng bộ key: ghi đè bản trên máy chủ bằng tombstone (deletedAt + phong bì ngẫu nhiên hợp lệ). */
  removeRemoteVault?(options?: { useSessionCookie?: boolean }): Promise<void>;
  testConnection(): Promise<{ ok: boolean; serverTime?: number }>;
  getLastStatus(): { lastSyncedAt: number | null; lastErrorCode?: string };
}
```
*(Ghi chú đồng bộ key — `ADR-005` §4.2 (2026-12-10): `encryptedKeyVault` luôn được mã hóa bằng **Sync Passphrase do người dùng đặt** (`PBKDF2` `600.000` + `AES-256-GCM`); `GET /api/auth/vault-key` là endpoint **legacy**, chỉ dùng một lần để đọc gói cũ khi nâng cấp. Tombstone của `encryptedKeyVault` mang payload là phong bì hợp lệ về cấu trúc (server vẫn xác thực `isValidEncryptedVaultEnvelope`) nhưng toàn byte ngẫu nhiên; thiết bị nhận tombstone bỏ phong bì đang chờ passphrase.)*

*(Ghi chú `eraseAllData?()` — UX-2 lượt A: xóa mọi session, WAV, lỗi, cụm từ, kịch bản tùy chỉnh, cài đặt và con trỏ đồng bộ; **không** xóa API key (do `SecureKeyStorageAdapter.deleteKey`/`deleteLocalSecret('sync_token')` làm) và không gọi mạng. Web (IndexedDB): xóa `settings, sessions, audioBlobs, mistakes, phrasebook, customScenarios` trong **một** transaction. Capacitor (SQLite): `DELETE` `7` bảng trong transaction + xóa file `.wav` + reset cache `sync_meta`. Người gọi (`appStore.eraseAllLocalData`) phải đã kiểm `SessionState ∈ {Idle, Debrief}` (`BR-31`); nếu adapter không có hàm này, `wipeLocalData` ném `erase_all_unsupported` — **sau** bước xóa key (hai adapter thật, IndexedDB và SQLite, đều có hàm).)*

*(Ghi chú triển khai `M3`: Mobile Native lưu file `.wav` qua `@capacitor/filesystem` tại `Directory.Data/audio/` với tên file sanitize từ `${sessionId}:${turnId}` và giữ metadata + `filePath` trong `@capacitor-community/sqlite`, xóa vật lý file `.wav` khi `enforceAudioFifo()`.)*

### 4.2. `LingoAudioPlugin` & `AudioEngineAdapter` (`M2+M3` Parity)
`NativeCapacitorAudioEngine` triển khai đầy đủ `AudioEngineAdapter` (bao gồm các phương thức phát M2 **`playStaticAudioUrl`**, **`playWavBytes`**, **`playPcm24kChunks`** và callback **`onPlaybackDrained`**, **`onRouteChange`**, **`onInterruption`**, **`onError`**) kèm JS shadow state (`cachedSampleRate`, `micGateOpen`, `playbackRate`, `playing`, `playbackGeneration`) để đồng bộ tức thì với bridge `LingoAudioPlugin`:
```typescript
export interface LingoAudioPlugin {
  requestAudioPermissions(): Promise<{ micGranted: boolean; bluetoothGranted: boolean }>; // Android 12+ xin thêm BLUETOOTH_CONNECT; từ chối BT vẫn cho fallback mic máy
  configureSession(options: { mode: 'voice_chat' }): Promise<void>;
  getSampleRate(): Promise<{ sampleRate: number }>;
  setPlaybackRate(options: { rate: 0.85 | 1.0 }): Promise<void>;
  startCapture(options: { sampleRate: 16000; chunkMs: 100; enableAec: boolean }): Promise<void>;
  stopCapture(): Promise<void>; // Khôi phục AudioManager.MODE_NORMAL & dừng SCO trên Android
  setMicGate(options: { open: boolean }): Promise<void>;
  enqueuePlaybackPcm(options: {
    base64Pcm: string;
    sampleRate?: 16000 | 24000;
    rate?: 0.85 | 1.0;
    generation: number;
  }): Promise<void>; // Dùng cho cả stream 24kHz & WAV 16kHz kèm >= 40ms jitter pre-roll
  playAudioAsset(options: { url: string; rate?: 0.85 | 1.0; generation: number }): Promise<void>; // HSKK /packs/audio/*.m4a trong cùng native session
  flushPlayback(): Promise<void>;
  openAppSettings?(): Promise<void>; // UX-3: Android ACTION_APPLICATION_DETAILS_SETTINGS / iOS openSettingsURLString; nút *Mở cài đặt ứng dụng* khi LL-AUD-302
  dispose(): Promise<void>;

  addListener(
    eventName: 'onPcmChunk',
    cb: (data: { pcm16kBase64: string; rmsEnergy: number }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onPlaybackDrained',
    cb: (data: { generation: number }) => void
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
- **Turn WAV ở Shared Core**: Cả Web lẫn Native đẩy luồng chunk `16kHz, 16-bit LE mono` về module `TurnWavRecorder` ở tầng Core để đóng gói WAV 16kHz thống nhất; `NativeCapacitorAudioEngine` đồng bộ `playing = false` khi nhận `onPlaybackDrained` khớp `playbackGeneration` và kích hoạt listener `AudioEngineAdapter.onPlaybackDrained`.

### 4.3. Hợp đồng bổ sung UX v2 (tùy chọn, tương thích ngược)
- **`AudioEngineAdapter.getOutputLevel?(): number | null`** (`src/core/audio/AudioEngineAdapter.ts`): RMS `0..1` của audio AI đang phát để vẽ sóng; `null` khi không có nguồn Web Audio (vd Slow Mode `0.85x` dùng HTML-audio) hoặc native chưa hỗ trợ → UI rơi về animation CSS cố định. `WebAudioEngine` đưa playback qua `AnalyserNode` tạo lười; mock cũ không có hàm vẫn biên dịch. Không đổi state machine `AiSpeaking → Listening`.
- **`onRouteChange` (web)**: `WebAudioEngine` gộp chuỗi `devicechange` trong `500 ms` thành **một** sự kiện route; `sessionStore` đẩy toast `uxMic.deviceChanged` (không kèm tên thiết bị).
- **`LocalDbAdapter.eraseAllData?()`** (`src/core/storage/ports.ts`; IndexedDB: một transaction trên `settings, sessions, audioBlobs, mistakes, phrasebook, customScenarios`; SQLite: `DELETE` 7 bảng + xóa file WAV + reset cache `sync_meta`) và **`CloudSyncAdapter.resetLocalState?()`** (xóa watermark/vault trong bộ nhớ, để đăng nhập lại không tái dùng mốc cũ).
- **`GlobalHotkeyAdapter` (Tauri)**: `TauriHotkeyAdapter` nhận `onUnavailable(shortcut)`; mặc định `notifyHotkeyUnavailable` → toast `warning`. Menu Edit/Quit/About (Rust) chưa làm.
- **Tài nguyên tĩnh `'self'`**: `public/audio/exam-beep.wav` (`880 Hz`, `150 ms`, `4,8 KB`) phát qua `playStaticAudioUrl`; **chưa** nằm trong `workbox.globPatterns` (offline lần đầu không có bíp). `public/theme-boot.js` (UX-1).
- **Điều hướng (không phải giao thức mạng)**: deep link `?screen=`, `?tab=`, `?level=&q=`, `?situation=` (`src/ui/nav/deepLinks.ts`) chỉ **chọn sẵn**, không tự `startSession` (`ADR-002`); `history.pushState({llScreen, llDepth})`/`replaceState` ở `NavHistory`; Capacitor Android đăng ký `@capacitor/app` `backButton` (chỉ build `capacitor`, `import()` động) cùng thứ tự ưu tiên: đóng dialog → hỏi xác nhận khi phiên chạy → màn trước/thoát app. Web manifest `shortcuts` *Nói ngay*, *Ôn lỗi*.
- **Plugin native mới (`import()` động, chỉ build `capacitor`)**: `@capacitor/app@^7.1.2`, `@capacitor/haptics@^7.0.5`, `@capacitor-community/keep-awake@^7.1.0`; web/Tauri dùng `navigator.wakeLock` và `navigator.vibrate`.
