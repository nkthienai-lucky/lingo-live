# 04 — Kiến trúc Hệ thống & Lõi Âm thanh Thời gian thực (Audio Engine)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-04` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) · [ADR-002](adr/ADR-002-audio-engine-and-turn-wav.md) · [ADR-003](adr/ADR-003-hybrid-multimodal-evaluation.md) |

Tài liệu này mô tả chi tiết kiến trúc phần mềm **Shared Core + Platform Adapters**, cho phép **100% logic nghiệp vụ, giao thức Gemini Live, quản lý dữ liệu và UI** chạy chung trên **Web/PWA**, **Mobile App (Android/iOS)** và **Desktop (Tauri)** mà vẫn giữ độ trễ âm thanh tối thiểu và dung lượng cực nhẹ.

---

## 1. Sơ đồ Kiến trúc Shared Core & Platform Adapters

```mermaid
flowchart TB
    subgraph UI["UI Layer (React 19 + Tailwind v4 + Zustand)"]
        Screens["Setup | Warmup | LiveStage | ExamSim | Debrief | Library"]
    end

    subgraph Core["Shared TypeScript Core (100% Platform-Agnostic)"]
        SM["Session State Machine & Exam Timer"]
        WS["Gemini Live WS Client (BidiGenerateContent)"]
        TPM["TPM Guard & Session Resumption"]
        REST["Sidecar REST Client (Discovery + Evaluator + Helper)"]
        Lang["Language Profiles + CJK Helpers (pinyin-pro / Hangul JS)"]
    end

    subgraph Adapters["Platform Adapter Interfaces"]
        AudioIf["AudioEngineAdapter"]
        KeyIf["SecureKeyStorageAdapter"]
        DbIf["LocalDbAdapter"]
    end

    subgraph WebImpl["Web / PWA Implementation"]
        WA["WebAudioEngine (AudioWorklet 16k/24k + Turn WAV)"]
        WKey["IndexedDB / WebCrypto"]
        WDb["IndexedDB (idb / Dexie)"]
    end

    subgraph NativeImpl["Capacitor Mobile / Tauri Desktop"]
        NA["NativeAudioPlugin (AVAudioSession / AudioRecord + Hardware AEC)"]
        NKey["iOS Keychain / Android Keystore"]
        NDb["IndexedDB / SQLite Native"]
    end

    UI --> Core
    Core --> Adapters
    AudioIf --> WA
    AudioIf --> NA
    KeyIf --> WKey
    KeyIf --> NKey
    DbIf --> WDb
    DbIf --> NDb
```

---

## 2. Giao diện Lõi Âm thanh (`AudioEngineAdapter`)

Để tránh code UI hoặc logic Gemini phụ thuộc trực tiếp vào quirk của iOS Safari hay Android Bluetooth, mọi nền tảng triển khai chung một interface chuẩn:

```typescript
export interface AudioCaptureChunk {
  pcm16kBase64: string;   // Raw PCM 16kHz, 16-bit LE, mono (~100ms = 3,200 bytes)
  rmsEnergy: number;      // Dùng vẽ sóng âm UI + đo Active Speaking Time
}

export interface AudioEngineAdapter {
  /** BẮT BUỘC gọi đồng bộ bên trong click handler nút "Bắt đầu" (quy tắc Autoplay iOS) */
  initOnUserGesture(): Promise<void>;

  /** Bắt đầu thu micro và đẩy frame 16kHz qua callback */
  startCapture(onChunk: (chunk: AudioCaptureChunk) => void): Promise<void>;
  stopCapture(): Promise<void>;

  /** Đóng/mở cổng thu mic phía client (Hybrid VAD & khóa echo khi AI đang nói) */
  setMicGate(open: boolean): void;

  /** Bắt đầu & kết thúc một lượt nói để đóng gói WAV 16kHz sạch cho Self-Playback */
  beginTurnRecording(turnId: string): void;
  finishTurnRecording(): Promise<Blob | null>; // Trả về WAV 16kHz mono

  /** Phát luồng PCM 24kHz nhận từ Gemini Live và xóa queue tức thì khi barge-in */
  enqueuePlaybackPcm24k(base64Pcm: string): void;
  flushPlayback(): void;
  isPlaying(): boolean;

  dispose(): Promise<void>;
}
```

### 2.1. Triển khai Web / PWA (`WebAudioEngine`)
1. **Khởi tạo AudioContext đồng bộ**:
   - Trong `onClick` của nút *Bắt đầu nói*, tạo (hoặc tái sử dụng) `new AudioContext({ sampleRate: 48000 })` (hoặc default thiết bị) và gọi `await ctx.resume()` **trước khi** mở WebSocket. Nếu gọi sau `await ws.open`, iOS Safari sẽ chặn tiếng.
2. **Capture & Resample qua `AudioWorkletNode`**:
   - Xin quyền micro với `{ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }`.
   - `AudioWorkletProcessor` nhận buffer `Float32Array` (thường 128 samples ở 48kHz hoặc 44.1kHz), thực hiện linear/polyphase downsampling xuống **16,000 Hz**, convert sang `Int16Array` (little-endian), gom mỗi **1,600 samples (100ms = 3,200 bytes)** để gửi lên WebSocket.
3. **Turn-Segmented WAV Capture (Bỏ `MediaRecorder` song song)**:
   - Ngay bên trong `WebAudioEngine`, một ring buffer phụ chỉ copy các frame `Int16Array` khi `micGate === true` và `!isPlaying()`.
   - Khi kết thúc lượt nói (`finishTurnRecording`), thêm 44-byte WAV RIFF header (`16kHz, 16-bit, mono`) → cho ra `Blob("audio/wav")` dung lượng ~32KB/giây (~1.9MB cho 1 phút nói **liên tục thực tế**).
   - **Lợi ích quyết định**: Không dính tiếng AI từ loa ngoài, không chứa khoảng lặng vô ích, không bị lỗi codec WebM vs MP4 của `MediaRecorder` trên iOS Safari, tua `Self-Playback` chính xác tuyệt đối từng câu.
4. **24kHz Playback Queue & Instant Barge-In**:
   - Decode Base64 → `Int16Array` → `Float32Array` → `AudioBuffer(1, len, 24000)`.
   - Lập lịch nối tiếp bằng `nextPlayTime = Math.max(ctx.currentTime, nextPlayTime)` trên các `AudioBufferSourceNode` và lưu vào mảng `activeSources[]`.
   - Khi nhận `serverContent.interrupted === true`, gọi `flushPlayback()` lặp qua `activeSources[]`, gọi `source.stop()`, ngắt kết nối và reset `nextPlayTime = 0` trong **< 50ms**.

### 2.2. Triển khai Native Mobile (`NativeCapacitorAudioEngine` — Giai đoạn M3)
- Trên WebView của Android/iOS, tai nghe Bluetooth hay bị ép sang profile chất lượng thấp hoặc lệch echo cancellation. Plugin Capacitor mỏng viết bằng Swift/Kotlin triển khai cùng `AudioEngineAdapter`:
  - **iOS (Swift)**: Cấu hình `AVAudioSession.sharedInstance().setCategory(.playAndRecord, mode: .voiceChat, options: [.allowBluetooth, .defaultToSpeaker])` — tận dụng **hardware AEC** và Bluetooth HFP của iOS.
  - **Android (Kotlin)**: `AudioRecord` (`VOICE_COMMUNICATION`) gắn `AcousticEchoCanceler` phần cứng + `AudioTrack` (`STREAM_VOICE_CALL` / `USAGE_VOICE_COMMUNICATION`).

---

## 3. Giao thức Gemini Live WebSocket (`BidiGenerateContent`)

### 3.1. Endpoint & Gói `setup` chuẩn hóa
- **URL**: `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=${apiKey}`
- **Setup JSON mẫu (gửi ngay khi `ws.onopen`)**:

```json
{
  "setup": {
    "model": "models/gemini-3.8-live",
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
      "handle": "<optional_previous_handle>"
    }
  }
}
```

> **Ghi chú tương thích Model ID**: Trường `model` được điền từ kết quả `GET /v1beta/models` hoặc giá trị người dùng nhập tay (vd `models/gemini-4-live` hoặc `models/gemini-3.8-live`).

### 3.2. Ba cơ chế điều khiển Micro theo Chế độ

| Chế độ | `automaticActivityDetection.disabled` | Cách gửi dữ liệu lên WebSocket |
| :--- | :--- | :--- |
| **Hands-Free** | `false` (`silenceDurationMs`: `1200ms` hoặc `2500ms` cho A0) | Stream `realtimeInput.audio` liên tục khi mic mở; khi user bấm Tạm dừng mic, gửi `{ "realtimeInput": { "audioStreamEnd": true } }`. |
| **Push-to-Talk (PTT)** | `true` | Khi nhấn giữ `Space`/Mic: gửi `{ "realtimeInput": { "activityStart": {} } }`, stream `audio` chunks; khi thả tay: gửi `{ "realtimeInput": { "activityEnd": {} } }`. |
| **Exam Sim (TOEIC/IELTS/HSKK)** | `true` (Khóa cứng) | Khi đồng hồ chuẩn bị kết thúc → bắt đầu nói: Client gửi `activityStart`; khi đồng hồ đếm ngược về `0` → gửi `activityEnd`. Ngăn tuyệt đối AI cắt lời khi thí sinh nghĩ 3 giây. |

### 3.3. Gửi Ảnh đề thi & Lệnh điều khiển giữa buổi (`sendClientContent`)
- **Ảnh đề TOEIC Q3–Q4 / HSKK**: Gửi 1 lần duy nhất dạng ảnh tĩnh (`inlineData` JPEG/WebP) qua `clientContent` (`turnComplete: false` hoặc kèm câu dẫn bài), **không** stream qua `realtimeInput.video` để tránh kích hoạt giới hạn 2 phút của phiên audio+video.
- **Nút "Nói lại chậm hơn" (`R`)**: Gửi `clientContent` với `role: "user"` và `turnComplete: true`: `"Please repeat your last sentence more slowly, using simpler words for my level."`
- **Nút nhắc khi `proactive_audio` im lặng (> 4.5s)**: Hiện nút 1 chạm gửi `clientContent` nhẹ (`"I have finished speaking, please respond briefly."`) để đánh thức lượt trả lời.

### 3.4. TPM Guard & Session Resumption (`goAway`)
- **Bộ đếm TPM Guard**:
  - Mỗi giây audio gửi đi hoặc nhận về cộng ước lượng `~25 tokens` (~1.500 tokens/phút audio), cộng thêm số token ước lượng từ ký tự transcript (`chars / 4` cho EN, `chars * 1.5` cho CJK).
  - Hiển thị thanh trượt `% / 65K TPM` (hoặc `% / 20K TPM` khi dùng Translate model ở Giai đoạn M3).
  - Khi bật `contextWindowCompression: { slidingWindow: {} }`, server tự nén ngữ cảnh dài để không ngắt đột ngột ở phút 15.
- **Xử lý `goAway` & `sessionResumptionUpdate`**:
  - Mỗi khi server trả về `sessionResumptionUpdate.newHandle`, lưu ngay vào state bộ nhớ phiên.
  - Khi nhận `goAway` (server báo sắp reset kết nối ~10 phút) hoặc WebSocket đóng bất thường (`code !== 1000`), client mở WebSocket mới kèm `sessionResumption: { handle }` và replay bộ đệm âm thanh nếu cần — người dùng chỉ thấy trạng thái chớp nhẹ < 1.5s.

---

## 4. Multi-Key Vault & Dynamic Model Discovery

1. Khi người dùng thêm API key mới:
   - Gọi `GET https://generativelanguage.googleapis.com/v1beta/models?key={API_KEY}`.
   - Lọc nhóm **Live Models**: các model có `supportedGenerationMethods` chứa `"bidiGenerateContent"`.
   - Lọc nhóm **Evaluator / Helper Models**: các model có `"generateContent"` (ưu tiên nhóm `flash` mới nhất hỗ trợ audio input + structured JSON).
   - Luôn cho phép người dùng **nhập tay `customModelId`** nếu Google mở tên model mới chưa kịp cập nhật trong preset UI.
2. **Quick Key Switching**: Lưu nhiều key (vd `Personal Key 1`, `Backup Key 2`). Nếu một phiên gặp lỗi `429` hoặc `403/400`, UI hiện ngay nút **"Đổi sang Key dự phòng & Thử lại"** không làm mất buổi học hiện tại.

---

## 5. Pipeline Đánh giá Lai Đa phương thức (Hybrid Multimodal Evaluator)

```text
Kết thúc buổi (End Session)
  ├── Chọn tối đa 3–5 Turn WAV clips tiêu biểu (dài nhất / nhiều nội dung nhất, tổng < ~2–3 phút)
  ├── Gom Full Transcript + Target Band + Language Rubric + Exam Task Metadata
  │
  ▼
Gọi REST `generateContent` (Evaluator Model, `responseMimeType: "application/json"`)
  ├── Thành công ──> Debrief Card đầy đủ (Phát âm thật từ Audio + 4 Sub-scores + Upgrade Ladder + Mistake Bank)
  └── Lỗi `429` / Offline / Chưa cấu hình ──> Fallback Text-only Debrief + giữ WAV clips để bấm "Chấm Audio lại" sau
```

- **Tại sao chỉ chọn 3–5 clip tiêu biểu?** Audio gửi qua REST `generateContent` tiêu tốn ~32 tokens/giây (~1.920 tokens/phút). Chọn lọc 3–5 lượt nói thực chất nhất giữ payload nhẹ, tốc độ chấm nhanh (3–6s) và bảo vệ hạn mức Free Tier của model `generateContent` không bị `429`.
