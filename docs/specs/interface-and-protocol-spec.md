# Đặc tả Hợp đồng Giao thức & Platform Interfaces (API & Protocol Spec)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-API-01` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) · [05-data-models-and-prompts.md](../05-data-models-and-prompts.md) · [ADR-002](../adr/ADR-002-audio-engine-and-turn-wav.md) |

---

## 1. Hợp đồng WebSocket Gemini Live (`v1beta` `BidiGenerateContent`)

### 1.1. Endpoint Kết nối
```text
wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key={API_KEY}
```

### 1.2. Tin nhắn Client → Server (Outbound Wire Contracts)

#### (a) `setup` (Bắt buộc là gói tin đầu tiên ngay sau `ws.onopen`)
```json
{
  "setup": {
    "model": "models/<liveModelId>",
    "generationConfig": {
      "responseModalities": ["AUDIO"],
      "speechConfig": {
        "voiceConfig": {
          "prebuiltVoiceConfig": { "voiceName": "Aoede" }
        }
      }
    },
    "systemInstruction": {
      "parts": [{ "text": "<Compiled System Prompt>" }]
    },
    "inputAudioTranscription": {},
    "outputAudioTranscription": {},
    "realtimeInputConfig": {
      "automaticActivityDetection": {
        "disabled": false,
        "silenceDurationMs": 1500
      }
    },
    "contextWindowCompression": {
      "slidingWindow": {}
    },
    "sessionResumption": {
      "handle": "<optional_handle_when_resuming>"
    }
  }
}
```

#### (b) `realtimeInput` — Gửi Audio 16kHz & Điều khiển VAD / PTT
- **Gửi khung âm thanh (mỗi 100ms = 3,200 bytes PCM 16kHz Int16 LE)**:
```json
{
  "realtimeInput": {
    "audio": {
      "mimeType": "audio/pcm;rate=16000",
      "data": "<base64_pcm_16k>"
    }
  }
}
```
- **Tạm dừng mic ở chế độ Hands-Free (Hybrid VAD)**:
```json
{ "realtimeInput": { "audioStreamEnd": true } }
```
- **Bắt đầu & Kết thúc lượt ở chế độ Push-to-Talk hoặc Exam Sim (`disabled: true`)**:
```json
{ "realtimeInput": { "activityStart": {} } }
```
```json
{ "realtimeInput": { "activityEnd": {} } }
```
> **Cấm**: Không dùng key `media` (đã deprecated) và không gửi ảnh đề thi qua `realtimeInput.video`.

#### (c) `clientContent` — Gửi Ảnh Đề thi Tĩnh & Lệnh Nhắc
```json
{
  "clientContent": {
    "turns": [
      {
        "role": "user",
        "parts": [
          { "inlineData": { "mimeType": "image/webp", "data": "<base64_image>" } },
          { "text": "Here is the TOEIC picture prompt for Question 3." }
        ]
      }
    ],
    "turnComplete": false
  }
}
```

### 1.3. Tin nhắn Server → Client (Inbound Wire Contracts)
Client bắt buộc phải duyệt **tất cả các trường** trong mỗi sự kiện JSON nhận về (vì một gói tin có thể chứa đồng thời `modelTurn` audio và `outputTranscription`):
- `setupComplete`: Đánh dấu phiên chuyển sang trạng thái `Ready`.
- `serverContent.modelTurn.parts[]`: Lọc các part có `inlineData.mimeType` bắt đầu bằng `audio/pcm` → giải mã Base64 và đẩy vào `enqueuePlaybackPcm24k()`.
- `serverContent.inputTranscription.text`: Cập nhật lời thoại của người dùng (lưu ý: ở Live API có thể về từng cụm incremental).
- `serverContent.outputTranscription.text`: Cập nhật lời thoại của AI.
- `serverContent.interrupted === true`: Gọi tức thì `flushPlayback()` để ngắt audio AI.
- `serverContent.turnComplete === true`: Đưa trạng thái từ `AiSpeaking` về `Listening`.
- `sessionResumptionUpdate.newHandle`: Lưu ngay handle mới nhất để dùng khi reconnect.
- `goAway`: Server cảnh báo sắp đóng kết nối (thường kèm `timeLeft`) → kích hoạt reconnect chủ động qua `sessionResumption`.

---

## 2. Hợp đồng REST API (`v1beta`)

### 2.1. Khám phá Model (`GET /v1beta/models`)
- **URL**: `https://generativelanguage.googleapis.com/v1beta/models?key={API_KEY}&pageSize=100`
- **Timeout**: `8,000ms`
- **Quy tắc lọc**:
  - `bidiGenerateContent` ∈ `model.supportedGenerationMethods` → Danh sách **Live / Translate Models**.
  - `generateContent` ∈ `model.supportedGenerationMethods` → Danh sách **Evaluator / Helper Models**.

### 2.2. Đánh giá Đa phương thức & Helper (`POST /v1beta/models/{evaluatorModelId}:generateContent`)
- **URL**: `https://generativelanguage.googleapis.com/v1beta/models/{evaluatorModelId}:generateContent?key={API_KEY}`
- **Timeout**: `30,000ms`
- **Ràng buộc Payload**:
  - Tổng số clip WAV đính kèm: `1 <= clips.length <= 5`.
  - Tổng kích thước Base64 audio + prompt: **`<= 6 MB`**.
  - `generationConfig.responseMimeType`: `"application/json"`.
  - `generationConfig.responseSchema`: Khớp chính xác schema tại [05-data-models-and-prompts.md](../05-data-models-and-prompts.md).

---

## 3. Ma trận Xử lý Lỗi Mạng & Giao thức (Error Handling Matrix)

| Mã lỗi / WebSocket Close | Ý nghĩa | Hành động tự động của Hệ thống | Thông báo / Nút cho User |
| :--- | :--- | :--- | :--- |
| **WS `1000`** | Đóng phiên chủ động bình thường | Giải phóng `AudioEngine`, chuyển `Evaluating` nếu có lượt nói. | — |
| **WS `1006` / Mất mạng** | Đứt kết nối đột ngột | Thử reconnect tối đa `3 lần` (backoff `500ms → 1500ms → 3000ms`) kèm `sessionResumption.handle`. | Badge *"Đang nối lại kết nối..."*; hết 3 lần → giữ transcript/WAV chuyển Debrief. |
| **WS `1008` / HTTP `401/403`** | API key sai, hết hạn hoặc chưa bật quyền | Dừng reconnect ngay; đánh dấu `lastError` cho key hiện tại. | *"Key không hợp lệ hoặc bị từ chối"* + nút **[Đổi Key dự phòng]**. |
| **WS/HTTP `404` / `400`** | Model ID không tồn tại trên tài khoản hoặc sai payload | Không retry mù quáng với cùng model. | *"Model `<id>` không khả dụng trên key này"* + mở nhanh danh sách chọn model. |
| **HTTP `429` / `RESOURCE_EXHAUSTED`** | Chạm giới hạn RPM/RPD/TPM | Live: giữ nguyên transcript/WAV đã thu. Evaluator: **tự động chuyển sang Text-only Fallback Debrief**. | *"Chạm giới hạn Free Tier — đã chấm tạm bằng transcript"* + nút **[Đổi Key / Chấm lại Audio]**. |
| **HTTP `503` / Timeout `30s`** | Quá tải tạm thời phía Google hoặc mạng chậm | Retry 1 lần sau `1.5s`; nếu vẫn lỗi → chuyển Text-only Fallback. | Tương tự `429`. |

---

## 4. Hợp đồng Native Plugin cho Capacitor (`LingoAudioPlugin` — Giai đoạn M3)

Để bản Mobile App Android/iOS hoán đổi liền mạch với `WebAudioEngine` mà **không sửa một dòng code nào ở Core hoặc UI**, plugin Capacitor triển khai chính xác các phương thức và sự kiện tương đương `AudioEngineAdapter`:

```typescript
export interface LingoAudioPlugin {
  requestMicPermission(): Promise<{ granted: boolean }>;
  startCapture(options: { sampleRate: 16000; chunkMs: 100; enableAec: boolean }): Promise<void>;
  stopCapture(): Promise<void>;
  setMicGate(options: { open: boolean }): Promise<void>;
  enqueuePlaybackPcm24k(options: { base64Pcm: string }): Promise<void>;
  flushPlayback(): Promise<void>;

  // Events phát từ Native (Swift / Kotlin) về JS Bridge
  addListener(
    eventName: 'onPcmChunk',
    cb: (data: { pcm16kBase64: string; rmsEnergy: number }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onAudioRouteChanged',
    cb: (data: { route: 'speaker' | 'earpiece' | 'bluetooth' | 'wired' }) => void
  ): Promise<PluginListenerHandle>;

  addListener(
    eventName: 'onAudioInterruption',
    cb: (data: { type: 'began' | 'ended'; reason: 'phone_call' | 'system' }) => void
  ): Promise<PluginListenerHandle>;
}
```

### Bảo đảm Tương đương giữa Web và Native (Parity Guarantees)
1. Cả `WebAudioEngine` lẫn `NativeCapacitorAudioEngine` đều phát ra chunk PCM **16,000 Hz, 16-bit signed little-endian mono** mỗi **~100ms** (`3,200 bytes`).
2. Việc đóng gói WAV 16kHz theo lượt (`Turn-Segmented WAV`) dùng cùng 1 hàm `pcmChunksToWavBlob()` bằng TypeScript thuần ở tầng Core, nhận dữ liệu từ `onPcmChunk` — đảm bảo hành vi `Self-Playback` và gửi Evaluator giống hệt nhau trên Web, Android và iOS.
3. Trên iOS, khi nhận `onAudioInterruption (type: 'began')` (có cuộc gọi đến), app tự động tạm dừng mic và gửi `audioStreamEnd`.
