# 04 — Kiến trúc Hệ thống & Lõi Âm thanh Thời gian thực (Audio Engine)

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `DOC-04` |
| **Phiên bản** | `v1.2` *(Bổ sung `setPlaybackRate`, `getSampleRate`, `AiTurnAudioCache` & tách Capacitor/Tauri)* |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [interface-and-protocol-spec.md](specs/interface-and-protocol-spec.md) · [ADR-002](adr/ADR-002-audio-engine-and-turn-wav.md) · [ADR-003](adr/ADR-003-hybrid-multimodal-evaluation.md) · [ADR-005](adr/ADR-005-optional-cloud-sync-d1.md) |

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
        WA["WebAudioEngine (AudioWorklet 16k/24k)"]
        WKey["IndexedDB / WebCrypto"]
        WDb["IndexedDB (idb)"]
    end

    subgraph CloudSync["Optional Cloud Sync (ADR-005 — Zero Audio)"]
        SyncFn["Cloudflare Pages Function (/api/sync) -> D1 SQLite"]
    end

    subgraph NativeMobile["Capacitor Mobile (Android / iOS — M3)"]
        NA["LingoAudioPlugin (AVAudioSession / AudioRecord + Hardware AEC)"]
        NKey["iOS Keychain / Android Keystore"]
        NDb["SQLite Native (@capacitor-community/sqlite) + Filesystem WAV"]
    end

    subgraph DesktopTauri["Tauri v2 Desktop (Tùy chọn M3)"]
        TA["WebAudioEngine + GlobalHotkeyAdapter (Tap-to-Toggle PTT)"]
        TKey["tauri-plugin-keyring"]
        TDb["IndexedDB (idb)"]
    end

    UI --> Core
    Core --> Adapters
    AudioIf --> WA
    AudioIf --> NA
    AudioIf --> TA
    KeyIf --> WKey
    KeyIf --> NKey
    KeyIf --> TKey
    DbIf --> WDb
    DbIf --> NDb
    DbIf --> TDb
    WDb -. "Delta JSON Sync" .-> SyncFn
    NDb -. "Delta JSON Sync" .-> SyncFn
    TDb -. "Delta JSON Sync" .-> SyncFn
```
*(Ghi chú: Luồng Live Audio WebSocket và REST Evaluator luôn nối **trực tiếp từ thiết bị → Google Gemini API**, không đi qua Cloudflare Functions để giữ độ trễ thấp nhất — xem [ADR-005](adr/ADR-005-optional-cloud-sync-d1.md).)*

---

## 2. Giao diện Lõi Âm thanh (`AudioEngineAdapter`)

Để tránh code UI hoặc logic Gemini phụ thuộc trực tiếp vào quirk của iOS Safari hay Android Bluetooth, mọi nền tảng triển khai chung một interface chuẩn:

```typescript
import type { AppError } from '../errors/AppError';

export interface AudioCaptureChunk {
  pcm16kBase64: string;   // Raw PCM 16kHz, 16-bit LE, mono (~100ms = 3,200 bytes)
  pcm16k?: Int16Array;    // Optional Int16Array trực tiếp trên Web để TurnWavRecorder tránh decode Base64 thừa
  rmsEnergy: number;      // Dùng vẽ sóng âm UI + đo Active Speaking Time
}

export interface AudioEngineAdapter {
  requestPermission(): Promise<boolean>;
  /** BẮT BUỘC gọi đồng bộ bên trong click handler nút "Bắt đầu" (quy tắc Autoplay iOS) */
  initOnUserGesture(): Promise<void>;

  /** Bắt đầu thu micro và đẩy frame 16kHz qua callback */
  startCapture(onChunk: (chunk: AudioCaptureChunk) => void): Promise<void>;
  stopCapture(): Promise<void>;

  /** Đóng/mở cổng thu mic phía client (Hybrid VAD & khóa echo khi AI đang nói) */
  setMicGate(open: boolean): void;
  isMicGateOpen(): boolean;
  getSampleRate(): number;

  /** Phát luồng PCM 24kHz nhận từ Gemini Live, clip tĩnh M2 (.m4a/.wav), Slow Mode 0.85x/1.0x & xóa queue khi barge-in */
  setPlaybackRate(rate: 0.85 | 1.0): void;
  enqueuePlaybackPcm24k(base64Pcm: string): void;
  playStaticAudioUrl(url: string, opts?: { rate?: 0.85 | 1.0 }): Promise<void>;
  playWavBytes(wavBytes: Uint8Array, opts?: { rate?: 0.85 | 1.0 }): Promise<void>;
  playPcm24kChunks(chunks: string[], opts?: { rate?: 0.85 | 1.0 }): Promise<void>;
  flushPlayback(): void;
  isPlaying(): boolean;

  /** Đăng ký sự kiện vòng đời cho Core (`TurnWavRecorder` + Session State Machine) */
  onPlaybackDrained(cb: () => void): () => void;
  onInterruption(cb: (type: 'began' | 'ended') => void): () => void;
  onRouteChange(cb: (route: 'speaker' | 'earpiece' | 'bluetooth' | 'wired') => void): () => void;
  onError(cb: (err: AppError) => void): () => void;

  dispose(): Promise<void>;
}
```
*(Ghi chú kiến trúc: `TurnWavRecorder` và `AiTurnAudioCache` — giữ tối đa 120s âm thanh 24kHz của lượt AI gần nhất trong RAM để phát lại `TC-15` hoặc Shadowing A/B `TC-35` — đều nằm tại **Shared Core**, bảo đảm hành vi giống hệt nhau trên Web, Native Capacitor và Tauri.)*

### 2.1. Triển khai Web / PWA (`WebAudioEngine`)
1. **Khởi tạo AudioContext đồng bộ & Phục hồi vòng đời iOS**:
   - Trong `onClick` của nút *Bắt đầu nói*, tạo (hoặc tái sử dụng) `new AudioContext()` (đọc động `ctx.sampleRate` thực tế của thiết bị: 44.1kHz, 48kHz, hoặc 16kHz Bluetooth) và gọi `await ctx.resume()` **trước khi** mở WebSocket.
   - Lắng nghe `ctx.onstatechange`, `document.visibilitychange` và `mediaStreamTrack.onended` để xử lý khi iOS Safari tạm ngưng audio hoặc đổi tai nghe Bluetooth giữa buổi.
2. **Capture & Anti-Aliasing Resample qua `AudioWorkletNode`**:
   - Xuất Worklet thành file tĩnh trên origin (`/worklets/pcm-processor.js`, không inline `blob:`/`data:` để tuân thủ `script-src 'self'` CSP).
   - Xin quyền micro với `{ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }`.
   - `AudioWorkletProcessor` áp dụng bộ lọc thông thấp **Biquad/FIR (~7.5kHz anti-aliasing)** trước khi giảm mẫu từ `ctx.sampleRate` bất kỳ xuống **16,000 Hz** (giữ `fractionalPhase` liên tục qua các quantum 128 samples; clamp `[-1, 1]`), ghi vào `Int16Array(1600)` cấp phát sẵn và gửi qua `Transferable ArrayBuffer` mỗi `100ms` (`3,200 bytes`).
3. **Turn-Segmented WAV Capture tại Core (`TurnWavRecorder`, bỏ `MediaRecorder` song song)**:
   - Trên main thread Core, `TurnWavRecorder` chỉ gom các chunk `Int16Array` của lượt nói hiện tại khi `isMicGateOpen() === true && !isPlaying()` (giới hạn an toàn tối đa 180s/turn để tránh phình RAM).
   - Khi kết thúc lượt nói, thêm 44-byte WAV RIFF header (`16kHz, 16-bit, mono`) → `Blob("audio/wav")` (`32KB/giây`). Không dùng ring buffer ghi đè đầu câu, không dính tiếng AI, không lệch timestamp trên iOS Safari.
4. **24kHz Playback Queue & Instant Barge-In**:
   - Decode Base64 → `Int16Array` → `Float32Array` → `AudioBuffer(1, len, 24000)`.
   - Dùng `Set<AudioBufferSourceNode>` `activeSources`, gắn `source.onended` tự xóa node đã phát xong (khi `activeSources.size === 0` thì gọi `onPlaybackDrained()`). Thêm jitter buffer `+0.02s` khi bắt đầu lượt phát mới.
   - Khi `interrupted === true`, `flushPlayback()` lặp `activeSources` với `try { source.stop(); source.disconnect(); } catch {}`, xóa set và reset `nextPlayTime = 0` trong **< 50ms** (Web) / **< 100ms** (Native).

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
          "prebuiltVoiceConfig": { "voiceName": "<from AppSettings.voiceByLanguage>" }
        }
      }
    },
    "systemInstruction": {
      "parts": [{ "text": "<Compiled System Prompt>" }]
    },
    "inputAudioTranscription": { "languageCodes": ["<targetBcp47_or_omit_A0>"] },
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

> **Ghi chú tương thích Model ID**: Trường `model` lấy từ `GET /v1beta/models` hoặc ô nhập tay `customModelId` (`models/gemini-4-live`, `models/gemini-3.8-live`). Client **bắt buộc chờ `setupComplete`** trước khi gửi `realtimeInput` hay `clientContent`.

### 3.2. Ba cơ chế điều khiển Micro theo Chế độ

| Chế độ | `automaticActivityDetection.disabled` | Cách gửi dữ liệu lên WebSocket |
| :--- | :--- | :--- |
| **Hands-Free** | `false` (`silenceDurationMs`: `800 / 1200ms` hoặc `2500ms` cho A0) | Stream `realtimeInput.audio` khi mic mở; bấm Tạm dừng gửi `{ "realtimeInput": { "audioStreamEnd": true } }`. |
| **Push-to-Talk (PTT)** | `true` | Khi nhấn giữ `Space`/Mic: gửi `{ "realtimeInput": { "activityStart": {} } }`, stream `audio`; thả tay: gửi `{ "realtimeInput": { "activityEnd": {} } }`. |
| **Exam Sim (TOEIC/IELTS/HSKK)** | `true` (Khóa cứng) | Chỉ bắt đầu đồng hồ sau khi AI đọc xong đề (`ReadingPrompt → turnComplete && !isPlaying()`). Prep kết thúc → gửi `activityStart`; Speak về `0` → gửi `activityEnd`. |

### 3.3. Gửi Ảnh đề thi & Lệnh điều khiển giữa buổi (`sendClientContent`)
- **Ảnh đề TOEIC Q3–Q4 / HSKK**: Chỉ gửi khi phiên ở trạng thái `IDLE` (`setupComplete` xong hoặc `turnComplete && !isPlaying()`), gửi 1 lần dạng ảnh tĩnh (`inlineData` WebP/JPEG) qua `clientContent` (`turnComplete: false`), **không** stream `realtimeInput.video` (tránh giới hạn 2 phút audio+video).
- **Nút "Nói lại chậm hơn" (`R`)**: Trước hết cho phép **nghe lại clip AI vừa phát từ cache bộ nhớ local** (0 token); nếu cần đọc chậm/đơn giản hơn mới gửi `clientContent` (`role: "user"`, `turnComplete: true`).
- **Nút nhắc khi `proactive_audio` im lặng (> 4.5s)**: Hiện nút 1 chạm gửi `clientContent` nhẹ đánh thức lượt trả lời.

### 3.4. TPM Guard & Session Resumption (`goAway`)
- **Bộ đếm TPM Guard**:
  - Đồng bộ theo `usageMetadata.totalTokenCount` từ server kết hợp ước lượng realtime (`~25 tokens/giây audio` + text).
  - Hiển thị thanh trượt `% / 65K TPM` (hoặc `% / 20K TPM` cho Translate model ở M3), cảnh báo vàng ở `75%`.
  - Bật `contextWindowCompression: { slidingWindow: {} }` để không ngắt ở phút 15.
- **Xử lý `goAway` & `sessionResumptionUpdate`**:
  - Chỉ lưu `newHandle` khi `update.resumable === true && update.newHandle` (tránh ghi đè chuỗi rỗng khi `resumable: false`).
  - Khi nhận `goAway` (parse `timeLeft` dạng Protobuf Duration `"60s"`) hoặc rớt mạng, nối lại WS mới với `sessionResumption: { handle }` (`< 1.5s`).

---

## 4. Multi-Key Vault & Dynamic Model Discovery

1. Khi thêm API key mới:
   - Gọi `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` kèm header `x-goog-api-key` (không truyền `?key=` trên URL REST; duyệt tiếp `nextPageToken` nếu có).
   - Lọc **Live Models** (`supportedGenerationMethods` chứa `"bidiGenerateContent"`) và **Evaluator / Helper Models** (`"generateContent"` kết hợp heuristic họ `flash`/`pro` hỗ trợ audio input).
   - Luôn cho phép nhập tay `customModelId`.
2. **Quick Key Switching**: Lưu nhiều key qua `SecureKeyStorageAdapter` (WebCrypto AES-GCM / Native Keychain & Keystore). Gặp lỗi `429` hoặc `403`, đổi key khác trong 1 chạm.

---

## 5. Pipeline Đánh giá Lai Đa phương thức (Hybrid Multimodal Evaluator)

```text
Kết thúc buổi (End Session)
  ├── Chọn tối đa 3–5 Turn WAV clips tiêu biểu (ngân sách cứng <= 5.5 MB Base64 ≈ ~125s audio)
  ├── Gom Full Transcript + Target Band + Language Rubric + Exam Task Metadata
  │
  ▼
Gọi REST `generateContent` (header `x-goog-api-key`, `responseMimeType: "application/json"`)
  ├── Thành công ──> Debrief Card đầy đủ (Phát âm thật từ Audio + 4 Sub-scores/5 Tasks + Upgrade Ladder + Mistake Bank)
  └── Lỗi `429` / Offline / Chưa cấu hình ──> Fallback Text-only Debrief + giữ WAV clips để bấm "Chấm Audio lại" sau
```

- **Ngân sách Toán học Audio REST**: PCM 16kHz = `32,000 B/s`, sau khi encode Base64 (+33%) = **`~42,667 B/s` (~2.56 MB/phút)**. Để tổng request (audio + transcript + schema) luôn nằm trong ngưỡng **`<= 6 MB`**, thuật toán chọn theo **byte-budget trước (`<= 5.5 MB`), tối đa 5 clip** (cắt cửa sổ nếu 1 clip đơn lẻ vượt ngưỡng) — vừa tránh `429` vừa chấm nhanh trong `3–6s`.
