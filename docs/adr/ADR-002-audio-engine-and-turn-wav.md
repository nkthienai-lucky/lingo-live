# ADR-002: Kiến trúc AudioEngineAdapter & Đóng gói WAV 16kHz theo Lượt nói

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `ADR-002` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [04-architecture-and-audio-engine.md](../04-architecture-and-audio-engine.md) · [interface-and-protocol-spec.md](../specs/interface-and-protocol-spec.md) |

---

## 1. Bối cảnh (Context)
Thiết kế ban đầu (`v1.0`) dự định chạy `MediaRecorder` (WebM/Opus hoặc MP4) **song song** với `AudioWorklet` (PCM 16kHz) để lưu lại file ghi âm cho `Self-Playback` và `Multimodal Evaluator`. Tuy nhiên, qua rà soát kỹ thuật:
- Chạy `MediaRecorder` song song trên iOS Safari dễ gây glitch âm thanh và vướng khác biệt codec (`audio/webm` vs `audio/mp4`).
- Ghi liên tục cả buổi sẽ thu dính **tiếng AI từ loa ngoài**, thu thừa **50–70% khoảng lặng** (đốt token audio vô ích khi gửi Evaluator), và bị lệch mốc thời gian (`timestamp drift`) khi tua lại từng câu.

## 2. Quyết định (Decision Outcome)
1. **Loại bỏ hoàn toàn `MediaRecorder` song song**.
2. Đóng gói trực tiếp các clip **WAV 16kHz mono (16-bit PCM + 44-byte RIFF header)** theo từng lượt nói (`turnId`) tại module **`TurnWavRecorder` ở tầng Shared Core** — tiêu thụ luồng chunk `100ms` từ `AudioEngineAdapter` và **chỉ ghi khi `isMicGateOpen() === true && !isPlaying()`** (trên main thread, không giữ mảng tăng trưởng trong `AudioWorklet` thread).
3. Trừu tượng hóa toàn bộ tầng thu/phát qua interface **`AudioEngineAdapter`**, tách biệt `WebAudioEngine` (`M1` — dùng Biquad/FIR anti-aliasing ~7.5kHz + `fractionalPhase` + `Set<AudioBufferSourceNode>`) khỏi `NativeCapacitorAudioEngine` (`M3`).
4. Khởi tạo & gọi `AudioContext.resume()` **đồng bộ bên trong click handler** nút *Bắt đầu nói* để vượt chính sách Autoplay của iOS Safari.

### Hệ quả (Consequences)
- **Tích cực**: Clip tự nghe lại sạch tuyệt đối 100% (không lẫn tiếng AI), tua chuẩn xác đến từng lượt nói, không lãng phí token khoảng lặng khi chấm điểm, tương thích đồng nhất trên Chrome, Safari iOS và Capacitor Native.
- **Đánh đổi**: Clip WAV 16kHz không nén (~32KB/giây PCM → ~42.67KB/s Base64) lớn hơn Opus ~6x; được kiểm soát bằng giới hạn gửi tối đa `3–5` clip tiêu biểu (`<= 5.5 MB` Base64 ≈ ~125s audio) cho Evaluator và chính sách dọn FIFO `50MB / 15 phiên` trong `IndexedDB`.
