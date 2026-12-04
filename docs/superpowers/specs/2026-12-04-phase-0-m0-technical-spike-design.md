# Phase 0 / M0 — Technical Verification Spike Spec

| Thuộc tính | Giá trị |
| :--- | :--- |
| **Doc ID** | `SPEC-P0-M0` |
| **Phiên bản** | `v1.0` |
| **Trạng thái** | `Draft — Chờ duyệt` |
| **Cập nhật lần cuối** | `2026-12-04` |
| **Tài liệu liên quan** | [2026-12-04-lingo-live-design.md](2026-12-04-lingo-live-design.md) · [PROJECT_STATE.md](../../PROJECT_STATE.md) · [interface-and-protocol-spec.md](../../specs/interface-and-protocol-spec.md) · [07-roadmap-and-risk-register.md](../../07-roadmap-and-risk-register.md) |

---

## 1. Mục tiêu & Phạm vi (Scope)

**M0 (2–3 ngày)** là một **throwaway verification spike** chạy trên nhánh `spike/m0-live-audio` để kiểm chứng 4 giả định kỹ thuật có rủi ro cao nhất trước khi lập kế hoạch xây dựng sản phẩm chính thức ở `M1`:

### In-Scope (Phải kiểm chứng)
1. **Model Discovery thực tế (`BR-01`, `BR-03`)**: Gọi `GET https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000` qua header `x-goog-api-key` với API key AI Studio thật để xác nhận chính xác tên `modelId` đang mở quyền cho Live (`Gemini 4 Live` vs `gemini-3.8-live`) và Flash audio-capable Evaluator.
2. **Vòng đời WebSocket `BidiGenerateContent` (`SPEC-API-01`)**:
   - Kết nối trực tiếp từ trình duyệt, gửi `setup` (`responseModalities: ["AUDIO"]`, `contextWindowCompression.slidingWindow`, `sessionResumption: {}`), **chặn gửi audio tới khi nhận `setupComplete`**.
   - Xác minh `sessionResumptionUpdate` (chỉ lưu khi `resumable === true && newHandle`), `goAway.timeLeft` Protobuf Duration parser, `usageMetadata.totalTokenCount` và `barge-in` (`interrupted: true`).
3. **Pipeline Âm thanh Web (`WebAudioEngine` + `TurnWavRecorder` thô)**:
   - Khởi tạo & gọi `AudioContext.resume()` **đồng bộ trong click handler** (vượt Autoplay policy của Safari iOS).
   - File tĩnh `/worklets/pcm-processor.js` (`~7.5kHz` low-pass anti-aliasing + `fractionalPhase` → `Int16Array(1600)` 16kHz mỗi 100ms).
   - Hàng đợi phát 24kHz dùng `Set<AudioBufferSourceNode>` + `onended` + flush `< 50ms` khi `interrupted: true`.
   - Đóng gói clip WAV 16kHz theo lượt nói chỉ khi `isMicGateOpen() && !isPlaying()`.
4. **REST Multimodal Evaluator Latency & JSON Check**:
   - Gửi 1 clip WAV Base64 (`<= 5.5 MB`) + prompt rút gọn tới `POST :generateContent` (header `x-goog-api-key`, `responseMimeType: "application/json"`) và đo thời gian phản hồi + chất lượng nhận xét phát âm thật.

### Out-of-Scope (Tuyệt đối không làm ở M0)
- Không làm UI sản phẩm, Tailwind design system, `IndexedDB`, `Mistake Bank`, Exam Sim, CJK phonetics, hay deploy CI/CD chính thức. Mã spike được gắn nhãn throwaway và không giữ nguyên làm code sản phẩm.

---

## 2. Ranh giới Mã thử nghiệm (Throwaway Spike Layout)

Chỉ cần 1 trang HTML/Vite tối giản (chạy `localhost` trên PC + HTTPS tunnel/Preview tạm để test iPhone thật) gồm 4 file thử nghiệm nhỏ:
- `public/worklets/pcm-processor.js` — `AudioWorkletProcessor` resample 16kHz.
- `spike-ws.ts` — Thin raw `WebSocket` `BidiGenerateContent` client.
- `spike-audio.ts` — `AudioContext` sync resume, 24kHz playback `Set`, và `TurnWavRecorder` (44-byte RIFF header).
- `spike-eval.ts` — `GET /models` + `POST :generateContent` WAV JSON test.

---

## 3. Tiêu chí Nghiệm thu (`Gate M0` Exit Criteria)

- [ ] Xác nhận được `liveModelId` và `evaluatorModelId` hoạt động thật trên API key của bạn (ghi lại vào `docs/PROJECT_STATE.md`).
- [ ] Nói & nghe 2 chiều ổn định trên **Chrome Desktop** (cả tai nghe lẫn loa ngoài) và **Safari iOS** (iPhone qua HTTPS), không bị Autoplay block hay lỗi CSP worklet.
- [ ] Nghe lại được file WAV 16kHz do mình vừa nói: sạch tiếng AI (`0%` echo AI) và không bị cắt mất âm đầu/cuối.
- [ ] Nhận được JSON chấm điểm hợp lệ từ REST Evaluator khi gửi clip WAV thật và ghi lại latency thực tế + trạng thái `M0 = COMPLETED` vào `docs/PROJECT_STATE.md`.

---

## 4. Bàn giao sang Phase 1 (`M1`)
Sau khi pass `Gate M0`, xóa/cất code spike và dùng số liệu thực đo (model IDs thật, `sampleRate` thực tế trên iOS, latency Evaluator) để chạy `superpowers:writing-plans` cho `SPEC-P1-M1`.
